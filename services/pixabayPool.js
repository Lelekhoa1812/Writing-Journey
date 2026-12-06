// Pixabay API keys: a round-robin pool with a per-key cooldown, mirroring services/nimClient.js.
//
// Keys come from PIXABAY_API_KEYS (comma or space list), PIXABAY_API_KEY_1 to PIXABAY_API_KEY_9, and a
// bare PIXABAY_API_KEY. Duplicates are removed. Keys are never logged: redact() removes them from any
// text before it is shown or stored.
//
// Pixabay's documented default is 100 requests per 60 seconds per key. Responses carry
// X-RateLimit-Remaining and X-RateLimit-Reset (seconds until the window resets). A key is cooled when
// Remaining reaches 0, when Retry-After is sent, or after HTTP 429, and is skipped until then.

const KEY_SPLIT = /[,\s]+/;
const WINDOW_MS = 60000;
const PER_MINUTE = 100; // Pixabay default per key
const DEFAULT_COOL_MS = 60000;

function loadPixabayKeys(env = process.env) {
  const raw = [];
  if (env.PIXABAY_API_KEYS) raw.push(...String(env.PIXABAY_API_KEYS).split(KEY_SPLIT));
  for (let slot = 1; slot <= 9; slot += 1) raw.push(env[`PIXABAY_API_KEY_${slot}`] || '');
  raw.push(env.PIXABAY_API_KEY || '');
  return [...new Set(raw.map((key) => String(key).trim()).filter(Boolean))];
}

// Removes every configured key from a piece of text (also from URLs and error messages).
function redact(text, keys = []) {
  let out = String(text || '');
  keys.forEach((key) => {
    if (key) out = out.split(key).join('[redacted]');
  });
  return out.replace(/([?&]key=)[^&\s]+/g, '$1[redacted]');
}

// Reads the rate headers. Values are in seconds; the result is in milliseconds from now.
function parseRateHeaders(headers = {}, now = Date.now()) {
  const get = (name) => {
    if (!headers) return undefined;
    if (typeof headers.get === 'function') return headers.get(name) ?? undefined;
    const found = Object.keys(headers).find((key) => key.toLowerCase() === name);
    return found === undefined ? undefined : headers[found];
  };
  const remainingRaw = get('x-ratelimit-remaining');
  const resetRaw = get('x-ratelimit-reset');
  const retryRaw = get('retry-after');
  const remaining = remainingRaw === undefined || remainingRaw === null || remainingRaw === '' ? null : Number(remainingRaw);
  const resetMs = resetRaw === undefined || resetRaw === null || resetRaw === '' || !Number.isFinite(Number(resetRaw)) ? null : Math.max(0, Number(resetRaw)) * 1000;
  const retryAfterMs = retryRaw === undefined || retryRaw === null || retryRaw === '' || !Number.isFinite(Number(retryRaw)) ? null : Math.max(0, Number(retryRaw)) * 1000;
  return {
    remaining: Number.isFinite(remaining) ? remaining : null,
    resetAt: resetMs === null ? null : now + resetMs,
    retryAfterMs,
  };
}

class PixabayPool {
  constructor(keys, options = {}) {
    this.keys = [...keys];
    this.now = options.now || Date.now;
    this.cooldownUntil = this.keys.map(() => 0);
    this.windows = this.keys.map(() => []);
    this.counts = this.keys.map(() => ({ requests: 0, rateLimited: 0 }));
    this.cursor = 0;
  }

  get size() {
    return this.keys.length;
  }

  // Keys that may be used now, in round-robin order starting after the last key handed out.
  // A key the pool has paced to PER_MINUTE in the current window is skipped too.
  order() {
    const now = this.now();
    const out = [];
    for (let step = 0; step < this.keys.length; step += 1) {
      const index = (this.cursor + step) % this.keys.length;
      if (this.cooldownUntil[index] > now) continue;
      const recent = this.windows[index].filter((stamp) => now - stamp < WINDOW_MS);
      this.windows[index] = recent;
      if (recent.length >= PER_MINUTE) continue;
      out.push(index);
    }
    return out;
  }

  // Marks the key as used now and moves the round-robin cursor past it.
  take(index) {
    this.windows[index].push(this.now());
    this.counts[index].requests += 1;
    this.cursor = (index + 1) % this.keys.length;
    return this.keys[index];
  }

  // Applies a response's rate headers (or a 429) to the key that sent it.
  observe(index, { status, headers } = {}) {
    const now = this.now();
    const rate = parseRateHeaders(headers, now);
    if (status === 429) {
      this.counts[index].rateLimited += 1;
      const until = rate.retryAfterMs !== null ? now + rate.retryAfterMs : rate.resetAt || now + DEFAULT_COOL_MS;
      this.cooldownUntil[index] = Math.max(this.cooldownUntil[index], until);
      return;
    }
    if (rate.retryAfterMs !== null) {
      this.cooldownUntil[index] = Math.max(this.cooldownUntil[index], now + rate.retryAfterMs);
    }
    if (rate.remaining === 0) {
      this.cooldownUntil[index] = Math.max(this.cooldownUntil[index], rate.resetAt || now + DEFAULT_COOL_MS);
    }
  }

  // Keys per index, for logs and tests. Shows counts only, never the key.
  stats() {
    return this.counts.map((count, index) => ({ slot: index + 1, requests: count.requests, rateLimited: count.rateLimited }));
  }
}

let shared = null;

// One pool per process, built from the environment on first use. Null when no key is set.
function sharedPixabayPool(env = process.env) {
  const keys = loadPixabayKeys(env);
  if (!keys.length) return null;
  const signature = keys.join('\n');
  if (!shared || shared.signature !== signature) {
    shared = { signature, pool: new PixabayPool(keys) };
  }
  return shared.pool;
}

module.exports = { PixabayPool, loadPixabayKeys, parseRateHeaders, redact, sharedPixabayPool, PER_MINUTE, WINDOW_MS };
