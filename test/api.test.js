process.env.UPSTASH_REDIS_REST_URL = '';
process.env.UPSTASH_REDIS_REST_TOKEN = '';
process.env.NEON_POSTGRES_URL = '';
process.env.DATABASE_URL = '';
for (let slot = 1; slot <= 9; slot += 1) process.env[`FISH_AUDIO_API_KEY_${slot}`] = '';

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../index');
const store = require('../services/store');

let server;
let base;
test.before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());
test.beforeEach(() => store.resetStore());

const post = (path, body, headers = {}) => fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('read aloud rejects text over the service limit instead of cutting it silently', async () => {
  const { MAX_CHARS } = require('../services/tts');
  const response = await post('/tts', { text: 'a'.repeat(MAX_CHARS + 1) });
  assert.equal(response.status, 413);
  assert.match((await response.json()).error, new RegExp(String(MAX_CHARS)));
});

test('health reports memory backends and TTS keys without exposing secrets', async () => {
  const body = await (await fetch(`${base}/health`)).json();
  assert.equal(body.memory.redis, false);
  assert.equal(body.tts.keyCount, 0);
  assert.doesNotMatch(JSON.stringify(body), /nvapi|Bearer|postgres:/);
});

test('catalog lists four exams and is cacheable', async () => {
  const response = await fetch(`${base}/catalog`);
  assert.match(response.headers.get('cache-control'), /max-age/);
  assert.deepEqual(Object.keys(await response.json()), ['IELTS', 'PTE', 'TOEFL', 'TOEIC']);
});

test('a first visit sets an httpOnly learner cookie and a returning one keeps it', async () => {
  const first = await post('/evaluate', {});
  const cookie = first.headers.get('set-cookie');
  assert.match(cookie, /wj_lid=[a-f0-9]{24}/);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  const second = await post('/evaluate', {}, { cookie: cookie.split(';')[0] });
  assert.equal(second.headers.get('set-cookie'), null);
});

test('streamed evaluation still returns a plain JSON 400 when the answer is missing', async () => {
  const response = await post('/evaluate?stream=1', {});
  assert.equal(response.status, 400);
  assert.match(response.headers.get('content-type'), /application\/json/);
  assert.match((await response.json()).error, /Answer is required/);
});

test('a streamed marking that fails sends an error event with the status, not a half-written report', async () => {
  const response = await post('/evaluate?stream=1', { mode: 'TOEFL', track: 'ibt', part: '1', questionId: 'gone-question', answer: 'A short answer about a campus library.' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/x-ndjson/);
  const events = (await response.text()).trim().split('\n').map((line) => JSON.parse(line));
  assert.equal(events.at(-1).type, 'error');
  assert.equal(events.at(-1).data.status, 410);
  assert.ok(!events.some((event) => event.type === 'report'));
});

test('missing fields return 400 and oversize fields return 413', async () => {
  assert.equal((await post('/evaluate', {})).status, 400);
  assert.equal((await post('/generate-question', {})).status, 400);
  assert.equal((await post('/chat-assist', {})).status, 400);
  assert.equal((await post('/evaluate', { answer: 'x'.repeat(13000) })).status, 413);
  assert.equal((await post('/chat-assist', { message: 'x'.repeat(2500) })).status, 413);
});

test('the body cannot choose the learner id', async () => {
  const response = await post('/chat-assist', { message: '', learnerId: 'attacker' });
  assert.equal(response.status, 400);
});

test('TTS says so plainly when it is not configured, and rejects empty text', async () => {
  assert.equal((await post('/tts', { text: 'Hello there.' })).status, 503);
  assert.equal((await post('/tts', { text: '   ' })).status, 400);
});

test('requests beyond the per-learner limit get 429 with Retry-After', async () => {
  const cookie = `wj_lid=${'a'.repeat(24)}`;
  let last;
  for (let i = 0; i < 41; i += 1) last = await post('/chat-assist', {}, { cookie });
  assert.equal(last.status, 429);
  assert.ok(last.headers.get('retry-after'));
});

test('DELETE /memory erases the learner and chat-reset clears a session', async () => {
  const cookie = `wj_lid=${'b'.repeat(24)}`;
  await store.remember('b'.repeat(24), 'goal', 'Goal to erase');
  const gone = await fetch(`${base}/memory`, { method: 'DELETE', headers: { cookie } });
  assert.equal(gone.status, 200);
  assert.equal((await store.recallMemories('b'.repeat(24), 5)).length, 0);
  await store.appendTurns(`${'b'.repeat(24)}:session-reset01`, [{ role: 'user', content: 'hi' }]);
  await post('/chat-reset', { sessionId: 'session-reset01' }, { cookie });
  assert.equal((await store.loadSession(`${'b'.repeat(24)}:session-reset01`)).turns.length, 0);
});

test('a malformed cookie is replaced instead of crashing', async () => {
  const res = await post('/chat-assist', {}, { cookie: 'wj_lid=%E0%A4%A' });
  assert.equal(res.status, 400);
  assert.ok((res.headers.get('set-cookie') || '').includes('wj_lid='));
});

test('erasing a learner also erases their chat sessions', async () => {
  const id = 'c'.repeat(24);
  await store.appendTurns(`${id}:session-gone01`, [{ role: 'user', content: 'hi' }]);
  const gone = await fetch(`${base}/memory`, { method: 'DELETE', headers: { cookie: `wj_lid=${id}` } });
  assert.equal(gone.status, 200);
  assert.equal((await store.loadSession(`${id}:session-gone01`)).turns.length, 0);
});

test('evaluate rejects an empty answer and an empty tile list', async () => {
  assert.equal((await post('/evaluate', { mode: 'TOEFL', part: 'build-sentence', answers: [] })).status, 400);
  assert.equal((await post('/evaluate', { mode: 'IELTS', part: '2', answer: '   ' })).status, 400);
});
