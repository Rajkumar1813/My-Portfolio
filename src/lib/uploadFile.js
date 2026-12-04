import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, storage } from './firebase';

const KB = 1024;
const MB = 1024 * 1024;

const BRANDING_LOGO_TYPES = new Set(['image/png', 'image/svg+xml', 'image/webp']);
const BRANDING_FAVICON_TYPES = new Set([
  'image/png',
  'image/svg+xml',
  'image/webp',
  'image/x-icon',
  'image/vnd.microsoft.icon',
]);

function makeCodedError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function isAssetUrl(value) {
  const s = String(value || '').trim();
  return /^https?:\/\//i.test(s) || s.startsWith('/');
}

function inferPolicy(path) {
  const lower = String(path || '').toLowerCase();
  if (lower.startsWith('portfolio/resume/')) {
    return {
      maxBytes: 5 * MB,
      allowedTypes: new Set(['application/pdf']),
      allowAnyImage: false,
      allowPdfExtFallback: true,
      label: 'Resume PDF (max 5 MB)',
    };
  }
  if (lower.startsWith('portfolio/branding/favicon')) {
    return {
      maxBytes: 2 * MB,
      allowedTypes: BRANDING_FAVICON_TYPES,
      allowAnyImage: false,
      label: 'Favicon (PNG, SVG, WebP, or ICO, max 2 MB)',
    };
  }
  if (lower.startsWith('portfolio/branding/')) {
    return {
      maxBytes: 2 * MB,
      allowedTypes: BRANDING_LOGO_TYPES,
      allowAnyImage: false,
      label: 'Logo (PNG, SVG, or WebP, max 2 MB)',
    };
  }
  if (lower.startsWith('portfolio/skills/')) {
    return {
      maxBytes: 2 * MB,
      allowedTypes: null,
      allowAnyImage: true,
      label: 'Skill icon image (max 2 MB)',
    };
  }
  if (lower.startsWith('portfolio/_healthcheck/')) {
    return {
      maxBytes: 64 * KB,
      allowedTypes: null,
      allowAnyImage: false,
      skipTypeCheck: true,
      label: 'Healthcheck probe (max 64 KB)',
    };
  }
  return {
    maxBytes: 10 * MB,
    allowedTypes: null,
    allowAnyImage: true,
    label: 'Image file (max 10 MB)',
  };
}

/**
 * Shared Firebase Storage uploader using uploadBytesResumable.
 * Returns a Promise with `.cancel()` attached for aborting in-flight uploads.
 */
export function uploadFile(path, file, onProgress, options = {}) {
  const policy = inferPolicy(path);
  const maxBytes = options.maxBytes ?? policy.maxBytes;
  const allowedTypes = options.allowedTypes ?? policy.allowedTypes;
  const allowAnyImage = options.allowAnyImage ?? policy.allowAnyImage;
  const skipTypeCheck = options.skipTypeCheck ?? policy.skipTypeCheck;

  let activeTask = null;
  let canceledByCaller = false;

  const promise = new Promise((resolve, reject) => {
    if (!storage) {
      reject(makeCodedError('storage/not-configured', 'Firebase Storage is not initialized. Check VITE_FIREBASE_STORAGE_BUCKET in .env.'));
      return;
    }
    if (!auth?.currentUser) {
      reject(makeCodedError('auth/not-signed-in', 'Sign in as an active admin before uploading files.'));
      return;
    }
    if (!file) {
      reject(makeCodedError('storage/no-file', 'Please select a file first.'));
      return;
    }

    const mime = (file.type || '').toLowerCase();
    const fileName = (file.name || '').toLowerCase();

    if (!skipTypeCheck) {
      const pdfOk = policy.allowPdfExtFallback && (mime === 'application/pdf' || fileName.endsWith('.pdf'));
      const allowedSetOk = allowedTypes ? allowedTypes.has(mime) : false;
      const anyImageOk = allowAnyImage && mime.startsWith('image/');

      if (!pdfOk && !allowedSetOk && !anyImageOk) {
        reject(
          makeCodedError(
            'storage/invalid-type',
            `Unsupported file type "${mime || 'unknown'}". Expected: ${policy.label}.`
          )
        );
        return;
      }
    }

    if (file.size > maxBytes) {
      const sizeMb = (file.size / MB).toFixed(2);
      const limitLabel = maxBytes >= MB ? `${(maxBytes / MB).toFixed(0)} MB` : `${Math.round(maxBytes / KB)} KB`;
      reject(
        makeCodedError(
          'storage/file-too-large',
          `File is ${sizeMb} MB, which exceeds the ${limitLabel} limit.`
        )
      );
      return;
    }

    const cleanPath = String(path || '').replace(/^\/+/, '');
    const storageRef = ref(storage, cleanPath);
    const metadata = {
      contentType: options.contentType || mime || (fileName.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream'),
    };
    if (options.contentDisposition) {
      metadata.contentDisposition = options.contentDisposition;
    }
    if (options.cacheControl) {
      metadata.cacheControl = options.cacheControl;
    }

    activeTask = uploadBytesResumable(storageRef, file, metadata);

    if (canceledByCaller) {
      activeTask.cancel();
      return;
    }

    const onAbortSignal = () => {
      canceledByCaller = true;
      activeTask?.cancel();
    };
    if (options.signal) {
      if (options.signal.aborted) {
        onAbortSignal();
        return;
      }
      options.signal.addEventListener('abort', onAbortSignal, { once: true });
    }

    activeTask.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          const pct = Math.min(100, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
          onProgress?.(pct);
        }
      },
      (err) => {
        options.signal?.removeEventListener('abort', onAbortSignal);
        const code = err?.code || 'storage/upload-failed';
        const msg = err?.message || 'Upload failed.';
        console.error(`[uploadFile:${cleanPath}] ${code}:`, msg, err);
        reject(makeCodedError(code, msg));
      },
      async () => {
        options.signal?.removeEventListener('abort', onAbortSignal);
        try {
          onProgress?.(100);
          const url = await getDownloadURL(activeTask.snapshot.ref);
          resolve(url);
        } catch (err) {
          const code = err?.code || 'storage/download-url-failed';
          const msg = err?.message || 'Uploaded, but could not fetch download URL.';
          console.error(`[uploadFile:getDownloadURL:${cleanPath}] ${code}:`, msg, err);
          reject(makeCodedError(code, msg));
        }
      }
    );
  });

  promise.cancel = () => {
    canceledByCaller = true;
    activeTask?.cancel();
  };

  return promise;
}
