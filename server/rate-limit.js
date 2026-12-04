const buckets = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 5;
const MAX_BUCKETS = 10000;

function pruneExpiredBuckets(now) {
  for (const [key, entry] of buckets.entries()) {
    if (now - entry.start > WINDOW_MS) {
      buckets.delete(key);
    }
  }
}

const cleanupTimer = setInterval(() => {
  pruneExpiredBuckets(Date.now());
}, WINDOW_MS);

// Do not keep the Node event loop alive solely for rate-limit cleanup
if (typeof cleanupTimer.unref === 'function') {
  cleanupTimer.unref();
}

export function rateLimit(req, res, next) {
  const key = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || now - existing.start > WINDOW_MS) {
    if (buckets.size >= MAX_BUCKETS) {
      pruneExpiredBuckets(now);
      if (buckets.size >= MAX_BUCKETS) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) buckets.delete(oldestKey);
      }
    }
    buckets.set(key, { start: now, count: 1 });
    return next();
  }

  if (existing.count >= MAX_REQUESTS) {
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (now - existing.start)) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      error: 'Too many messages sent. Please wait a few minutes and try again.',
    });
  }

  existing.count += 1;
  return next();
}
