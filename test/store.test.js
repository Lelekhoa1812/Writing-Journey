// These tests run against the in-process fallback. Real Redis and Postgres are never touched.
process.env.UPSTASH_REDIS_REST_URL = '';
process.env.UPSTASH_REDIS_REST_TOKEN = '';
process.env.NEON_POSTGRES_URL = '';
process.env.DATABASE_URL = '';

const test = require('node:test');
const assert = require('node:assert/strict');
const store = require('../services/store');

test.beforeEach(() => store.resetStore());

test('health reports no backends when none are configured', () => {
  assert.deepEqual(store.health(), { redis: false, postgres: false });
});

test('the session window never grows past WINDOW_TURNS', async () => {
  for (let i = 0; i < 40; i += 1) {
    await store.appendTurns('s1', [{ role: 'user', content: `q${i}` }, { role: 'assistant', content: `a${i}` }]);
  }
  const session = await store.loadSession('s1');
  assert.equal(session.turns.length, store.WINDOW_TURNS);
  assert.equal(session.turns.at(-1).content, 'a39');
});

test('a very long turn is truncated before it is stored', async () => {
  await store.appendTurns('s2', [{ role: 'user', content: 'x'.repeat(10000) }]);
  const session = await store.loadSession('s2');
  assert.equal(session.turns[0].content.length, 4000);
});

test('compaction stores the summary and keeps only the newest turns', async () => {
  for (let i = 0; i < 10; i += 1) await store.appendTurns('s3', [{ role: 'user', content: `u${i}` }]);
  await store.compactSession('s3', 'The learner wants band 7.', 3);
  const session = await store.loadSession('s3');
  assert.equal(session.summary, 'The learner wants band 7.');
  assert.deepEqual(session.turns.map((turn) => turn.content), ['u7', 'u8', 'u9']);
});

test('clearSession removes the window and the summary', async () => {
  await store.appendTurns('s4', [{ role: 'user', content: 'hi' }]);
  await store.compactSession('s4', 'summary', 1);
  await store.clearSession('s4');
  assert.deepEqual(await store.loadSession('s4'), { turns: [], summary: '' });
});

test('rate limiting allows up to the limit and then blocks', async () => {
  const results = [];
  for (let i = 0; i < 4; i += 1) results.push((await store.hit('t', 3, 60)).allowed);
  assert.deepEqual(results, [true, true, true, false]);
  assert.equal((await store.hit('other', 3, 60)).allowed, true);
});

test('learner memory is recorded, recalled newest first, and erasable', async () => {
  await store.remember('L1', 'goal', 'Reach TOEFL 5 by March.');
  await store.remember('L1', 'weakness', 'Articles.');
  await store.recordAttempt('L1', { exam: 'IELTS', task: 'academic:2', score: 6.5, scoreMax: 9, traits: { TR: 6 }, wordCount: 260, priorities: ['examples'] });
  const [memories, attempts] = await Promise.all([store.recallMemories('L1', 10), store.recentAttempts('L1', 5)]);
  assert.equal(memories.length >= 2, true);
  assert.equal(attempts[0].score, 6.5);
  await store.forgetLearner('L1');
  assert.equal((await store.recallMemories('L1', 10)).length, 0);
  assert.equal((await store.recentAttempts('L1', 5)).length, 0);
});

test('memories are separate per learner', async () => {
  await store.remember('A', 'goal', 'Goal A');
  await store.remember('B', 'goal', 'Goal B');
  assert.deepEqual((await store.recallMemories('A', 5)).map((item) => item.body), ['Goal A']);
});

test('questions round-trip by id', async () => {
  await store.saveQuestion('q1', 'TOEFL', 'ibt:1', { id: 'q1', stimulus: { items: [{ answer: ['a'] }] } });
  assert.equal((await store.loadQuestion('q1')).stimulus.items[0].answer[0], 'a');
  assert.equal(await store.loadQuestion('missing'), null);
});

test('newId is 24 hex characters', () => {
  assert.match(store.newId(), /^[a-f0-9]{24}$/);
});

test('the rate limiter keeps counting in process when Redis errors', async () => {
  store.resetStore();
  const broken = { incr: async () => { throw new Error('down'); }, expire: async () => {} };
  const original = store.__setRedisForTest;
  assert.equal(typeof original, 'function');
  store.__setRedisForTest(broken);
  const first = await store.hit('t:l:x', 2, 60);
  const second = await store.hit('t:l:x', 2, 60);
  const third = await store.hit('t:l:x', 2, 60);
  assert.deepEqual([first.allowed, second.allowed, third.allowed], [true, true, false]);
  store.__setRedisForTest(undefined);
});

test('a question stays loadable from Redis when Postgres is unavailable', async () => {
  store.resetStore();
  const kv = new Map();
  store.__setRedisForTest({ set: async (key, value) => { kv.set(key, value); }, get: async (key) => kv.get(key) || null });
  await store.saveQuestion('qid123', 'TOEFL', 'ibt:1', { stimulus: { items: [{ answer: ['a'] }] } });
  const loaded = await store.loadQuestion('qid123');
  assert.equal(loaded.stimulus.items.length, 1);
  store.__setRedisForTest(undefined);
});
