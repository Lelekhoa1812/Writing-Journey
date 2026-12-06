const { IELTS_CRITERIA, getExamConfig, getTaskConfig, normalizeMode, scaleFor } = require('./examConfig');

const CRITERIA = IELTS_CRITERIA;

function safeBand(value, fallback = 0) {
  const number = typeof value === 'string' ? Number.parseFloat(value) : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(9, number));
}

function roundToHalf(value) {
  return Math.round(safeBand(value) * 2) / 2;
}

// IELTS task band: the mean of four criteria, rounded to the nearest half band.
// .25 rounds up to .5 and .75 rounds up to the next whole band.
function calculateOverallScore(criteria = {}) {
  const scores = CRITERIA.map((key) => safeBand(criteria[key]));
  return roundToHalf(scores.reduce((sum, score) => sum + score, 0) / CRITERIA.length);
}

// IELTS Writing band from both tasks. Task 2 counts twice as much as Task 1. The exact
// combination step is not published, so callers label the result an approximation.
function combineIeltsWriting(task1, task2) {
  if (!Number.isFinite(Number(task1)) || !Number.isFinite(Number(task2))) return null;
  return roundToHalf((Number(task1) + 2 * Number(task2)) / 3);
}

function safeScore(value, scale, fallback = 0) {
  const number = typeof value === 'string' ? Number.parseFloat(value) : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(scale.min, Math.min(scale.max, number));
}

function roundForScale(value, scale) {
  const safe = safeScore(value, scale);
  return scale.precision === 0 ? Math.round(safe) : roundToHalf(safe);
}

function calculateModeScore(criteria = {}, mode = 'IELTS') {
  const config = getExamConfig(mode);
  const scores = IELTS_CRITERIA.map((key) => safeScore(criteria[key], config.scoreScale));
  const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  return roundForScale(average, config.scoreScale);
}

function getWordCount(text = '') {
  return String(text).trim().split(/\s+/).filter(Boolean).length;
}

// Case-sensitive on purpose: a lowercase "no." or "co." ends a sentence.
const ABBREVIATIONS = /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|Fig|Inc|Ltd|vs|etc|approx)\.|\b(?:e\.g|i\.e)\./g;

// A sentence ends at . ! or ? followed by a space and then a capital letter, a digit, a quote or the end.
// Decimals (4.5), initialisms (U.S.) and common abbreviations (Dr.) do not end one.
function countSentences(text = '') {
  const flat = String(text)
    .replace(ABBREVIATIONS, (match) => match.replace('.', '\u0000'))
    .replace(/\b(?:[A-Za-z]\.){2,}/g, (match) => match.replace(/\./g, '\u0000'))
    .replace(/(\d)\.(\d)/g, '$1\u0000$2')
    .replace(/\s+/g, ' ')
    .trim();
  if (!flat) return 0;
  const parts = flat.split(/[.!?]+["')\]]*(?:\s+|$)/).map((part) => part.trim()).filter(Boolean);
  return Math.max(parts.length, 1);
}

function inRange(value, range) {
  return Array.isArray(range) && value >= range[0] && value <= range[1];
}

// Measure what code can know for certain about a draft. Models never recount.
function measureDraft(mode, part, answer, track) {
  const normalized = normalizeMode(mode);
  const task = getTaskConfig(normalized, part, track);
  const text = String(answer || '');
  const wordCount = getWordCount(text);
  const sentenceCount = countSentences(text);
  const letters = text.replace(/[^A-Za-z]/g, '');
  const allCaps = letters.length > 0 && letters === letters.toUpperCase();
  const hasPunctuation = /[.!?]/.test(text);
  const belowMinimum = wordCount < (task.minWords || 0);
  const aboveMaximum = Boolean(task.maxWords) && wordCount > task.maxWords;
  const formMax = task.traits.find((trait) => trait.key === 'Form')?.max ?? null;

  let formCap = null;
  let formReason = '';
  let hardZero = false;
  let veryShort = false;

  if (task.scoring === 'gated-sum' && task.form && formMax != null) {
    const { full, partial = [], requireOneSentence } = task.form;
    const outside = wordCount < task.form.zeroBelow || wordCount > task.form.zeroAbove;
    const badShape = allCaps || (requireOneSentence && sentenceCount !== 1) || (!requireOneSentence && !hasPunctuation && wordCount > 0);
    if (outside || badShape) {
      formCap = 0;
      hardZero = true;
      formReason = `Form is 0. The draft has ${wordCount} words and ${sentenceCount} sentence(s). ${describeForm(task)}`;
    } else if (!inRange(wordCount, full)) {
      const partialHit = partial.some((range) => inRange(wordCount, range));
      if (partialHit && formMax >= 2) {
        formCap = 1;
        formReason = `Form is capped at 1. The draft has ${wordCount} words. ${describeForm(task)}`;
      } else {
        formCap = 0;
        hardZero = true;
        formReason = `Form is 0. The draft has ${wordCount} words. ${describeForm(task)}`;
      }
    }
  }

  if (normalized === 'IELTS' && wordCount > 0 && wordCount <= 20) veryShort = true;

  return {
    wordCount,
    sentenceCount,
    belowMinimum,
    aboveMaximum,
    allCaps,
    hasPunctuation,
    hardZero,
    formCap,
    formFailed: formCap === 0,
    formReason,
    veryShort,
    softMinimum: Boolean(task.softMinimum),
  };
}

function describeForm(task) {
  const { full, partial = [] } = task.form || {};
  if (!full) return '';
  const partialText = partial.length ? ` Partial Form credit applies at ${partial.map((range) => `${range[0]} to ${range[1]}`).join(' or ')} words.` : '';
  return `Full Form credit needs ${full[0]} to ${full[1]} words.${partialText} Capitals only, or no punctuation, also scores 0.`;
}

// PTE: Content 0 or Form 0 removes the other traits. Otherwise the trait points add up.
function calculateItemScore(flatCriteria = {}, traits = []) {
  if (Number(flatCriteria.Content) === 0 || Number(flatCriteria.Form) === 0) return 0;
  return traits.reduce((sum, trait) => sum + (Number(flatCriteria[trait.key]) || 0), 0);
}

// One entry point for every scoring type.
function calculateTaskScore(mode, part, track, flat = {}, extra = {}) {
  const task = getTaskConfig(mode, part, track);
  const scale = scaleFor(mode, part, track);
  if (task.scoring === 'band') return { score: calculateModeScore(flat, mode), scale };
  if (task.scoring === 'gated-sum') return { score: calculateItemScore(flat, task.traits), scale };
  if (task.scoring === 'items') return { score: Math.max(0, Math.min(scale.max, Number(extra.correct) || 0)), scale };
  const raw = Math.round(Number(flat.Score));
  return { score: Number.isFinite(raw) ? Math.max(0, Math.min(scale.max, raw)) : 0, scale };
}

module.exports = {
  CRITERIA,
  calculateItemScore,
  calculateModeScore,
  calculateOverallScore,
  calculateTaskScore,
  combineIeltsWriting,
  countSentences,
  getWordCount,
  measureDraft,
  roundToHalf,
  roundForScale,
  safeBand,
  safeScore,
};
