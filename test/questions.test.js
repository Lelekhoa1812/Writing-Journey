process.env.UPSTASH_REDIS_REST_URL = '';
process.env.UPSTASH_REDIS_REST_TOKEN = '';
process.env.NEON_POSTGRES_URL = '';
process.env.DATABASE_URL = '';

const test = require('node:test');
const assert = require('node:assert/strict');

const { publicCatalog } = require('../services/examConfig');
const questions = require('../services/questions');
const { evaluateWriting, generateQuestion } = require('../services/orchestrator');
const store = require('../services/store');

test.beforeEach(() => store.resetStore());

const COMBOS = [];
Object.entries(publicCatalog()).forEach(([mode, exam]) => {
  Object.entries(exam.tracks).forEach(([track, config]) => {
    Object.keys(config.tasks).forEach((part) => COMBOS.push({ mode, track, part }));
  });
});

test('there is a validated fallback item for every exam, track and task', () => {
  assert.equal(COMBOS.length, 14);
  COMBOS.forEach((input) => {
    const item = questions.normalizeQuestion(questions.fallbackRaw(input), input);
    assert.ok(item.question && item.question.length > 20, `${input.mode} ${input.track} ${input.part}`);
  });
});

test('IELTS Academic Task 1 fallback ships a rendered chart with trusted facts', () => {
  const input = { mode: 'IELTS', track: 'academic', part: '1' };
  const item = questions.normalizeQuestion(questions.fallbackRaw(input), input);
  assert.match(item.stimulus.visual.svg, /^<svg/);
  assert.ok(item.stimulus.visual.facts.length >= 3);
  assert.equal(item.stimulus.visual.spec.kind, 'line');
});

test('IELTS General Task 1 is a letter with three bullets', () => {
  const input = { mode: 'IELTS', track: 'general', part: '1' };
  const item = questions.normalizeQuestion(questions.fallbackRaw(input), input);
  assert.match(item.question, /Write a letter|write a letter/);
  assert.equal((item.question.match(/^- /gm) || []).length, 3);
});

test('a statement that cites a number absent from the chart data is rejected', () => {
  const input = { mode: 'IELTS', track: 'academic', part: '1' };
  const raw = questions.fallbackRaw(input);
  const bad = { ...raw, statement: 'The line graph below shows that 987654 people used the internet between 2000 and 2020.' };
  assert.throws(() => questions.normalizeQuestion(bad, input));
});

test('a chart spec that fails validation is rejected', () => {
  const input = { mode: 'IELTS', track: 'academic', part: '1' };
  const raw = questions.fallbackRaw(input);
  const bad = { ...raw, chart: { ...raw.chart, kind: 'radar' } };
  assert.throws(() => questions.normalizeQuestion(bad, input));
});

test('Build a Sentence: answer keys never leave the server', async () => {
  const generated = await generateQuestion(
    { mode: 'TOEFL', track: 'ibt', part: '1' },
    { client: {}, slm: 'small', callModel: async () => '{ nope' },
  );
  const wire = JSON.stringify(generated);
  assert.ok(generated.stimulus.items.length >= 5);
  generated.stimulus.items.forEach((item) => {
    assert.equal(item.answer, undefined);
    assert.equal(item.sentence, undefined);
    assert.ok(Array.isArray(item.tiles) && item.tiles.length >= 4);
  });
  assert.doesNotMatch(wire, /"answer"|"sentence"/);
  const saved = await store.loadQuestion(generated.id);
  assert.ok(saved.stimulus.items[0].answer.length >= 4);
});

test('Build a Sentence is graded by code from the stored key, not by a model', async () => {
  const generated = await generateQuestion(
    { mode: 'TOEFL', track: 'ibt', part: '1' },
    { client: {}, slm: 'small', callModel: async () => '{ nope' },
  );
  const saved = await store.loadQuestion(generated.id);
  const answers = saved.stimulus.items.map((item, index) => (index < 3 ? item.answer : [...item.answer].reverse()));
  const never = async () => { throw new Error('model offline'); };
  const report = await evaluateWriting(
    { mode: 'TOEFL', track: 'ibt', part: '1', questionId: generated.id, answers, answer: '' },
    { client: {}, callModel: never, slm: 'small' },
  );
  assert.equal(report.score, 3);
  assert.equal(report.buildResults.filter((item) => item.correct).length, 3);
  assert.equal(report.scoreScale.max, saved.stimulus.items.length);
});

test('an expired Build a Sentence set returns 410', async () => {
  await assert.rejects(
    () => evaluateWriting({ mode: 'TOEFL', track: 'ibt', part: '1', questionId: 'gone', answers: [] }, { client: {}, callModel: async () => '{}' }),
    (error) => error.status === 410,
  );
});

test('chart facts are stored server-side and feed the evaluator', async () => {
  const generated = await generateQuestion(
    { mode: 'IELTS', track: 'academic', part: '1' },
    { client: {}, slm: 'small', callModel: async () => '{ nope' },
  );
  const saved = await store.loadQuestion(generated.id);
  assert.ok(saved.stimulus.visual.facts.length >= 3);
  const seen = [];
  const analysis = '{"taskType":"Task 1","promptRequirements":["overview"],"userThesis":"Overview","paragraphMap":[],"constraints":[],"wordCount":50}';
  const rest = [
    '{"criteria":{"TR":{"score":6,"reason":"ok","evidence":["x"],"nextStep":"n"},"CC":{"score":6,"reason":"ok","evidence":["x"],"nextStep":"n"},"LR":{"score":6,"reason":"ok","evidence":["x"],"nextStep":"n"},"GR":{"score":6,"reason":"ok","evidence":["x"],"nextStep":"n"}}}',
    '{"diagnostics":[],"ideaInsights":[],"cohesionMap":[]}',
    '{"correction":"c","sentenceInsights":[],"vocabularyUpgrades":[],"grammarPatterns":[]}',
    '{"modelAnswer":"m","modelAnswerNotes":[]}',
    '{"practicePlan":[{"priority":1,"focus":"f","drill":"d","successSignal":"s"}]}',
    '{"overview":"o","targetBandGap":[],"topPriorities":[],"encouragement":"e"}',
  ];
  const responses = [analysis, ...rest];
  let index = 0;
  await evaluateWriting(
    { mode: 'IELTS', track: 'academic', part: '1', questionId: generated.id, question: generated.question, answer: 'The chart shows energy use over time. '.repeat(10) },
    { client: {}, callModel: async ({ user }) => { seen.push(user); return responses[index++]; }, model: 'm', slm: 's' },
  );
  assert.ok(seen.slice(1).some((user) => user.includes(saved.stimulus.visual.facts[0])), 'trusted chart facts reach the examiner');
});

test('a verdict blocks an item only when it quotes words that appear in it', () => {
  const text = 'The line graph below shows weekly internet use in one country.';
  assert.equal(questions.normalizeVerdict({ ok: false, problems: [{ quote: 'invented words', reason: 'bad' }] }, text).ok, true);
  assert.equal(questions.normalizeVerdict({ ok: false, issues: ['vague complaint'] }, text).ok, true);
  const real = questions.normalizeVerdict({ ok: false, problems: [{ quote: 'weekly internet use', reason: 'ambiguous unit' }] }, text);
  assert.equal(real.ok, false);
  assert.match(real.issues[0], /ambiguous unit/);
  assert.equal(questions.normalizeVerdict({ ok: true, problems: [] }, text).ok, true);
});

test('a flagged item needs the large model to agree before it is replaced', async () => {
  const models = [];
  const passage = Array.from({ length: 15 }, (_, i) => `Renewable energy project number ${i} reduced costs for several towns and changed how people use power at home.`).join(' ');
  const generated = await generateQuestion(
    { mode: 'PTE', track: 'academic', part: '1' },
    {
      client: {}, model: 'big', slm: 'small',
      callModel: async ({ model, user }) => {
        models.push(model);
        if (/Item text:/.test(user)) return model === 'small' ? '{"ok":false,"problems":[{"quote":"Read the passage","reason":"vague"}]}' : '{"ok":true,"problems":[]}';
        return JSON.stringify({ sourceText: passage });
      },
    },
  );
  assert.ok(models.includes('big'), 'the large model was consulted');
  assert.equal(generated.verified.fallback, false);
});

test('a Build a Sentence set keeps its valid items and fills spoiled ones from stock', () => {
  const input = { mode: 'TOEFL', track: 'ibt', part: '1' };
  const stock = questions.fallbackRaw(input);
  const raw = { items: stock.items.map((item) => ({ ...item })) };
  raw.items[1].answer = ['too', 'few'];
  raw.items[3].answer = raw.items[3].answer.map(() => 'same');
  const out = questions.normalizeQuestion(raw, input);
  assert.equal(out.stimulus.items.length, stock.items.length);
  assert.equal(out.stimulus.items[0].context, stock.items[0].context);
});

test('a TOEFL professor post that keeps talking after its question is cut at the question', () => {
  const input = { mode: 'TOEFL', track: 'ibt', part: '3' };
  const base = questions.fallbackRaw(input);
  const raw = JSON.parse(JSON.stringify(base));
  raw.professor.text = `${raw.professor.text.replace(/\s*$/, '')} Please answer in the forum by Friday.`;
  const out = questions.normalizeQuestion(raw, input);
  assert.ok(/\?$/.test(out.stimulus.professor.text));
});

test('a TOEIC email with no directions gets the standard ETS form', () => {
  const input = { mode: 'TOEIC', track: 'writing', part: '2' };
  const raw = questions.fallbackRaw(input);
  delete raw.role;
  delete raw.requirement;
  delete raw.requiredTasks;
  const out = questions.normalizeQuestion(raw, input);
  assert.match(out.question, /ask at least TWO questions and make ONE request/);
  assert.equal(out.stimulus.requiredTasks, 2);
});

test('the TOEIC opinion essay accepts an opinion directive that is not a question', () => {
  const input = { mode: 'TOEIC', track: 'writing', part: '3' };
  const out = questions.normalizeQuestion({ question: 'Some people think that working from home makes employees more productive than working in an office. Express your opinion about this idea and explain why.' }, input);
  assert.match(out.question, /Express your opinion/);
});

test('essay openings: the same topic opening overlaps, a different topic does not, and generic wording is ignored', () => {
  const { openingOf, overlapsRecent } = require('../services/questions');
  const pension = openingOf('Governments around the world are facing a significant challenge as their populations age and pension systems come under strain. Discuss.');
  const samePension = openingOf('Governments around the world are facing a significant challenge as populations age and pension systems strain. Discuss.');
  const ev = openingOf('Governments around the world are investing heavily in electric vehicles and building charging networks. Discuss.');
  assert.equal(overlapsRecent(samePension, [pension]), true);
  assert.equal(overlapsRecent(ev, [pension]), false);
  assert.equal(overlapsRecent(openingOf('Short prompt.'), [pension]), false, 'too few words to compare');
  assert.equal(overlapsRecent(pension, []), false);
});
