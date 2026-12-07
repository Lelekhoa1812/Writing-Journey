const test = require('node:test');
const assert = require('node:assert/strict');

const { extractJson } = require('../services/jsonUtils');
const { calculateOverallScore, roundToHalf } = require('../services/score');
const { normalizeEndpoint, runJsonAgent } = require('../services/azureClient');
const { normalizeExaminer } = require('../services/validators');
const { evaluateWriting, generateQuestion } = require('../services/orchestrator');
const { chatAssistant, synthesis } = require('../services/prompts');
const store = require('../services/store');

test.beforeEach(() => store.resetStore());

const IELTS_SCRIPT = (criteria) => [
  '{"taskType":"Task 2 opinion essay","promptRequirements":["state opinion"],"userThesis":"Agree","paragraphMap":[{"paragraph":1,"purpose":"intro","strength":"clear","concern":"thin thesis"}],"constraints":["250 words"],"wordCount":260}',
  JSON.stringify({ criteria }),
  '{"diagnostics":[{"criterion":"TR","issue":"Underdeveloped example","rootCause":"Explains result, not cause","whyItMatters":"Limits depth","fixStrategy":"Add cause-effect chain"}],"ideaInsights":[{"originalIdea":"technology is good","problem":"too broad","deeperAlternative":"show one concrete learning benefit"}],"cohesionMap":[{"step":1,"role":"intro","linkQuality":"clear","improvement":"preview both reasons"}]}',
  '{"correction":"Your ~~make a damage~~ **cause harm**.","sentenceInsights":[{"sentenceNumber":1,"original":"make a damage","revised":"cause harm","issueType":"collocation","whyWrong":"unnatural phrase","principle":"use verb-noun collocations"}],"vocabularyUpgrades":[{"original":"good","upgrade":"beneficial","reason":"more academic"}],"grammarPatterns":[{"pattern":"articles","problem":"missing article","exampleFix":"a significant effect"}]}',
  '{"modelAnswer":"A target-band model answer.","modelAnswerNotes":["clear position"]}',
  '{"practicePlan":[{"priority":1,"focus":"Develop examples","drill":"write cause-effect chains","successSignal":"each idea has why and result"}]}',
  '{"overview":"You are close to band 7 but need deeper support.","targetBandGap":["depth"],"topPriorities":["examples"],"encouragement":"Good foundation."}',
];

function scripted(responses) {
  let index = 0;
  return async () => responses[index++];
}

test('chat prompt quotes the published limits for every exam', () => {
  const prompt = chatAssistant({ message: 'How long is a summary?', mode: 'PTE', part: '1' });
  assert.match(prompt.system, /5 to 75 words/);
  assert.match(prompt.system, /1 to 6 band/);
  assert.match(prompt.system, /Question 8 opinion essay/);
});

test('extractJson handles fenced JSON and surrounding prose', () => {
  assert.deepEqual(extractJson('Here:\n```json\n{"TR":7,"CC":6.5,}\n```'), { TR: 7, CC: 6.5 });
});

test('IELTS task band is the mean of whole-band criteria rounded to a half band', () => {
  assert.equal(roundToHalf(6.74), 6.5);
  assert.equal(roundToHalf(6.76), 7);
  assert.equal(calculateOverallScore({ TR: 7, CC: 6, LR: 7, GR: 6 }), 6.5);
  assert.equal(calculateOverallScore({ TR: 7, CC: 7, LR: 7, GR: 6 }), 7);
  assert.equal(calculateOverallScore({ TR: 6, CC: 6, LR: 6, GR: 7 }), 6.5);
});

test('normalizeEndpoint appends OpenAI-compatible route once', () => {
  assert.equal(normalizeEndpoint('https://example.openai.azure.com'), 'https://example.openai.azure.com/openai/v1');
  assert.equal(normalizeEndpoint('https://example.openai.azure.com/openai/v1/'), 'https://example.openai.azure.com/openai/v1');
});

test('runJsonAgent retries malformed JSON up to success', async () => {
  let calls = 0;
  const result = await runJsonAgent({
    client: {}, model: 'm', name: 'Retry Agent', system: 's', user: 'u',
    validate: (value) => { if (!value.ok) throw new Error('bad shape'); return value; },
    fallback: { ok: false },
    callModel: async () => { calls += 1; return calls < 3 ? '{ bad json' : '{"ok":true}'; },
  });
  assert.equal(calls, 3);
  assert.equal(result.data.ok, true);
  assert.equal(result.trace.attempts, 3);
});

test('runJsonAgent stops after the NIM pool is exhausted', async () => {
  let calls = 0;
  const error = new Error('NIM pool exhausted after 7 dispatches. Last status: 503.');
  error.code = 'nim_exhausted';
  const result = await runJsonAgent({
    client: {}, model: 'llm', name: 'Pool Agent', system: 's', user: 'u', fallback: { ok: false },
    callModel: async () => { calls += 1; throw error; },
  });
  assert.equal(calls, 1);
  assert.equal(result.data.ok, false);
});

test('normalizeExaminer forces IELTS criteria to whole bands', () => {
  const result = normalizeExaminer({
    criteria: {
      TR: { score: 6.5, reason: 'thin' }, CC: { score: 6, reason: 'clear' },
      LR: { score: 6, reason: 'basic' }, GR: { score: 6, reason: 'simple' },
    },
  }, 'IELTS', { part: '2', track: 'academic', wordCount: 260 });
  assert.equal(Number.isInteger(result.criteria.TR.score), true);
});

test('evaluateWriting assembles a multi-agent IELTS report', async () => {
  const criteria = {
    TR: { score: 6, reason: 'Ideas need depth', evidence: ['thin example'], nextStep: 'develop examples' },
    CC: { score: 7, reason: 'Mostly logical', evidence: ['clear paragraphs'], nextStep: 'sharpen links' },
    LR: { score: 6, reason: 'Some awkward collocations', evidence: ['make a damage'], nextStep: 'learn collocations' },
    GR: { score: 6, reason: 'Sentence control varies', evidence: ['agreement errors'], nextStep: 'proofread clauses' },
  };
  const report = await evaluateWriting(
    { mode: 'IELTS', track: 'academic', targetScore: '7.0', part: '2', question: 'Discuss both views.', answer: `${'Technology helps students learn. '.repeat(60)}` },
    { client: {}, callModel: scripted(IELTS_SCRIPT(criteria)), model: 'main', slm: 'small' },
  );
  assert.equal(report.mode, 'IELTS');
  assert.equal(report.score, 6.5);
  assert.equal(report.TR, 6);
  assert.equal(report.overview, 'You are close to band 7 but need deeper support.');
  assert.equal(report.sentenceInsights[0].issueType, 'collocation');
  assert.equal(report.agentTraceSummary.length, 7);
  assert.match(report.scoreNotice, /not an official IELTS result/);
});

test('the synthesis prompt carries the examiner marks exactly, so the overview cannot restate them wrongly', () => {
  const examiner = { criteria: { Content: { score: 6, max: 6, label: 'Content' }, Form: { score: 2, max: 2, label: 'Form' }, Vocabulary: { score: 2, max: 2, label: 'Vocabulary' } } };
  const prompt = synthesis({ mode: 'PTE', part: '2', track: 'academic', examiner, diagnosis: {}, correction: {} });
  assert.match(prompt.user, /Marks \(copy exactly if you quote any\): Content 6 of 6; Form 2 of 2; Vocabulary 2 of 2/);
  assert.match(prompt.system, /Never call a mark a band, a threshold or a maximum/);
});

test('evaluateWriting emits the score as a partial report before the coaching is finished', async () => {
  const criteria = {
    TR: { score: 6, reason: 'Ideas need depth', evidence: ['thin example'], nextStep: 'develop examples' },
    CC: { score: 7, reason: 'Mostly logical', evidence: ['clear paragraphs'], nextStep: 'sharpen links' },
    LR: { score: 6, reason: 'Some awkward collocations', evidence: ['make a damage'], nextStep: 'learn collocations' },
    GR: { score: 6, reason: 'Sentence control varies', evidence: ['agreement errors'], nextStep: 'proofread clauses' },
  };
  const partials = [];
  const report = await evaluateWriting(
    { mode: 'IELTS', track: 'academic', targetScore: '7.0', part: '2', question: 'Discuss both views.', answer: `${'Technology helps students learn. '.repeat(60)}` },
    { client: {}, callModel: scripted(IELTS_SCRIPT(criteria)), model: 'main', slm: 'small', onScore: (partial) => partials.push(partial) },
  );
  assert.equal(partials.length, 1);
  assert.equal(partials[0].partial, true);
  assert.equal(partials[0].score, 6.5);
  assert.equal(partials[0].overview, undefined);
  assert.equal(report.partial, undefined);
  assert.equal(report.score, 6.5);
});

test('evaluateWriting removes a false IELTS length penalty', async () => {
  const criteria = {
    TR: { score: 6, reason: 'The essay is under the required 250-word minimum (249 words). Ideas still need a clearer example.', evidence: ['one'], nextStep: 'extend' },
    CC: { score: 7, reason: 'Clear order.', evidence: ['p'], nextStep: 'keep' },
    LR: { score: 7, reason: 'Precise words.', evidence: ['r'], nextStep: 'keep' },
    GR: { score: 7, reason: 'Controlled.', evidence: ['c'], nextStep: 'keep' },
  };
  const report = await evaluateWriting(
    { mode: 'IELTS', part: '2', track: 'academic', targetScore: '7.0', question: 'Discuss both views.', answer: 'example '.repeat(260) },
    { client: {}, callModel: scripted(IELTS_SCRIPT(criteria)), model: 'main', slm: 'small' },
  );
  assert.ok(report.wordCount >= 250);
  assert.doesNotMatch(report.criteria.TR.reason, /249 words/);
  assert.match(report.criteria.TR.reason, /clearer example/);
});

test('evaluateWriting scores a PTE essay as trait points and refuses a 10 to 90 score', async () => {
  const responses = [
    '{"taskType":"PTE Write Essay","promptRequirements":["answer"],"userThesis":"Agree","paragraphMap":[],"constraints":["200-300 words"],"wordCount":240}',
    '{"criteria":{"Content":{"score":4,"reason":"Relevant","evidence":["x"],"nextStep":"add"},"Form":{"score":2,"reason":"In range","evidence":["x"],"nextStep":"keep"},"Development":{"score":4,"reason":"Clear","evidence":["x"],"nextStep":"link"},"Grammar":{"score":1,"reason":"Errors","evidence":["x"],"nextStep":"check"},"LinguisticRange":{"score":4,"reason":"Adequate","evidence":["x"],"nextStep":"vary"},"Vocabulary":{"score":1,"reason":"Adequate","evidence":["x"],"nextStep":"vary"},"Spelling":{"score":2,"reason":"Fine","evidence":["x"],"nextStep":"keep"}}}',
    '{"diagnostics":[],"ideaInsights":[],"cohesionMap":[]}',
    '{"correction":"A corrected draft.","sentenceInsights":[],"vocabularyUpgrades":[],"grammarPatterns":[]}',
    '{"modelAnswer":"An essay.","modelAnswerNotes":[]}',
    '{"practicePlan":[{"priority":1,"focus":"Content","drill":"one example","successSignal":"concrete"}]}',
    '{"overview":"Mid-range.","targetBandGap":["content"],"topPriorities":["support"],"encouragement":"Keep going."}',
  ];
  const report = await evaluateWriting(
    { mode: 'PTE', track: 'academic', targetScore: '65', part: '2', question: 'Do you agree?', answer: 'Technology helps students become independent learners. '.repeat(35) },
    { client: {}, callModel: scripted(responses), model: 'main', slm: 'small' },
  );
  assert.equal(report.mode, 'PTE');
  assert.equal(report.score, 18);
  assert.equal(report.scoreScale.max, 26);
  assert.match(report.scoreNotice, /raw item points/);
});

test('a PTE summary with two sentences fails the form gate and scores zero', async () => {
  const responses = [
    '{"taskType":"SWT","promptRequirements":["one sentence"],"userThesis":"Main","paragraphMap":[],"constraints":[],"wordCount":12}',
    '{"criteria":{"Content":{"score":4,"reason":"Relevant","evidence":["x"],"nextStep":"keep"},"Form":{"score":1,"reason":"Looks fine","evidence":["x"],"nextStep":"keep"},"Grammar":{"score":2,"reason":"Clear","evidence":["x"],"nextStep":"keep"},"Vocabulary":{"score":2,"reason":"Clear","evidence":["x"],"nextStep":"keep"}}}',
    '{"diagnostics":[],"ideaInsights":[],"cohesionMap":[]}',
    '{"correction":"One sentence.","sentenceInsights":[],"vocabularyUpgrades":[],"grammarPatterns":[]}',
    '{"modelAnswer":"One sentence model.","modelAnswerNotes":[]}',
    '{"practicePlan":[{"priority":1,"focus":"Form","drill":"one sentence","successSignal":"one"}]}',
    '{"overview":"Use one sentence.","targetBandGap":["form"],"topPriorities":["one sentence"],"encouragement":"Try again."}',
  ];
  const report = await evaluateWriting(
    { mode: 'PTE', track: 'academic', part: '1', targetScore: '65', question: 'Summarize.', answer: 'Libraries changed. Students still need quiet rooms.' },
    { client: {}, callModel: scripted(responses), model: 'llm', slm: 'slm' },
  );
  assert.equal(report.Form, 0);
  assert.equal(report.score, 0);
  assert.match(report.scoreNotice, /Form is 0/);
});

test('evaluateWriting scores TOEFL Academic Discussion on the 0 to 5 task scale without a band', async () => {
  const responses = [
    '{"taskType":"Academic Discussion","promptRequirements":["add to the discussion"],"userThesis":"Agree","paragraphMap":[],"constraints":["100 words"],"wordCount":120}',
    '{"criteria":{"Score":{"score":4,"reason":"Relevant and developed","evidence":["x"],"nextStep":"vary syntax"}}}',
    '{"diagnostics":[],"ideaInsights":[],"cohesionMap":[]}',
    '{"correction":"Fixed.","sentenceInsights":[],"vocabularyUpgrades":[],"grammarPatterns":[]}',
    '{"modelAnswer":"A reply.","modelAnswerNotes":[]}',
    '{"practicePlan":[{"priority":1,"focus":"Syntax","drill":"combine two ideas","successSignal":"complex sentences"}]}',
    '{"overview":"Solid.","targetBandGap":[],"topPriorities":["syntax"],"encouragement":"Good."}',
  ];
  const report = await evaluateWriting(
    { mode: 'TOEFL', track: 'ibt', part: '3', targetScore: '5', question: 'Professor asks about remote work.', answer: 'I think remote work helps because people save time and focus better at home. '.repeat(10) },
    { client: {}, callModel: scripted(responses), model: 'llm', slm: 'slm' },
  );
  assert.equal(report.score, 4);
  assert.equal(report.scoreScale.max, 5);
  assert.match(report.scoreNotice, /1 to 6/);
  assert.match(report.scoreNotice, /does not report a band/);
});

test('generateQuestion composes a validated PTE summary item', async () => {
  const passage = Array.from({ length: 15 }, (_, i) => `Renewable energy project number ${i} reduced costs for several towns and changed how people use power at home.`).join(' ');
  const generated = await generateQuestion(
    { mode: 'PTE', track: 'academic', part: '1' },
    {
      client: {}, slm: 'small', skipVerify: true,
      callModel: async () => JSON.stringify({ sourceText: passage }),
    },
  );
  assert.equal(generated.mode, 'PTE');
  assert.equal(generated.taskLabel, 'Summarize Written Text');
  assert.ok(generated.id);
  assert.equal(generated.verified.fallback, false);
  assert.equal(generated.agentTraceSummary[0].ok, true);
  assert.match(generated.question, /Renewable energy project number 0/);
});

test('generateQuestion falls back to a validated item after malformed model output', async () => {
  const generated = await generateQuestion(
    { mode: 'IELTS', track: 'academic', part: '2' },
    { client: {}, slm: 'small', callModel: async () => '{ nope' },
  );
  assert.equal(generated.mode, 'IELTS');
  assert.ok(generated.question.length > 40);
  assert.equal(generated.agentTraceSummary[0].ok, false);
  assert.equal(generated.verified.fallback, true);
});

test('planning notes reach the specialist agents', async () => {
  const seen = [];
  const criteria = {
    TR: { score: 6, reason: 'Thin', evidence: ['p'], nextStep: 'develop' },
    CC: { score: 6, reason: 'Order', evidence: ['o'], nextStep: 'keep' },
    LR: { score: 6, reason: 'Words', evidence: ['w'], nextStep: 'keep' },
    GR: { score: 6, reason: 'Grammar', evidence: ['g'], nextStep: 'keep' },
  };
  const responses = IELTS_SCRIPT(criteria);
  let index = 0;
  await evaluateWriting(
    { mode: 'IELTS', track: 'academic', part: '2', question: 'Discuss both views.', answer: 'Technology helps students learn.', notes: 'Point then a local example.' },
    { client: {}, callModel: async ({ user }) => { seen.push(user); return responses[index++]; }, model: 'main', slm: 'small' },
  );
  assert.ok(seen.some((user) => user.includes('Point then a local example.')));
});

test('countSentences treats a lowercase "no." as a sentence end but keeps Dr. and decimals', () => {
  const { countSentences } = require('../services/score');
  assert.equal(countSentences('I said no. Then I left.'), 2);
  assert.equal(countSentences('Dr. Lee measured 4.5 units. It worked.'), 2);
});

test('evidence is verified against the draft: verbatim kept, near miss snapped, invention dropped', () => {
  const { groundEvidence } = require('../services/validators');
  const answer = 'Free tuition helps poor students. However, taxpayers fund it, and not everyone agrees with that.';
  const { evidence, stats } = groundEvidence([
    '"Free tuition helps poor students."',
    'taxpayers pay for it and not everyone agrees',
    'The writer lists three detailed statistics from Germany.',
  ], answer);
  assert.equal(stats.verbatim, 1);
  assert.equal(stats.snapped, 1);
  assert.equal(stats.dropped, 1);
  assert.equal(evidence.length, 2);
  assert.ok(evidence.every((quote) => answer.includes(quote)));
});
