const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const { assistChat, evaluateWriting, generateQuestion } = require('./services/orchestrator');
const { loadNimKeys } = require('./services/nimClient');
const { publicCatalog } = require('./services/examConfig');
const { loadFishKeys, synthesize, MAX_CHARS: TTS_MAX_CHARS } = require('./services/tts');
const store = require('./services/store');
const { fetchImage } = require('./services/images');

const app = express();
const IMAGE_ID = /^[a-f0-9]{24}$/;
const PORT = process.env.PORT || 3000;
const COOKIE = 'wj_lid';
const LEARNER_ID = /^[a-f0-9]{24}$/;
const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

// Input caps. Every field a client sends is bounded before it reaches a model.
const LIMITS = {
  answer: 12000,
  question: 6000,
  notes: 2000,
  image: 4 * 1024 * 1024,
  message: 2000,
  tts: 1500,
};

// Calls allowed per learner and window. A shared bucket per IP guards fresh cookies.
const RATES = {
  evaluate: { limit: 20, windowS: 3600 },
  question: { limit: 40, windowS: 3600 },
  chat: { limit: 40, windowS: 600 },
  tts: { limit: 40, windowS: 600 },
  image: { limit: 240, windowS: 600 },
};

app.set('trust proxy', 1);

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  const match = header.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!match) return '';
  try {
    return decodeURIComponent(match.slice(name.length + 1));
  } catch {
    return '';
  }
}

// The learner id lives in an httpOnly cookie. The body can never choose it.
function identify(req, res, next) {
  let id = readCookie(req, COOKIE);
  if (!LEARNER_ID.test(id)) {
    id = store.newId();
    res.cookie(COOKIE, id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: IS_PROD,
      maxAge: 365 * 24 * 3600 * 1000,
      path: '/',
    });
    store.touchLearner(id).catch(() => {});
  }
  req.learnerId = id;
  next();
}

function limited(name) {
  return async (req, res, next) => {
    const rule = RATES[name];
    const [mine, shared] = await Promise.all([
      store.hit(`${name}:l:${req.learnerId}`, rule.limit, rule.windowS),
      store.hit(`${name}:ip:${req.ip}`, rule.limit * 3, rule.windowS),
    ]);
    if (!mine.allowed || !shared.allowed) {
      res.set('Retry-After', String(Math.min(rule.windowS, 600)));
      return res.status(429).json({ error: 'Too many requests. Wait a little and try again.' });
    }
    return next();
  };
}

// Past this the function would be killed with no reply, so answer first.
function deadline(ms) {
  return (req, res, next) => {
    const timer = setTimeout(() => {
      if (!res.headersSent) res.status(504).json({ error: 'That took too long. Nothing was lost. Try again.' });
    }, ms);
    res.on('close', () => clearTimeout(timer));
    next();
  };
}

function tooLong(body, field, max) {
  return typeof body?.[field] === 'string' && body[field].length > max;
}

function fail(res, error, message) {
  const status = Number(error?.status) >= 400 && Number(error.status) < 600 ? Number(error.status) : 500;
  return res.status(status).json({ error: status === 500 ? message : error.message });
}

app.get('/health', async (req, res) => {
  const keyCount = loadNimKeys().length;
  const fishKeys = loadFishKeys().length;
  const memory = store.health();
  return res.json({
    ok: keyCount > 0,
    provider: 'nvidia-nim',
    keyCount,
    tts: { provider: 'fish-audio', keyCount: fishKeys },
    memory,
  });
});

app.use(cors());
app.use(express.json({ limit: '6mb' }));

app.get('/catalog', (req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  return res.json(publicCatalog());
});

const clientDist = path.join(__dirname, 'client', 'dist');
app.use(express.static(clientDist));
app.get('/', (req, res) => res.status(503).type('text').send('The client is not built. Run npm run build.'));

// Streams one JSON object per line: a 'score' event as soon as the examiner is done (partial: true), then a
// 'report' event with the full report, or an 'error' event. Only used when the client asks with ?stream=1.
async function streamEvaluation(res, payload) {
  res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const send = (type, data) => { if (!res.writableEnded) res.write(`${JSON.stringify({ type, data })}\n`); };
  try {
    const report = await evaluateWriting(payload, { onScore: (partial) => send('score', partial) });
    send('report', report);
  } catch (err) {
    const status = Number(err?.status);
    const message = status >= 400 && status < 500 ? err.message : 'Failed to evaluate answer after retrying the agent workflow.';
    send('error', { error: message, status: status >= 400 && status < 500 ? status : 500 });
  }
  return res.end();
}

app.post('/evaluate', deadline(270000), identify, limited('evaluate'), async (req, res) => {
  try {
    const body = req.body || {};
    const hasTiles = Array.isArray(body.answers) && body.answers.length > 0;
    if (!String(body.answer || '').trim() && !hasTiles) {
      return res.status(400).json({ error: 'Answer is required for evaluation.' });
    }
    if (tooLong(body, 'answer', LIMITS.answer) || tooLong(body, 'question', LIMITS.question) || tooLong(body, 'notes', LIMITS.notes) || tooLong(body, 'image', LIMITS.image)) {
      return res.status(413).json({ error: 'That submission is too long.' });
    }
    if (req.query.stream === '1') return await streamEvaluation(res, { ...body, learnerId: req.learnerId });
    const report = await evaluateWriting({ ...body, learnerId: req.learnerId });
    return res.json(report);
  } catch (err) {
    return fail(res, err, 'Failed to evaluate answer after retrying the agent workflow.');
  }
});

app.post('/generate-question', deadline(270000), identify, limited('question'), async (req, res) => {
  try {
    if (!req.body?.mode || !req.body?.part) {
      return res.status(400).json({ error: 'Mode and writing task are required.' });
    }
    const question = await generateQuestion({ ...req.body, learnerId: req.learnerId });
    return res.json(question);
  } catch (err) {
    return fail(res, err, 'Failed to generate a writing question after retrying.');
  }
});

app.post('/chat-assist', deadline(270000), identify, limited('chat'), async (req, res) => {
  try {
    if (!req.body?.message) {
      return res.status(400).json({ error: 'Message is required.' });
    }
    if (tooLong(req.body, 'message', LIMITS.message)) {
      return res.status(413).json({ error: 'That message is too long.' });
    }
    const reply = await assistChat({ ...req.body, learnerId: req.learnerId });
    return res.json(reply);
  } catch (err) {
    return fail(res, err, 'Failed to get chat response after retrying.');
  }
});

app.post('/chat-reset', identify, async (req, res) => {
  const sessionId = String(req.body?.sessionId || '');
  if (/^[A-Za-z0-9_-]{8,64}$/.test(sessionId)) await store.clearSession(`${req.learnerId}:${sessionId}`);
  return res.json({ ok: true });
});

app.post('/tts', deadline(90000), identify, limited('tts'), async (req, res) => {
  try {
    const text = String(req.body?.text || '');
    if (!text.trim()) return res.status(400).json({ error: 'Text is required.' });
    if (text.length > TTS_MAX_CHARS) return res.status(413).json({ error: `That text is too long to read aloud. The limit is ${TTS_MAX_CHARS} characters.` });
    const { audio, chunks, chars } = await synthesize(text);
    res.set({
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(audio.length),
      'Cache-Control': 'private, max-age=3600',
      'X-Tts-Chunks': String(chunks),
      'X-Tts-Chars': String(chars),
    });
    return res.send(audio);
  } catch (err) {
    if (err.code === 'tts_empty') return res.status(400).json({ error: err.message });
    if (err.code === 'tts_unconfigured') return res.status(503).json({ error: 'Read aloud is not set up on this server.' });
    return res.status(502).json({ error: 'Read aloud is unavailable right now. Try again shortly.' });
  }
});

// Serves a validated picture by id. The upstream URL stays on the server and is fetched with the
// same SSRF-safe downloader used during validation.
app.get('/image/:id', identify, limited('image'), async (req, res) => {
  if (!IMAGE_ID.test(req.params.id)) return res.status(404).json({ error: 'Picture not found.' });
  try {
    const record = await store.loadImage(req.params.id);
    if (!record) return res.status(404).json({ error: 'Picture not found.' });
    // Stored bytes come first (Pixabay pictures are kept on our side, never streamed from their URL).
    const stored = await store.loadImageBlob(req.params.id);
    if (!stored && /pixabay/i.test(String(record.provider || ''))) return res.status(404).json({ error: 'Picture not found.' });
    const picture = stored || await fetchImage(record.upstream);
    res.set({
      'Content-Type': picture.contentType,
      'Content-Length': String(picture.buffer.length),
      'Cache-Control': 'public, max-age=604800, immutable',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(picture.buffer);
  } catch (err) {
    return res.status(502).json({ error: 'The picture is unavailable right now.' });
  }
});

// A learner can erase everything the desk remembers about them.
app.delete('/memory', identify, async (req, res) => {
  const ok = await store.forgetLearner(req.learnerId);
  if (!ok) return res.status(502).json({ error: 'The desk could not erase everything just now. Try again shortly.' });
  return res.json({ ok: true });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Writer listening on port ${PORT}`);
  });
}

module.exports = app;
