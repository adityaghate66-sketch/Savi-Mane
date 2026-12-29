const { HttpError } = require('../utils/httpError');

/**
 * Dependency-free in-memory fixed-window rate limiter.
 * Intended for burst/abuse protection on a single API instance; production
 * multi-instance deployments should move this counter to Redis.
 */
function createRateLimiter({ windowMs = 60_000, max = 120, keyGenerator } = {}) {
  const buckets = new Map();

  function getKey(req) {
    if (typeof keyGenerator === 'function') return keyGenerator(req);
    return req.ip || req.socket?.remoteAddress || 'unknown';
  }

  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, Math.min(windowMs, 60_000));
  if (typeof timer.unref === 'function') timer.unref();

  function middleware(req, res, next) {
    const now = Date.now();
    const key = getKey(req);
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    const remaining = Math.max(0, max - bucket.count);
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    if (bucket.count > max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      return next(new HttpError(429, 'RATE_LIMITED', 'Too many requests. Please try again shortly.'));
    }
    return next();
  }

  middleware.reset = () => buckets.clear();
  return middleware;
}

module.exports = { createRateLimiter };
