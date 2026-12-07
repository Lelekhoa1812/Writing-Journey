// Durable state for the writing desk.
// Redis (Upstash REST) holds hot session state: the sliding window and the rolling summary.
// Postgres (Neon) holds what must outlive a session: learners, attempts, memories and a
// cache of generated questions. Both degrade to an in-process map so tests and offline
// development never need credentials.

const crypto = require('crypto');

const SESSION_TTL_S = 60 * 60 * 24 * 3;
const WINDOW_TURNS = 24;
const MEMORY_LIMIT = 40;

const memory = {
  kv: new Map(),
  lists: new Map(),
  claims: new Map(),
  attempts: [],
  memories: [],
  questions: new Map(),
  images: new Map(),
  imageBlobs: new Map(),
  searchCache: new Map(),
  imageQueries: new Map(),
};

let redisClient;
let pgPool;
let schemaReady;

function redis(env = process.env) {
  if (redisClient !== undefined) return redisClient;
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    redisClient = null;
    return null;
  }
  const { Redis } = require('@upstash/redis');
  redisClient = new Redis({ url, token });
  return redisClient;
}

function pool(env = process.env) {
  if (pgPool !== undefined) return pgPool;
  const url = env.NEON_POSTGRES_URL || env.DATABASE_URL;
  if (!url) {
    pgPool = null;
    return null;
  }
  const { Pool } = require('pg');
  pgPool = new Pool({
    connectionString: url.replace(/sslmode=(require|prefer|verify-ca)/, 'sslmode=verify-full'),
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 8000,
  });
  pgPool.on('error', () => {});
  return pgPool;
}

// Test seam: lets a test supply a fake Redis client.
function __setRedisForTest(client) {
  redisClient = client;
}

function resetStore() {
  redisClient = undefined;
  pgPool = undefined;
  schemaReady = undefined;
  memory.kv.clear();
  memory.lists.clear();
  memory.attempts.length = 0;
  memory.memories.length = 0;
  memory.questions.clear();
  memory.images.clear();
  memory.imageQueries.clear();
}

async function ensureSchema() {
  const db = pool();
  if (!db) return false;
  if (!schemaReady) {
    schemaReady = db.query(`
      CREATE TABLE IF NOT EXISTS wj_learners (
        id text PRIMARY KEY,
        created_at timestamptz NOT NULL DEFAULT now(),
        last_seen timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS wj_attempts (
        id bigserial PRIMARY KEY,
        learner_id text NOT NULL,
        exam text NOT NULL,
        task text NOT NULL,
        score numeric,
        score_max numeric,
        traits jsonb NOT NULL DEFAULT '{}'::jsonb,
        word_count int,
        priorities jsonb NOT NULL DEFAULT '[]'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS wj_attempts_learner ON wj_attempts (learner_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS wj_memories (
        id bigserial PRIMARY KEY,
        learner_id text NOT NULL,
        kind text NOT NULL,
        body text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS wj_memories_learner ON wj_memories (learner_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS wj_questions (
        id text PRIMARY KEY,
        exam text NOT NULL,
        task text NOT NULL,
        payload jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
    `).then(() => true).catch((error) => {
      schemaReady = undefined;
      throw error;
    });
  }
  return schemaReady;
}

async function safely(label, fn, fallback) {
  try {
    return await fn();
  } catch (error) {
    if (process.env.WJ_DEBUG) console.warn(`[store] ${label}: ${error.message}`);
    return fallback;
  }
}

function newId() {
  return crypto.randomBytes(12).toString('hex');
}

function sessionKey(sessionId) {
  return `wj:s:${sessionId}`;
}

// ── Session window ──────────────────────────────────────────────────────────

async function loadSession(sessionId) {
  const key = sessionKey(sessionId);
  const client = redis();
  if (client) {
    return safely('loadSession', async () => {
      const [turns, summary] = await Promise.all([
        client.lrange(`${key}:turns`, 0, -1),
        client.get(`${key}:summary`),
      ]);
      return {
        turns: (turns || []).map((item) => (typeof item === 'string' ? JSON.parse(item) : item)),
        summary: typeof summary === 'string' ? summary : '',
      };
    }, { turns: [], summary: '' });
  }
  return {
    turns: [...(memory.lists.get(`${key}:turns`) || [])],
    summary: memory.kv.get(`${key}:summary`) || '',
  };
}

async function appendTurns(sessionId, turns) {
  const key = sessionKey(sessionId);
  const client = redis();
  const rows = turns.map((turn) => ({
    role: turn.role,
    content: String(turn.content || '').slice(0, 4000),
    at: Date.now(),
  }));
  if (client) {
    await safely('appendTurns', async () => {
      await client.rpush(`${key}:turns`, ...rows.map((row) => JSON.stringify(row)));
      await client.ltrim(`${key}:turns`, -WINDOW_TURNS, -1);
      await client.expire(`${key}:turns`, SESSION_TTL_S);
    });
    return;
  }
  const list = memory.lists.get(`${key}:turns`) || [];
  list.push(...rows);
  memory.lists.set(`${key}:turns`, list.slice(-WINDOW_TURNS));
}

// Replaces the oldest turns with a rolling summary so the window stays bounded.
async function compactSession(sessionId, summary, keepTurns) {
  const key = sessionKey(sessionId);
  const client = redis();
  if (client) {
    await safely('compactSession', async () => {
      await client.set(`${key}:summary`, summary.slice(0, 2400), { ex: SESSION_TTL_S });
      await client.ltrim(`${key}:turns`, -keepTurns, -1);
    });
    return;
  }
  memory.kv.set(`${key}:summary`, summary.slice(0, 2400));
  const list = memory.lists.get(`${key}:turns`) || [];
  memory.lists.set(`${key}:turns`, list.slice(-keepTurns));
}

async function clearSession(sessionId) {
  const key = sessionKey(sessionId);
  const client = redis();
  if (client) {
    await safely('clearSession', () => client.del(`${key}:turns`, `${key}:summary`));
    return;
  }
  memory.lists.delete(`${key}:turns`);
  memory.kv.delete(`${key}:summary`);
}

// ── Rate limiting ───────────────────────────────────────────────────────────

async function hit(bucket, limit, windowS) {
  const client = redis();
  const slot = Math.floor(Date.now() / (windowS * 1000));
  const key = `wj:rl:${bucket}:${slot}`;
  if (client) {
    // A Redis error must not switch the limiter off. This instance counts instead.
    const redisHit = await safely('hit', async () => {
      const count = await client.incr(key);
      if (count === 1) await client.expire(key, windowS + 5);
      return { allowed: count <= limit, count, limit };
    }, null);
    if (redisHit) return redisHit;
  }
  pruneRateKeys(slot);
  const count = (memory.kv.get(key) || 0) + 1;
  memory.kv.set(key, count);
  return { allowed: count <= limit, count, limit };
}

// Old windows are never read again. Drop them once the map grows.
function pruneRateKeys(slot) {
  if (memory.kv.size < 2000) return;
  for (const name of memory.kv.keys()) {
    if (!name.startsWith('wj:rl:')) continue;
    const at = Number(name.slice(name.lastIndexOf(':') + 1));
    if (Number.isFinite(at) && at < slot) memory.kv.delete(name);
  }
}

// ── Learner memory (Postgres) ───────────────────────────────────────────────

async function touchLearner(learnerId) {
  if (!pool()) return;
  await safely('touchLearner', async () => {
    await ensureSchema();
    await pool().query(
      `INSERT INTO wj_learners (id) VALUES ($1)
       ON CONFLICT (id) DO UPDATE SET last_seen = now()`,
      [learnerId],
    );
  });
}

async function recordAttempt(learnerId, attempt) {
  const row = {
    exam: String(attempt.exam || ''),
    task: String(attempt.task || ''),
    score: Number.isFinite(Number(attempt.score)) ? Number(attempt.score) : null,
    scoreMax: Number.isFinite(Number(attempt.scoreMax)) ? Number(attempt.scoreMax) : null,
    traits: attempt.traits || {},
    wordCount: Number(attempt.wordCount) || null,
    priorities: Array.isArray(attempt.priorities) ? attempt.priorities.slice(0, 5) : [],
  };
  if (!pool()) {
    memory.attempts.push({ learnerId, ...row, at: Date.now() });
    if (memory.attempts.length > 1000) memory.attempts.shift();
    return;
  }
  await safely('recordAttempt', async () => {
    await ensureSchema();
    await touchLearner(learnerId);
    await pool().query(
      `INSERT INTO wj_attempts (learner_id, exam, task, score, score_max, traits, word_count, priorities)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [learnerId, row.exam, row.task, row.score, row.scoreMax, JSON.stringify(row.traits), row.wordCount, JSON.stringify(row.priorities)],
    );
  });
}

async function recentAttempts(learnerId, limit = 6) {
  if (!pool()) {
    return memory.attempts.filter((item) => item.learnerId === learnerId).slice(-limit).reverse();
  }
  return safely('recentAttempts', async () => {
    await ensureSchema();
    const result = await pool().query(
      `SELECT exam, task, score::float AS score, score_max::float AS "scoreMax", traits,
              word_count AS "wordCount", priorities, created_at AS at
         FROM wj_attempts WHERE learner_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [learnerId, limit],
    );
    return result.rows;
  }, []);
}

async function remember(learnerId, kind, body) {
  const text = String(body || '').trim().slice(0, 400);
  if (!text) return false;
  if (!pool()) {
    const exists = memory.memories.some((item) => item.learnerId === learnerId && item.body === text);
    if (!exists) memory.memories.push({ learnerId, kind, body: text, at: Date.now() });
    if (memory.memories.length > 1000) memory.memories.shift();
    return true;
  }
  return safely('remember', async () => {
    await ensureSchema();
    await touchLearner(learnerId);
    await pool().query(
      `INSERT INTO wj_memories (learner_id, kind, body)
       SELECT $1,$2,$3 WHERE NOT EXISTS
         (SELECT 1 FROM wj_memories WHERE learner_id = $1 AND body = $3)`,
      [learnerId, kind, text],
    );
    await pool().query(
      `DELETE FROM wj_memories WHERE learner_id = $1 AND id NOT IN
         (SELECT id FROM wj_memories WHERE learner_id = $1 ORDER BY created_at DESC LIMIT $2)`,
      [learnerId, MEMORY_LIMIT],
    );
    return true;
  }, false);
}

async function recallMemories(learnerId, limit = 12) {
  if (!pool()) {
    return memory.memories.filter((item) => item.learnerId === learnerId).slice(-limit).reverse();
  }
  return safely('recallMemories', async () => {
    await ensureSchema();
    const result = await pool().query(
      `SELECT kind, body, created_at AS at FROM wj_memories
        WHERE learner_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [learnerId, limit],
    );
    return result.rows;
  }, []);
}

async function forgetLearner(learnerId) {
  let ok = true;
  const client = redis();
  const prefix = `wj:s:${learnerId}:`;
  if (client) {
    const cleared = await safely('forgetSessions', async () => {
      let cursor = 0;
      let rounds = 0;
      do {
        const [next, keys] = await client.scan(cursor, { match: `${prefix}*`, count: 100 });
        if (keys?.length) await client.del(...keys);
        cursor = Number(next);
        rounds += 1;
      } while (cursor !== 0 && rounds < 20);
      return true;
    }, false);
    if (!cleared) ok = false;
  }
  for (const map of [memory.lists, memory.kv]) {
    for (const key of [...map.keys()]) if (key.startsWith(prefix)) map.delete(key);
  }
  if (!pool()) {
    memory.attempts = memory.attempts.filter((item) => item.learnerId !== learnerId);
    memory.memories = memory.memories.filter((item) => item.learnerId !== learnerId);
    return ok;
  }
  const done = await safely('forgetLearner', async () => {
    await ensureSchema();
    await pool().query('DELETE FROM wj_attempts WHERE learner_id = $1', [learnerId]);
    await pool().query('DELETE FROM wj_memories WHERE learner_id = $1', [learnerId]);
    await pool().query('DELETE FROM wj_learners WHERE id = $1', [learnerId]);
    return true;
  }, false);
  return ok && done;
}

// ── Recent themes ───────────────────────────────────────────────────────────
// A short shared ring per theme list, so consecutive items do not repeat a topic.

const THEME_RING = 14;
// A theme claim lasts this long. It only has to outlive the moment two requests pick at once.
const THEME_CLAIM_S = 60;

// True when this caller won the theme. Two requests that pick the same theme at the same moment cannot both win.
async function claimTheme(listKey, theme) {
  const key = `wj:claim:${listKey}:${String(theme).slice(0, 80)}`;
  const client = redis();
  if (client) return safely('claimTheme', async () => (await client.set(key, '1', { nx: true, ex: THEME_CLAIM_S })) === 'OK', true);
  const now = Date.now();
  if ((memory.claims.get(key) || 0) > now) return false;
  memory.claims.set(key, now + THEME_CLAIM_S * 1000);
  return true;
}

async function recentThemes(listKey) {
  const key = `wj:th:${listKey}`;
  const client = redis();
  if (client) return safely('recentThemes', async () => (await client.lrange(key, 0, -1)).map(String), []);
  return [...(memory.lists.get(key) || [])];
}

async function pushThemes(listKey, themes) {
  const clean = themes.filter(Boolean).map((item) => String(item).slice(0, 120));
  if (!clean.length) return;
  const key = `wj:th:${listKey}`;
  const client = redis();
  if (client) {
    await safely('pushThemes', async () => {
      await client.rpush(key, ...clean);
      await client.ltrim(key, -THEME_RING, -1);
      await client.expire(key, SESSION_TTL_S * 3);
    });
    return;
  }
  memory.lists.set(key, [...(memory.lists.get(key) || []), ...clean].slice(-THEME_RING));
}

// ── Generated question cache ────────────────────────────────────────────────

async function saveQuestion(id, exam, task, payload) {
  // A copy in Redis keeps a Build a Sentence set markable while Postgres is down.
  const client = redis();
  if (client) await safely('cacheQuestion', () => client.set(`wj:q:${id}`, JSON.stringify(payload), { ex: SESSION_TTL_S }));
  if (!pool()) {
    memory.questions.set(id, { exam, task, payload });
    if (memory.questions.size > 300) memory.questions.delete(memory.questions.keys().next().value);
    return;
  }
  await safely('saveQuestion', async () => {
    await ensureSchema();
    await pool().query(
      `INSERT INTO wj_questions (id, exam, task, payload) VALUES ($1,$2,$3,$4)
       ON CONFLICT (id) DO NOTHING`,
      [id, exam, task, JSON.stringify(payload)],
    );
  });
}

async function loadQuestion(id) {
  const client = redis();
  if (client) {
    const cached = await safely('readQuestion', async () => {
      const raw = await client.get(`wj:q:${id}`);
      if (!raw) return null;
      return typeof raw === 'string' ? JSON.parse(raw) : raw;
    }, null);
    if (cached) return cached;
  }
  if (!pool()) return memory.questions.get(id)?.payload || null;
  return safely('loadQuestion', async () => {
    await ensureSchema();
    const result = await pool().query('SELECT payload FROM wj_questions WHERE id = $1', [id]);
    return result.rows[0]?.payload || null;
  }, null);
}

function health() {
  return {
    redis: Boolean(redis()),
    postgres: Boolean(pool()),
  };
}

// ── Picture cache: validated images (7 days). Redis first, in-process map when Redis is absent or down ──

const IMAGE_TTL_S = 60 * 60 * 24 * 7;
const IMAGE_CACHE_LIMIT = 500;

function trimMap(map) {
  while (map.size > IMAGE_CACHE_LIMIT) map.delete(map.keys().next().value);
}

// Pixabay asks for pictures to be downloaded to our own server rather than hotlinked, so a Pixabay record
// keeps its bytes here (Redis, with an in-process copy). Redis values stay under the REST size limit.
const IMAGE_BLOB_MAX_BYTES = 650000;
const BLOB_CACHE_LIMIT = 60;

async function saveImage(record, blob) {
  const client = redis();
  if (client) await safely('saveImage', () => client.set(`wj:img:${record.id}`, JSON.stringify(record), { ex: IMAGE_TTL_S }), null);
  memory.images.set(record.id, { record, exp: Date.now() + IMAGE_TTL_S * 1000 });
  trimMap(memory.images);
  if (!blob) return true;
  if (!blob.buffer || blob.buffer.length > IMAGE_BLOB_MAX_BYTES) return false;
  const stored = { type: blob.contentType, b64: blob.buffer.toString('base64') };
  if (client) await safely('saveImageBlob', () => client.set(`wj:imgb:${record.id}`, JSON.stringify(stored), { ex: IMAGE_TTL_S }), null);
  memory.imageBlobs.set(record.id, { stored, exp: Date.now() + IMAGE_TTL_S * 1000 });
  while (memory.imageBlobs.size > BLOB_CACHE_LIMIT) memory.imageBlobs.delete(memory.imageBlobs.keys().next().value);
  return true;
}

async function loadImageBlob(id) {
  let stored = null;
  const client = redis();
  if (client) {
    const value = await safely('loadImageBlob', () => client.get(`wj:imgb:${id}`), null);
    if (value) stored = typeof value === 'string' ? await safely('parseBlob', async () => JSON.parse(value), null) : value;
  }
  if (!stored) {
    const hit = memory.imageBlobs.get(id);
    if (hit && hit.exp > Date.now()) stored = hit.stored;
  }
  if (!stored || !stored.b64) return null;
  return { contentType: stored.type, buffer: Buffer.from(stored.b64, 'base64') };
}

// Search results that a provider's terms require us to cache (Pixabay: 24 hours). Redis first, then memory.
async function cacheSearch(key, value, ttlSeconds) {
  const client = redis();
  if (client) await safely('cacheSearch', () => client.set(`wj:sc:${key}`, JSON.stringify(value), { ex: ttlSeconds }), null);
  memory.searchCache.set(key, { value, exp: Date.now() + ttlSeconds * 1000 });
  trimMap(memory.searchCache);
}

async function cachedSearch(key) {
  const client = redis();
  if (client) {
    const value = await safely('cachedSearch', () => client.get(`wj:sc:${key}`), null);
    if (value) return typeof value === 'string' ? safely('parseSearch', async () => JSON.parse(value), null) : value;
  }
  const hit = memory.searchCache.get(key);
  return hit && hit.exp > Date.now() ? hit.value : null;
}

async function loadImage(id) {
  const client = redis();
  if (client) {
    const value = await safely('loadImage', () => client.get(`wj:img:${id}`), null);
    if (value) {
      const record = await safely('parseImage', async () => (typeof value === 'string' ? JSON.parse(value) : value), null);
      if (record) return record;
    }
  }
  const hit = memory.images.get(id);
  return hit && hit.exp > Date.now() ? hit.record : null;
}

async function rememberImageQuery(key, id) {
  const client = redis();
  if (client) await safely('rememberImageQuery', () => client.set(`wj:imgq:${key}`, id, { ex: IMAGE_TTL_S }), null);
  memory.imageQueries.set(key, { id, exp: Date.now() + IMAGE_TTL_S * 1000 });
  trimMap(memory.imageQueries);
}

async function imageQueryId(key) {
  const client = redis();
  if (client) {
    const value = await safely('imageQueryId', () => client.get(`wj:imgq:${key}`), null);
    if (value) return String(value);
  }
  const hit = memory.imageQueries.get(key);
  return hit && hit.exp > Date.now() ? hit.id : null;
}

module.exports = {
  __setRedisForTest,
  IMAGE_TTL_S,
  MEMORY_LIMIT,
  SESSION_TTL_S,
  WINDOW_TURNS,
  appendTurns,
  clearSession,
  compactSession,
  forgetLearner,
  imageQueryId,
  loadImage,
  loadImageBlob,
  cacheSearch,
  cachedSearch,
  claimTheme,
  pushThemes,
  recentThemes,
  health,
  hit,
  loadQuestion,
  loadSession,
  newId,
  recallMemories,
  recentAttempts,
  recordAttempt,
  remember,
  rememberImageQuery,
  resetStore,
  saveImage,
  saveQuestion,
  touchLearner,
};
