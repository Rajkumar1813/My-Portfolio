import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { rateLimit } from './rate-limit.js';

const app = express();
app.set('trust proxy', 1);

const configuredOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const isDev = process.env.NODE_ENV !== 'production';

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (configuredOrigins.includes(origin)) return callback(null, true);
      if (isDev && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS'));
    },
  })
);

app.use(express.json({ limit: '20kb' }));

let firestore = null;
let adminAuth = null;
try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const credentials = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (!getApps().length) {
      initializeApp({ credential: cert(credentials) });
    }
    firestore = getFirestore();
    adminAuth = getAuth();
  } else {
    console.warn('FIREBASE_SERVICE_ACCOUNT_JSON is not set; contact API will use Firestore fallback if enabled.');
  }
} catch (err) {
  console.error('Firebase Admin initialization failed:', err.message);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeText(value, maxLength) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

async function verifyAdminRequest(req) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: 'Missing authorization token.' };
  }
  const idToken = match[1].trim();

  if (adminAuth && firestore) {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const adminDoc = await firestore.collection('admins').doc(decoded.uid).get();
    if (!adminDoc.exists || adminDoc.data()?.active === false) {
      return { ok: false, status: 403, error: 'Admin privileges required.' };
    }
    return { ok: true, uid: decoded.uid };
  }

  const webApiKey = process.env.VITE_FIREBASE_API_KEY;
  if (!webApiKey) {
    return {
      ok: false,
      status: 503,
      error: 'Server cannot verify Firebase tokens without FIREBASE_SERVICE_ACCOUNT_JSON or VITE_FIREBASE_API_KEY.',
    };
  }

  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(webApiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );
  if (!lookupRes.ok) {
    return { ok: false, status: 401, error: 'Invalid or expired Firebase session.' };
  }
  const lookupData = await lookupRes.json();
  const uid = lookupData?.users?.[0]?.localId;
  if (!uid) {
    return { ok: false, status: 401, error: 'Could not verify user.' };
  }
  return { ok: true, uid };
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'rajkumar-portfolio-api',
    firestoreConfigured: Boolean(firestore),
    imagekitConfigured: Boolean(process.env.IMAGEKIT_PRIVATE_KEY && process.env.VITE_IMAGEKIT_PUBLIC_KEY),
  });
});

app.get('/api/imagekit/auth', async (req, res) => {
  try {
    const privateKey = (process.env.IMAGEKIT_PRIVATE_KEY || '').trim();
    const publicKey = (process.env.VITE_IMAGEKIT_PUBLIC_KEY || '').trim();
    const urlEndpoint = (process.env.VITE_IMAGEKIT_URL_ENDPOINT || '').trim();

    if (!privateKey || !publicKey || !urlEndpoint) {
      return res.status(503).json({
        error: 'ImageKit is not configured. Set IMAGEKIT_PRIVATE_KEY, VITE_IMAGEKIT_PUBLIC_KEY, and VITE_IMAGEKIT_URL_ENDPOINT in .env.',
      });
    }

    const authCheck = await verifyAdminRequest(req);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ error: authCheck.error });
    }

    const token = crypto.randomUUID();
    const expire = Math.floor(Date.now() / 1000) + 1800;
    const signature = crypto.createHmac('sha1', privateKey).update(`${token}${expire}`).digest('hex');

    return res.json({ token, expire, signature, publicKey, urlEndpoint });
  } catch (err) {
    console.error('ImageKit auth error:', err);
    return res.status(500).json({ error: 'Could not generate ImageKit upload signature.' });
  }
});

app.post('/api/contact', rateLimit, async (req, res) => {
  try {
    const body = req.body || {};
    const name = sanitizeText(body.name, 100);
    const email = sanitizeText(body.email, 200).toLowerCase();
    const subject = sanitizeText(body.subject, 200);
    const message = sanitizeText(body.message, 5000);

    if (!name || !email || !message) {
      return res.status(400).json({ error: 'Please fill in your name, email, and message.' });
    }

    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    if (!firestore) {
      return res.status(503).json({
        error: 'Contact service is not configured yet.',
      });
    }

    await firestore.collection('contactSubmissions').add({
      name,
      email,
      subject,
      message,
      createdAt: FieldValue.serverTimestamp(),
      status: 'new',
      read: false,
    });

    return res.status(201).json({ ok: true });
  } catch (err) {
    console.error('Failed to store contact submission:', err);
    return res.status(500).json({ error: 'Could not save message right now.' });
  }
});

app.use((err, _req, res, _next) => {
  if (err?.message === 'Origin not allowed by CORS') {
    return res.status(403).json({ error: 'Cross-origin request blocked.' });
  }
  console.error('Unhandled API error:', err);
  return res.status(500).json({ error: 'Something went wrong.' });
});

const port = process.env.PORT || 5050;
app.listen(port, () => {
  console.log(`Portfolio API listening on ${port}`);
});
