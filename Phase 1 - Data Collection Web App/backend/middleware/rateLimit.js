function createRateLimiter({ windowMs, maxRequests, message, keyFn }) {
  const hits = new Map();

  setInterval(() => {
    const now = Date.now();
    for (const [key, val] of hits) {
      if (now - val.windowStart > windowMs) hits.delete(key);
    }
  }, windowMs).unref();

  return function rateLimiter(req, res, next) {
    const key =
      typeof keyFn === "function"
        ? keyFn(req)
        : req.ip || req.headers["x-forwarded-for"] || "unknown";

    const now = Date.now();
    const existing = hits.get(key);

    if (!existing || now - existing.windowStart > windowMs) {
      hits.set(key, { count: 1, windowStart: now });
      return next();
    }

    if (existing.count >= maxRequests) {
      return res.status(429).json({ error: message });
    }

    existing.count += 1;
    return next();
  };
}

module.exports = { createRateLimiter };
