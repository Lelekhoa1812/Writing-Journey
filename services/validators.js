const { coerceArray, coerceString } = require('./jsonUtils');
const { getTaskConfig } = require('./examConfig');
const { CRITERIA, roundToHalf } = require('./score');

function requireObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be a JSON object`);
  }
  return value;
}

function normalizeAnalysis(value) {
  const data = requireObject(value, 'analysis');
  return {
    taskType: coerceString(data.taskType, 'Unknown writing task'),
    promptRequirements: coerceArray(data.promptRequirements).map(String),
    userThesis: coerceString(data.userThesis, 'Not clearly stated'),
    paragraphMap: coerceArray(data.paragraphMap).map((item, index) => ({
      paragraph: Number(item.paragraph) || index + 1,
      purpose: coerceString(item.purpose, 'Purpose unclear'),
      strength: coerceString(item.strength, 'Needs clearer development'),
      concern: coerceString(item.concern, 'No specific concern supplied'),
    })),
    constraints: coerceArray(data.constraints).map(String),
    wordCount: Number(data.wordCount) || 0,
    visualFacts: coerceArray(data.visualFacts).map(String).filter(Boolean).slice(0, 6),
  };
}

function clampTrait(raw, max) {
  const number = Math.round(Number(raw));
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(max, number));
}

const squash = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Every quote shown to a learner must be their own words. A quote that is verbatim stays. A near
// miss snaps to the sentence it came from. A quote with no source in the draft is dropped.
function groundEvidence(items, answer) {
  const stats = { verbatim: 0, snapped: 0, dropped: 0 };
  if (!String(answer || '').trim()) return { evidence: [], stats };
  const haystack = squash(answer);
  const sentences = (String(answer).replace(/\s+/g, ' ').match(/[^.!?]+[.!?]*/g) || []).map((part) => part.trim()).filter((part) => part.length > 3);
  const out = [];
  coerceArray(items).map(String).forEach((raw) => {
    const quote = raw.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');
    if (squash(quote).length < 4) return;
    const fragments = quote.split(/\.{3}|…/).map(squash).filter((part) => part.length >= 4);
    if (fragments.length && fragments.every((part) => haystack.includes(part))) {
      stats.verbatim += 1;
      out.push(quote);
      return;
    }
    const wanted = new Set(squash(quote).split(' ').filter((word) => word.length > 2));
    let best = null;
    let bestShare = 0;
    sentences.forEach((sentence) => {
      const words = new Set(squash(sentence).split(' '));
      const share = wanted.size ? [...wanted].filter((word) => words.has(word)).length / wanted.size : 0;
      if (share > bestShare) { best = sentence; bestShare = share; }
    });
    if (best && bestShare >= 0.6) {
      stats.snapped += 1;
      out.push(best.length > 240 ? `${best.slice(0, 237)}...` : best);
    } else {
      stats.dropped += 1;
    }
  });
  return { evidence: [...new Set(out)].slice(0, 4), stats };
}

function normalizeExaminer(value, mode = 'IELTS', facts = {}) {
  const data = requireObject(value, 'examiner');
  const task = getTaskConfig(mode, facts.part || '2', facts.track);
  const traits = facts.traits || task.traits;
  const criteria = {};
  traits.forEach((trait) => {
    const item = data.criteria?.[trait.key] || data[trait.key] || {};
    const raw = item.score ?? data[trait.key] ?? (traits.length === 1 ? data.score : undefined);
    // IELTS criteria are judged against whole-band descriptors. Every other scale is an integer.
    // An IELTS answer that reached the marker is an attempt, so an explicit 0 is floored at Band 1. Band 0 means no attempt.
    const floored = mode === 'IELTS' && Number(raw) === 0 ? 1 : clampTrait(raw, trait.max);
    criteria[trait.key] = {
      score: floored,
      max: trait.max,
      label: trait.label,
      reason: coerceString(item.reason ?? data[`${trait.key}_reason`], 'No reason supplied.'),
      ...(() => { const grounded = groundEvidence(item.evidence, facts.answer); return { evidence: grounded.evidence, evidenceStats: grounded.stats }; })(),
      nextStep: coerceString(item.nextStep, 'Focus on making this criterion more precise.'),
    };
  });

  if (task.scoring === 'band') {
    if (facts.veryShort) {
      traits.forEach((trait) => {
        criteria[trait.key].score = Math.min(criteria[trait.key].score, 1);
        criteria[trait.key].reason = `A response of 20 words or fewer is rated Band 1. ${criteria[trait.key].reason}`;
      });
    }
    if (criteria.TR && facts.wordCount && !facts.belowMinimum) {
      const reason = criteria.TR.reason || '';
      const falseLength = /under the required|below the .{0,40}minimum|short of the|fewer than \d+ words|under the \d+-word/i;
      if (falseLength.test(reason)) {
        // Drop every sentence that claims a length shortfall. Code measured the words; the model did not.
        const kept = (reason.match(/[^.!?]+[.!?]*\s*/g) || []).filter((part) => !falseLength.test(part)).join('').trim();
        criteria.TR.reason = `The draft has ${facts.wordCount} words, so length meets the minimum and is not a penalty.${kept ? ` ${kept}` : ''}`;
      }
    }
  }

  if (task.scoring === 'gated-sum') {
    if (facts.hardZero && criteria.Form) {
      criteria.Form.score = 0;
      criteria.Form.reason = facts.formReason || criteria.Form.reason;
    } else if (facts.formCap != null && criteria.Form) {
      criteria.Form.score = Math.min(criteria.Form.score, facts.formCap);
      if (facts.formReason) criteria.Form.reason = facts.formReason;
    }
    if (criteria.Content?.score === 0 || criteria.Form?.score === 0) {
      const gate = criteria.Content?.score === 0 ? 'Content is 0' : 'Form is 0';
      traits.forEach((trait) => {
        if (trait.key === 'Content' && gate === 'Form is 0') {
          criteria.Content.reason = `Form is 0, so the whole item scores 0 whatever the content. ${criteria.Content.reason}`;
        }
        if (trait.key === 'Content' || trait.key === 'Form') return;
        criteria[trait.key].score = 0;
        const prior = criteria[trait.key].reason;
        const note = `${gate}, so this trait adds no points.`;
        criteria[trait.key].reason = prior && prior !== 'No reason supplied.' ? `${note} ${prior}` : note;
      });
    }
  }
  return { criteria };
}

function normalizeDiagnosis(value) {
  const data = requireObject(value, 'diagnosis');
  return {
    diagnostics: coerceArray(data.diagnostics).map((item) => ({
      issue: coerceString(item.issue, 'Issue'),
      rootCause: coerceString(item.rootCause, 'Root cause not specified'),
      whyItMatters: coerceString(item.whyItMatters, 'This affects score clarity.'),
      fixStrategy: coerceString(item.fixStrategy, 'Revise with a clearer choice.'),
      criterion: coerceString(item.criterion, 'General'),
    })),
    ideaInsights: coerceArray(data.ideaInsights).map((item) => ({
      originalIdea: coerceString(item.originalIdea, 'Idea not quoted'),
      problem: coerceString(item.problem, 'Problem not specified'),
      deeperAlternative: coerceString(item.deeperAlternative, 'Develop this idea with a clearer cause or consequence.'),
    })),
    cohesionMap: coerceArray(data.cohesionMap).map((item, index) => ({
      step: Number(item.step) || index + 1,
      role: coerceString(item.role, 'Paragraph role unclear'),
      linkQuality: coerceString(item.linkQuality, 'Link quality unclear'),
      improvement: coerceString(item.improvement, 'Clarify the relationship between ideas.'),
    })),
  };
}

function normalizeCorrection(value) {
  const data = requireObject(value, 'correction');
  return {
    correction: coerceString(data.correction, ''),
    correctionNotes: coerceArray(data.correctionNotes).map(String),
    sentenceInsights: coerceArray(data.sentenceInsights).map((item, index) => ({
      sentenceNumber: Number(item.sentenceNumber) || index + 1,
      original: coerceString(item.original, ''),
      revised: coerceString(item.revised, ''),
      issueType: coerceString(item.issueType, 'General'),
      whyWrong: coerceString(item.whyWrong, 'The issue reduces clarity or accuracy.'),
      principle: coerceString(item.principle, 'Make the sentence clearer and more controlled.'),
    })),
    vocabularyUpgrades: coerceArray(data.vocabularyUpgrades).map((item) => ({
      original: coerceString(item.original, ''),
      upgrade: coerceString(item.upgrade, ''),
      reason: coerceString(item.reason, 'More precise for academic writing.'),
    })),
    grammarPatterns: coerceArray(data.grammarPatterns).map((item) => ({
      pattern: coerceString(item.pattern, 'Grammar pattern'),
      problem: coerceString(item.problem, 'Problem not specified'),
      exampleFix: coerceString(item.exampleFix, 'No example supplied'),
    })),
  };
}

function normalizeModelAnswer(value) {
  const data = requireObject(value, 'model answer');
  return {
    modelAnswer: coerceString(data.modelAnswer, ''),
    modelAnswerNotes: coerceArray(data.modelAnswerNotes).map(String),
  };
}

function normalizeLearningPlan(value) {
  const data = requireObject(value, 'learning plan');
  return {
    practicePlan: coerceArray(data.practicePlan).map((item, index) => ({
      priority: Number(item.priority) || index + 1,
      focus: coerceString(item.focus, 'Writing focus'),
      drill: coerceString(item.drill, 'Practice this skill in the next answer.'),
      successSignal: coerceString(item.successSignal, 'You can explain the improvement clearly.'),
    })),
  };
}

function normalizeSynthesis(value) {
  const data = requireObject(value, 'synthesis');
  return {
    overview: coerceString(data.overview, 'Your answer has been reviewed.'),
    targetBandGap: coerceArray(data.targetBandGap).map(String),
    topPriorities: coerceArray(data.topPriorities).map(String),
    encouragement: coerceString(data.encouragement, 'Keep practicing with focused revisions.'),
  };
}

function normalizeGeneratedQuestion(value) {
  const data = requireObject(value, 'generated question');
  return {
    question: coerceString(data.question, ''),
    instructions: coerceString(data.instructions, ''),
    sourceText: coerceString(data.sourceText, ''),
    recommendedWords: coerceString(data.recommendedWords, ''),
    timeMinutes: Number(data.timeMinutes) || 0,
  };
}

module.exports = {
  CRITERIA,
  groundEvidence,
  normalizeAnalysis,
  normalizeCorrection,
  normalizeDiagnosis,
  normalizeExaminer,
  normalizeGeneratedQuestion,
  normalizeLearningPlan,
  normalizeModelAnswer,
  normalizeSynthesis,
};
