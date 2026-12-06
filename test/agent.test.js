process.env.UPSTASH_REDIS_REST_URL = '';
process.env.UPSTASH_REDIS_REST_TOKEN = '';
process.env.NEON_POSTGRES_URL = '';
process.env.DATABASE_URL = '';

const test = require('node:test');
const assert = require('node:assert/strict');

const { CHAR_BUDGET, COMPACT_AT, KEEP_TURNS, clipHistory, compactEvaluation, rulesFor, runChatTurn } = require('../services/agent');
const { runToolLoop, stripToolMarkup, textToolCalls } = require('../services/nimClient');
const store = require('../services/store');

test.beforeEach(() => store.resetStore());

function scriptedClient(steps) {
  const calls = [];
  let index = 0;
  return {
    calls,
    async complete(request) {
      calls.push(request);
      const step = steps[Math.min(index, steps.length - 1)];
      index += 1;
      return typeof step === 'function' ? step(request) : step;
    },
  };
}

const say = (text) => ({ text, toolCalls: [], model: 'm', keySlot: 1, cachedTokens: 0 });
const call = (name, args, id = 'c1') => ({ text: '', toolCalls: [{ id, name, arguments: args }], model: 'm', keySlot: 1, cachedTokens: 0 });

test('a tool call is executed and its result reaches the model', async () => {
  const client = scriptedClient([call('count_words', { text: 'one two three' }), (request) => {
    const tool = request.messages.find((item) => item.role === 'tool');
    assert.match(tool.content, /"words":3/);
    return say('Three words.');
  }]);
  const result = await runChatTurn({ message: 'How many words?', mode: 'IELTS', part: '2' }, { client });
  assert.equal(result.reply, 'Three words.');
  assert.deepEqual(result.tools, [{ tool: 'count_words', ok: true }]);
});

test('the loop is bounded: tools are withheld on the last round', async () => {
  const seenTools = [];
  const client = scriptedClient([(request) => { seenTools.push(Boolean(request.tools)); return call('count_words', { text: `t${seenTools.length}` }, `c${seenTools.length}`); }]);
  const result = await runToolLoop({
    pool: client, messages: [{ role: 'user', content: 'hi' }], tools: [{ name: 'count_words' }],
    execute: async () => ({ words: 1 }), maxRounds: 3,
  });
  assert.equal(seenTools[0], true);
  assert.equal(seenTools[1], true);
  assert.equal(seenTools[2], false);
  assert.ok(result.text.length > 0);
  assert.ok(client.calls.length <= 4);
});

test('an identical repeated tool call is answered from cache, not executed twice', async () => {
  let executed = 0;
  const client = scriptedClient([call('get_exam_rules', {}, 'a'), call('get_exam_rules', {}, 'b'), say('Done.')]);
  const result = await runToolLoop({
    pool: client, messages: [{ role: 'user', content: 'rules' }], tools: [{ name: 'get_exam_rules' }],
    execute: async () => { executed += 1; return { ok: true }; }, maxRounds: 4,
  });
  assert.equal(executed, 1);
  assert.equal(result.steps.filter((step) => step.repeated).length, 1);
  assert.equal(result.text, 'Done.');
});

test('a tool that throws becomes an error result, not a crash', async () => {
  const client = scriptedClient([call('boom', {}), say('Sorry.')]);
  const result = await runToolLoop({
    pool: client, messages: [{ role: 'user', content: 'x' }], tools: [{ name: 'boom' }],
    execute: async () => { throw new Error('nope'); }, maxRounds: 3,
  });
  assert.equal(result.steps[0].ok, false);
  assert.equal(result.text, 'Sorry.');
});

test('tool calls printed as text are parsed and stripped from answers', () => {
  const raw = '<tool_call>get_exam_rules<arg_key>exam</arg_key><arg_value>TOEFL</arg_value></tool_call>';
  assert.deepEqual(textToolCalls(raw)[0].arguments, { exam: 'TOEFL' });
  assert.equal(textToolCalls(raw)[0].name, 'get_exam_rules');
  assert.equal(stripToolMarkup(`Answer. ${raw}`), 'Answer.');
});

test('the model never sees raw tool markup as the final answer', async () => {
  const markup = say('<tool_call>count_words<arg_key>text</arg_key><arg_value>a b</arg_value></tool_call>');
  const client = scriptedClient([markup, say('Two words.')]);
  const result = await runChatTurn({ message: 'count a b', mode: 'IELTS', part: '2' }, { client });
  assert.doesNotMatch(result.reply, /tool_call/);
  assert.equal(result.reply, 'Two words.');
});

test('turns are stored and replayed on the next request', async () => {
  const client = scriptedClient([say('First answer.'), (request) => {
    const roles = request.messages.map((item) => item.role);
    assert.deepEqual(roles.slice(0, 3), ['system', 'user', 'assistant']);
    return say('Second answer.');
  }]);
  const first = await runChatTurn({ message: 'First question', sessionId: 'session-aaaa1111', mode: 'IELTS', part: '2' }, { client });
  await runChatTurn({ message: 'Second question', sessionId: first.sessionId, mode: 'IELTS', part: '2' }, { client });
  const stored = await store.loadSession(`anon:${first.sessionId}`);
  assert.equal(stored.turns.length, 4);
});

test('a long session folds old turns into a summary and stays bounded', async () => {
  const sessionId = 'session-bbbb2222';
  for (let i = 0; i < COMPACT_AT + 4; i += 1) {
    await store.appendTurns(`anon:${sessionId}`, [{ role: 'user', content: `question ${i}` }, { role: 'assistant', content: `answer ${i}` }]);
  }
  let summarised = false;
  const client = scriptedClient([(request) => {
    if (/maintain a short memory/.test(request.messages[0].content)) { summarised = true; return say('The learner asked many questions about IELTS.'); }
    return say('Fine.');
  }, say('Final.')]);
  const result = await runChatTurn({ message: 'Another one', sessionId, mode: 'IELTS', part: '2' }, { client });
  assert.equal(summarised, true);
  assert.equal(result.window.compacted, true);
  const stored = await store.loadSession(`anon:${sessionId}`);
  assert.match(stored.summary, /many questions/);
  assert.ok(stored.turns.length <= KEEP_TURNS + 2);
});

test('if summarising fails, the request still succeeds with a bounded window', async () => {
  const sessionId = 'session-cccc3333';
  for (let i = 0; i < COMPACT_AT + 4; i += 1) await store.appendTurns(`anon:${sessionId}`, [{ role: 'user', content: `q${i}` }]);
  const client = scriptedClient([(request) => {
    if (/maintain a short memory/.test(request.messages[0].content)) throw new Error('summary model down');
    return say('Still answered.');
  }]);
  const result = await runChatTurn({ message: 'Hello', sessionId, mode: 'IELTS', part: '2' }, { client });
  assert.equal(result.reply, 'Still answered.');
});

test('clipHistory enforces the character budget and opens on a user turn', () => {
  const turns = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x'.repeat(1200) }));
  const clipped = clipHistory(turns);
  assert.ok(clipped.reduce((sum, item) => sum + item.content.length, 0) <= CHAR_BUDGET);
  assert.equal(clipped[0].role, 'user');
});

test('a model outage returns a degraded reply and keeps the session clean', async () => {
  const client = { async complete() { throw Object.assign(new Error('exhausted'), { code: 'nim_exhausted' }); } };
  const result = await runChatTurn({ message: 'Hello', sessionId: 'session-dddd4444', mode: 'IELTS', part: '2' }, { client });
  assert.equal(result.degraded, true);
  assert.equal((await store.loadSession('anon:session-dddd4444')).turns.length, 0);
});

test('remember_fact is capped per turn and needs a learner', async () => {
  const client = scriptedClient([
    { text: '', model: 'm', toolCalls: ['one', 'two', 'three'].map((fact, i) => ({ id: `r${i}`, name: 'remember_fact', arguments: { kind: 'goal', fact: `Fact ${fact} here` } })) },
    say('Noted.'),
  ]);
  await runChatTurn({ message: 'Remember things', learnerId: 'learner0123456789abcdef', mode: 'IELTS', part: '2' }, { client });
  assert.equal((await store.recallMemories('learner0123456789abcdef', 10)).length, 2);
});

test('rules come from the registry, with the real Build a Sentence length', () => {
  const rules = rulesFor({ exam: 'TOEFL', task: '1', track: 'ibt' });
  assert.equal(rules.scoreScale.max, 10);
  assert.match(rules.scoreNote, /One point per sentence/);
  assert.equal(rulesFor({ exam: 'IELTS', task: '2', track: 'academic' }).minWords, 250);
});

test('the evaluation snapshot sent to the model is compact', () => {
  const big = { mode: 'IELTS', overview: 'x'.repeat(5000), criteria: { TR: { score: 6, reason: 'y'.repeat(900) } }, secret: 'drop me' };
  const compact = compactEvaluation(big);
  assert.ok(compact.overview.length <= 700);
  assert.ok(compact.criteria.TR.reason.length <= 240);
  assert.equal(compact.secret, undefined);
});

test('an empty message is rejected', async () => {
  await assert.rejects(() => runChatTurn({ message: '   ' }, { client: scriptedClient([say('x')]) }), { status: 400 });
});
