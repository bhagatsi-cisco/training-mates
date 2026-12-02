export class HttpError extends Error {
  constructor(statusCode, code, details) {
    super(code);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new HttpError(400, 'validation_error', result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  return result.data;
}

/** Fixed-window-ish sliding limiter kept in memory (single instance deployment). */
export class SlidingLimiter {
  constructor({ max, windowMs }) {
    this.max = max;
    this.windowMs = windowMs;
    this.hits = new Map();
  }

  hit(key, now = Date.now()) {
    const list = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    if (list.length >= this.max) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 10_000) this.prune(now);
    return true;
  }

  count(key, now = Date.now()) {
    return (this.hits.get(key) || []).filter((t) => now - t < this.windowMs).length;
  }

  reset(key) {
    this.hits.delete(key);
  }

  prune(now = Date.now()) {
    for (const [k, list] of this.hits) {
      if (!list.some((t) => now - t < this.windowMs)) this.hits.delete(k);
    }
  }
}

// Strip control chars (keep newline/tab) and zero-width/bidi override chars used for spoofing.
export function cleanText(s) {
  return s.replace(/[\u0000-\u0008\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '');
}
