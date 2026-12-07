const test = require('node:test');
const assert = require('node:assert/strict');

const { MODES, getTaskConfig, getTraits, getTrack, normalizeMode, publicCatalog, scaleFor } = require('../services/examConfig');
const { calculateTaskScore, combineIeltsWriting, measureDraft, countSentences } = require('../services/score');
const { rubricCard } = require('../services/rubric');
const { normalizeExaminer } = require('../services/validators');

test('the registry exposes four exams with their tracks', () => {
  assert.deepEqual(MODES, ['IELTS', 'PTE', 'TOEFL', 'TOEIC']);
  const catalog = publicCatalog();
  assert.deepEqual(Object.keys(catalog.IELTS.tracks).sort(), ['academic', 'general']);
  assert.deepEqual(Object.keys(catalog.PTE.tracks).sort(), ['academic', 'core']);
  assert.deepEqual(Object.keys(catalog.TOEFL.tracks[Object.keys(catalog.TOEFL.tracks)[0]].tasks), ['1', '2', '3']);
  assert.equal(normalizeMode('toefl'), 'TOEFL');
  assert.equal(normalizeMode('nonsense'), 'IELTS');
});

test('the public catalog carries no rubric text and no answer keys', () => {
  const text = JSON.stringify(publicCatalog());
  assert.doesNotMatch(text, /Band 7|descriptor|apikey|nvapi/i);
});

test('IELTS: four whole-band criteria, Task 2 counts twice', () => {
  const traits = getTraits('IELTS', '2', 'academic');
  assert.deepEqual(traits.map((trait) => trait.key), ['TR', 'CC', 'LR', 'GR']);
  assert.equal(getTrack('IELTS', 'academic').tasks['1'].minWords, 150);
  assert.equal(getTaskConfig('IELTS', '2', 'general').minWords, 250);
  assert.equal(combineIeltsWriting(6, 7), 6.5);
  assert.equal(combineIeltsWriting(5, 7), 6.5);
  assert.equal(combineIeltsWriting(6.5, 6.5), 6.5);
});

test('IELTS: twenty words or fewer is flagged as Band 1 territory', () => {
  assert.equal(measureDraft('IELTS', '2', 'Too short to score at all.', 'academic').veryShort, true);
  assert.equal(measureDraft('IELTS', '2', 'word '.repeat(260), 'academic').veryShort, false);
  assert.equal(measureDraft('IELTS', '2', 'word '.repeat(240), 'academic').belowMinimum, true);
});

test('PTE Academic summary form gate: one sentence of 5 to 75 words', () => {
  const ok = measureDraft('PTE', '1', `${'word '.repeat(30).trim()}.`, 'academic');
  assert.equal(ok.formCap, null);
  const two = measureDraft('PTE', '1', 'First sentence is here today. Second sentence follows it now.', 'academic');
  assert.equal(two.hardZero, true);
  const long = measureDraft('PTE', '1', `${'word '.repeat(90).trim()}.`, 'academic');
  assert.equal(long.hardZero, true);
  const caps = measureDraft('PTE', '1', 'THIS IS ALL CAPITAL LETTERS TODAY.', 'academic');
  assert.equal(caps.hardZero, true);
});

test('PTE Academic essay form: 200 to 300 words full, partial at 120 to 199 and 301 to 380', () => {
  const at = (count) => measureDraft('PTE', '2', `${'word '.repeat(count).trim()}.`, 'academic');
  assert.equal(at(250).formCap, null);
  assert.equal(at(150).formCap, 1);
  assert.equal(at(330).formCap, 1);
  assert.equal(at(100).hardZero, true);
  assert.equal(at(400).hardZero, true);
});

test('PTE item score is the trait sum and a Content or Form zero gates it', () => {
  const full = { Content: 6, Form: 2, Development: 6, Grammar: 2, LinguisticRange: 6, Vocabulary: 2, Spelling: 2 };
  assert.equal(calculateTaskScore('PTE', '2', 'academic', full).score, 26);
  assert.equal(calculateTaskScore('PTE', '2', 'academic', { ...full, Form: 0 }).score, 0);
  assert.equal(calculateTaskScore('PTE', '2', 'academic', { ...full, Content: 0 }).score, 0);
  assert.equal(scaleFor('PTE', '1', 'academic').max, 9);
  assert.equal(scaleFor('PTE', '2', 'academic').max, 26);
});

test('TOEFL and TOEIC use single holistic ratings on the published scales', () => {
  assert.equal(scaleFor('TOEFL', '2', 'ibt').max, 5);
  assert.equal(scaleFor('TOEFL', '3', 'ibt').max, 5);
  assert.equal(scaleFor('TOEIC', '1', 'writing').max, 3);
  assert.equal(scaleFor('TOEIC', '2', 'writing').max, 4);
  assert.equal(scaleFor('TOEIC', '3', 'writing').max, 5);
  assert.equal(calculateTaskScore('TOEFL', '3', 'ibt', { Score: 4.4 }).score, 4);
  assert.equal(calculateTaskScore('TOEFL', '3', 'ibt', { Score: 9 }).score, 5);
});

test('TOEFL Build a Sentence is scored by counting correct items', () => {
  assert.equal(calculateTaskScore('TOEFL', '1', 'ibt', {}, { correct: 4 }).score, 4);
  assert.equal(calculateTaskScore('TOEFL', '1', 'ibt', {}, { correct: 99 }).score <= 10, true);
});

test('TOEFL Academic Discussion treats 100 words as the published minimum', () => {
  assert.equal(measureDraft('TOEFL', '3', 'word '.repeat(90), 'ibt').belowMinimum, true);
  assert.equal(measureDraft('TOEFL', '3', 'word '.repeat(110), 'ibt').belowMinimum, false);
});

test('TOEIC essay word target is guidance, not a gate', () => {
  const measured = measureDraft('TOEIC', '3', 'word '.repeat(150), 'writing');
  assert.equal(measured.softMinimum, true);
  assert.equal(measured.hardZero, false);
});

test('normalizeExaminer clamps every trait to its published maximum', () => {
  const result = normalizeExaminer({ criteria: { Score: { score: 9, reason: 'Great' } } }, 'TOEFL', { part: '3', track: 'ibt' });
  assert.equal(result.criteria.Score.score, 5);
  const ielts = normalizeExaminer({ criteria: { TR: { score: 12 }, CC: { score: -3 }, LR: { score: 6 }, GR: { score: 6 } } }, 'IELTS', { part: '2', track: 'academic', wordCount: 260 });
  assert.equal(ielts.criteria.TR.score, 9);
  assert.equal(ielts.criteria.CC.score, 0);
});

test('an IELTS criterion scored 0 is floored at Band 1 because the answer was an attempt, but other scales keep 0', () => {
  const ielts = normalizeExaminer({ criteria: { TR: { score: 0 }, CC: { score: 0 }, LR: { score: 0 }, GR: { score: 0 } } }, 'IELTS', { part: '1', track: 'academic', wordCount: 184 });
  for (const key of ['TR', 'CC', 'LR', 'GR']) assert.equal(ielts.criteria[key].score, 1, key);
  const toefl = normalizeExaminer({ criteria: { Score: { score: 0 } } }, 'TOEFL', { part: '3', track: 'ibt' });
  assert.equal(toefl.criteria.Score.score, 0);
});

test('rubric cards exist for every task of every exam and name the scale', () => {
  for (const mode of MODES) {
    const catalog = publicCatalog()[mode];
    for (const [trackId, track] of Object.entries(catalog.tracks)) {
      for (const taskId of Object.keys(track.tasks)) {
        const card = rubricCard({ mode, part: taskId, track: trackId });
        assert.ok(card.length > 300, `${mode} ${trackId} ${taskId} rubric is empty`);
      }
    }
  }
  assert.match(rubricCard({ mode: 'IELTS', part: '2', track: 'academic' }), /whole band/i);
});

test('sentence counting ignores decimals and common abbreviations', () => {
  assert.equal(countSentences('The rate rose to 4.5 percent. Dr. Lee agreed with the U.S. report.'), 2);
  assert.equal(countSentences('One sentence only'), 1);
  assert.equal(countSentences(''), 0);
});
