const prompts = require('./prompts');
const {
  normalizeAnalysis,
  normalizeCorrection,
  normalizeDiagnosis,
  normalizeExaminer,
  normalizeLearningPlan,
  normalizeModelAnswer,
  normalizeSynthesis,
} = require('./validators');
const { getExamConfig, getTaskConfig, getTrack, getTraits, normalizeMode, scaleFor } = require('./examConfig');
const { calculateTaskScore, getWordCount, measureDraft, safeBand } = require('./score');
const { runJsonAgent } = require('./azureClient');
const { getNimPool } = require('./nimClient');
const store = require('./store');
const questions = require('./questions');
const images = require('./images');
const topics = require('./topics');
const { runChatTurn } = require('./agent');

function getConfig(overrides = {}) {
  return {
    model: overrides.model || process.env.NIM_LLM_ROLE || 'llm',
    slm: overrides.slm || process.env.NIM_SLM_ROLE || 'slm',
    timeoutMs: Number(overrides.timeoutMs || process.env.NIM_TIMEOUT_MS || 90000),
  };
}

function baseInput(payload) {
  const mode = normalizeMode(payload.mode);
  const config = getExamConfig(mode);
  const track = getTrack(mode, payload.track);
  const task = getTaskConfig(mode, payload.part, track.id);
  return {
    mode,
    track: track.id,
    targetScore: payload.targetScore || payload.band || config.defaultTarget,
    band: payload.band || (mode === 'IELTS' ? config.defaultTarget : ''),
    part: task.id,
    question: payload.question || '',
    questionId: payload.questionId || '',
    answer: payload.answer || '',
    image: payload.image || '',
    planningNotes: payload.notes || payload.planningNotes || '',
    learnerId: payload.learnerId || '',
  };
}

function fallbackAnalysis(input) {
  const task = getTaskConfig(input.mode, input.part, input.track);
  return {
    taskType: task.promptLabel,
    promptRequirements: input.question ? [input.question.slice(0, 300)] : [`Answer the supplied ${task.promptLabel} prompt.`],
    userThesis: 'The thesis needs to be identified more clearly.',
    paragraphMap: input.answer.split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => ({
      paragraph: index + 1,
      purpose: index === 0 ? 'Opening or overview' : 'Development paragraph',
      strength: paragraph.slice(0, 100),
      concern: 'Needs specialist analysis after retry failure.',
    })),
    constraints: [`Recommended words: ${task.recommendedWords}`],
    wordCount: getWordCount(input.answer),
  };
}

function fallbackExaminer(input = {}) {
  const traits = getTraits(input.mode, input.part, input.track);
  return {
    criteria: Object.fromEntries(traits.map((trait) => [trait.key, {
      score: 0,
      max: trait.max,
      label: trait.label,
      reason: 'Scoring agent could not return validated JSON after retries.',
      evidence: [],
      nextStep: 'Try evaluation again, or review the diagnostic sections that did complete.',
    }])),
  };
}

function fallbackDiagnosis() {
  return {
    diagnostics: [{
      criterion: 'General',
      issue: 'Diagnosis unavailable',
      rootCause: 'The specialist response failed validation after retries.',
      whyItMatters: 'The app avoids showing unreliable model output as if it were verified feedback.',
      fixStrategy: 'Retry the evaluation to recover this section.',
    }],
    ideaInsights: [],
    cohesionMap: [],
  };
}

function fallbackCorrection() {
  return {
    correction: 'The correction specialist could not return validated feedback after retries.',
    sentenceInsights: [],
    vocabularyUpgrades: [],
    grammarPatterns: [],
  };
}

function fallbackModelAnswer() {
  return {
    modelAnswer: 'The model-answer specialist could not return validated JSON after retries.',
    modelAnswerNotes: [],
  };
}

function fallbackLearningPlan() {
  return {
    practicePlan: [{
      priority: 1,
      focus: 'Retry evaluation',
      drill: 'Run the evaluation again so the coaching plan can be generated from validated specialist output.',
      successSignal: 'The report includes specific drills tied to your own writing.',
    }],
  };
}

function fallbackSynthesis() {
  return {
    overview: 'Your answer was evaluated with partial specialist output because one or more agents failed validation after retries.',
    targetBandGap: ['Review the available criterion scores and correction notes.'],
    topPriorities: ['Retry the evaluation if any section is marked unavailable.'],
    encouragement: 'Focused revision still beats generic rewriting.',
  };
}

// Plain statements of what the number is, and what it is not.
function scoreNotice(input, task, criteria, measured) {
  if (input.mode === 'IELTS') {
    const weight = task.weight === 2
      ? 'Task 2 counts twice as much as Task 1 in the IELTS Writing band.'
      : 'Task 1 counts once and Task 2 counts twice in the IELTS Writing band.';
    return `Practice band. This is not an official IELTS result. Each criterion is judged as a whole band, and the task band is their mean rounded to a half band. ${weight}`;
  }
  if (input.mode === 'PTE') {
    const gate = Number(criteria.Content) === 0
      ? 'Content is 0, so this item scores 0.'
      : Number(criteria.Form) === 0
        ? 'Form is 0, so this item scores 0.'
        : '';
    return [gate, 'These are raw item points. Pearson does not turn one writing item into the 10 to 90 Writing score.'].filter(Boolean).join(' ');
  }
  if (input.mode === 'TOEFL') {
    return 'Practice estimate on the ETS 0 to 5 task scale. ETS combines task scores into the 1 to 6 Writing band with an unpublished conversion, so this tool does not report a band.';
  }
  const unscaled = 'ETS converts the sum of all ratings to a 0 to 200 score with an unpublished table, so this tool reports the task rating only.';
  return `Practice estimate on the ETS ${task.itemMax}-point scale for this question type. ${unscaled}${measured?.belowMinimum && task.softMinimum ? ' ETS treats 300 words as typical guidance, not a scoring rule.' : ''}`;
}

function flattenCriteria(examiner, mode, part, track) {
  const traits = getTraits(mode, part, track);
  const output = {};
  traits.forEach((trait) => {
    const score = examiner.criteria[trait.key]?.score;
    output[trait.key] = normalizeMode(mode) === 'IELTS' ? safeBand(score) : Number(score) || 0;
    output[`${trait.key}_reason`] = examiner.criteria[trait.key]?.reason || '';
  });
  return output;
}

function buildLegacyCorrection(correction) {
  if (correction.correction) return correction.correction;
  return correction.sentenceInsights
    .map((item) => `${item.original}\n${item.revised}`)
    .filter(Boolean)
    .join('\n\n');
}

function makeAgentRunner(client, config, callModel) {
  return (agentPrompt, model, validate, fallback, images = [], limits = {}) => runJsonAgent({
    client,
    model,
    name: agentPrompt.name,
    system: agentPrompt.system,
    user: agentPrompt.user,
    validate,
    fallback,
    images,
    timeoutMs: config.timeoutMs,
    maxTokens: limits.maxTokens,
    temperature: limits.temperature,
    maxRetries: limits.maxRetries || 2,
    callModel,
  });
}

function learnerDigest(attempts, memories) {
  const lines = [];
  (memories || []).slice(0, 8).forEach((item) => lines.push(`- ${item.kind}: ${item.body}`));
  (attempts || []).slice(0, 4).forEach((item) => {
    const priorities = Array.isArray(item.priorities) && item.priorities.length ? ` Focus then: ${item.priorities[0]}` : '';
    lines.push(`- Earlier ${item.exam} task ${item.task}: ${item.score}/${item.scoreMax}.${priorities}`);
  });
  return lines.join('\n').slice(0, 1200);
}

async function loadLearnerNotes(learnerId) {
  if (!learnerId) return '';
  const [attempts, memories] = await Promise.all([store.recentAttempts(learnerId, 4), store.recallMemories(learnerId, 8)]);
  return learnerDigest(attempts, memories);
}

async function trustedFacts(input) {
  if (!input.questionId) return [];
  const saved = await store.loadQuestion(input.questionId);
  return saved?.stimulus?.visual?.facts || [];
}

// ── Build a Sentence: scored by code, explained by a model ──────────────────

function normTile(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

async function evaluateBuild(payload, options, config, client) {
  const input = baseInput(payload);
  const saved = await store.loadQuestion(input.questionId);
  const items = saved?.stimulus?.items;
  if (!items?.length) {
    const error = new Error('This practice set has expired. Generate a new set.');
    error.status = 410;
    throw error;
  }
  const submitted = Array.isArray(payload.answers) ? payload.answers : [];
  // The key is shown in the report, so a submission must contain real tiles first.
  if (!submitted.some((row) => Array.isArray(row) && row.some((tile) => String(tile || '').trim()))) {
    const error = new Error('Place at least one tile before marking.');
    error.status = 400;
    throw error;
  }
  const results = items.map((item, index) => {
    const attempt = Array.isArray(submitted[index]) ? submitted[index] : [];
    const correct = attempt.length === item.answer.length && attempt.every((tile, position) => normTile(tile) === normTile(item.answer[position]));
    return {
      item: index + 1,
      context: item.context,
      correct,
      attempt: attempt.join(' '),
      attemptSentence: `${item.prefix} ${attempt.join(' ')} ${item.suffix}`.replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim(),
      keySentence: item.sentence,
    };
  });
  const correctCount = results.filter((item) => item.correct).length;
  const runAgent = makeAgentRunner(client, config, options.callModel);
  const explain = await runAgent(
    prompts.buildExplainer({ items: results.map((item) => ({ item: item.item, context: item.context, key: item.keySentence, learner: item.attemptSentence, correct: item.correct })) }),
    config.slm,
    (value) => ({
      notes: Array.isArray(value?.notes) ? value.notes.map((note) => ({ item: Number(note.item) || 0, why: String(note.why || '') })) : [],
      overview: String(value?.overview || ''),
      topPriorities: Array.isArray(value?.topPriorities) ? value.topPriorities.map(String).slice(0, 3) : [],
    }),
    () => ({ notes: [], overview: '', topPriorities: [] }),
    [],
    { maxTokens: 1500, temperature: 0.2 },
  );
  const notes = new Map(explain.data.notes.map((note) => [note.item, note.why]));
  const task = getTaskConfig(input.mode, input.part, input.track);
  const scale = scaleFor(input.mode, input.part, input.track);
  const { score } = calculateTaskScore(input.mode, input.part, input.track, {}, { correct: correctCount });
  const weak = results.filter((item) => !item.correct).map((item) => `Item ${item.item}`);
  const report = {
    mode: input.mode,
    track: input.track,
    part: input.part,
    taskLabel: task.label,
    scoreNotice: `Scored by code against the keyed sentence, one point per item, as ETS machine-scores Build a Sentence. Practice set of ${items.length}. The real section has 10 items.`,
    targetScore: input.targetScore,
    traits: task.traits.map((trait) => ({ ...trait, max: items.length })),
    scoreScale: { ...scale, max: items.length },
    score,
    Items: score,
    Items_reason: `${correctCount} of ${items.length} sentences built correctly.`,
    criteria: { Items: { score, max: items.length, label: 'Sentences built correctly', reason: `${correctCount} of ${items.length} sentences built correctly.`, evidence: [], nextStep: weak.length ? `Review ${weak.join(', ')}.` : 'Keep the pace and attempt a longer set.' } },
    buildResults: results.map((item) => ({ ...item, why: notes.get(item.item) || '' })),
    overview: explain.data.overview || (correctCount === items.length ? 'Every sentence is built correctly.' : `${correctCount} of ${items.length} correct. Read the note under each missed item.`),
    topPriorities: explain.data.topPriorities.length ? explain.data.topPriorities : weak.length ? ['Check subject-verb agreement and word order in the missed items.'] : ['Try a harder set.'],
    targetBandGap: [],
    encouragement: '',
    diagnostics: [],
    sentenceInsights: [],
    ideaInsights: [],
    cohesionMap: [],
    vocabularyUpgrades: [],
    grammarPatterns: [],
    practicePlan: [],
    modelAnswer: '',
    correction: '',
    wordCount: 0,
    agentTraceSummary: [explain.trace],
  };
  if (input.learnerId) {
    await store.recordAttempt(input.learnerId, { exam: input.mode, task: `${input.track}:${input.part}`, score, scoreMax: items.length, traits: { Items: score }, wordCount: 0, priorities: report.topPriorities });
  }
  return report;
}

// ── Evaluation ──────────────────────────────────────────────────────────────

async function evaluateWriting(payload, options = {}) {
  const config = getConfig(options);
  const client = options.client || getNimPool();
  const callModel = options.callModel;
  const probe = baseInput(payload);
  const taskProbe = getTaskConfig(probe.mode, probe.part, probe.track);
  if (taskProbe.scoring === 'items') return evaluateBuild(payload, options, config, client);

  const input = baseInput(payload);
  const runAgent = makeAgentRunner(client, config, callModel);
  const traces = [];
  const task = getTaskConfig(input.mode, input.part, input.track);
  const [learnerNotes, storedFacts] = await Promise.all([loadLearnerNotes(input.learnerId), trustedFacts(input)]);

  // Motivation vs Logic: specialist agents make feedback deeper by separating examiner judgement,
  // diagnosis, correction, modelling, and practice planning; the orchestrator keeps their JSON
  // contracts explicit so the UI can teach from structured evidence instead of free-form blobs.
  const images = input.image ? [input.image] : [];
  const fastLimits = { maxTokens: 2048, temperature: 0.2 };
  const scoreLimits = { maxTokens: 4096, temperature: 0 };
  const proseLimits = { maxTokens: 8192, temperature: 0.2 };
  const measured = measureDraft(input.mode, input.part, input.answer, input.track);
  const preContext = { ...input, ...measured, learnerNotes, visualFacts: storedFacts };
  const analysisResult = await runAgent(
    prompts.inputAnalyzer(preContext),
    config.slm,
    normalizeAnalysis,
    () => fallbackAnalysis(input),
    images,
    fastLimits,
  );
  traces.push(analysisResult.trace);
  const visualFacts = storedFacts.length ? storedFacts : analysisResult.data.visualFacts || [];
  const analysis = { ...analysisResult.data, wordCount: measured.wordCount, visualFacts };
  const withAnalysis = { ...preContext, analysis, visualFacts };

  const traitFacts = { ...measured, part: input.part, track: input.track, answer: input.answer };
  // The score is sent as soon as the examiner is done, so a streaming caller can show it before the coaching
  // agents finish. The preview is built from the same functions as the final report, and a failure here never
  // stops the marking.
  const emitScore = (examinerRun) => {
    if (typeof options.onScore !== 'function') return;
    try {
      const flat = flattenCriteria(examinerRun.data, input.mode, input.part, input.track);
      const { score, scale } = calculateTaskScore(input.mode, input.part, input.track, flat);
      options.onScore({
        partial: true,
        mode: input.mode,
        track: input.track,
        part: input.part,
        scoreNotice: scoreNotice(input, task, flat, measured),
        targetScore: input.targetScore,
        traits: getTraits(input.mode, input.part, input.track),
        scoreScale: scale,
        taskLabel: task.label,
        score,
        ...flat,
        criteria: examinerRun.data.criteria,
        wordCount: measured.wordCount,
      });
    } catch (error) {
      // The preview is optional; the final report still arrives.
    }
  };
  const examinerRun = runAgent(prompts.examiner(withAnalysis), config.model, (value) => normalizeExaminer(value, input.mode, traitFacts), () => fallbackExaminer(input), [], scoreLimits)
    .then((result) => { emitScore(result); return result; });
  const [examinerResult, diagnosisResult, correctionResult, modelAnswerResult] = await Promise.all([
    examinerRun,
    runAgent(prompts.diagnosis(withAnalysis), config.model, normalizeDiagnosis, fallbackDiagnosis, [], scoreLimits),
    runAgent(prompts.correction(withAnalysis), config.model, normalizeCorrection, fallbackCorrection, [], proseLimits),
    runAgent(prompts.modelAnswer(withAnalysis), config.model, normalizeModelAnswer, fallbackModelAnswer, [], proseLimits),
  ]);
  traces.push(examinerResult.trace, diagnosisResult.trace, correctionResult.trace, modelAnswerResult.trace);

  const learningInput = { ...withAnalysis, examiner: examinerResult.data, diagnosis: diagnosisResult.data };
  const synthesisInput = { ...learningInput, correction: correctionResult.data };
  const [learningResult, synthesisResult] = await Promise.all([
    runAgent(prompts.learningPlan(learningInput), config.slm, normalizeLearningPlan, fallbackLearningPlan, [], fastLimits),
    runAgent(prompts.synthesis(synthesisInput), config.slm, normalizeSynthesis, fallbackSynthesis, [], fastLimits),
  ]);
  traces.push(learningResult.trace, synthesisResult.trace);

  const traits = getTraits(input.mode, input.part, input.track);
  const flatCriteria = flattenCriteria(examinerResult.data, input.mode, input.part, input.track);
  const { score, scale } = calculateTaskScore(input.mode, input.part, input.track, flatCriteria);

  const report = {
    mode: input.mode,
    track: input.track,
    part: input.part,
    scoreNotice: scoreNotice(input, task, flatCriteria, measured),
    targetScore: input.targetScore,
    traits,
    scoreScale: scale,
    taskLabel: task.label,
    score,
    ...flatCriteria,
    correction: buildLegacyCorrection(correctionResult.data),
    correctionNotes: correctionResult.data.correctionNotes || [],
    modelAnswer: modelAnswerResult.data.modelAnswer,
    overview: synthesisResult.data.overview,
    criteria: examinerResult.data.criteria,
    diagnostics: diagnosisResult.data.diagnostics,
    sentenceInsights: correctionResult.data.sentenceInsights,
    ideaInsights: diagnosisResult.data.ideaInsights,
    cohesionMap: diagnosisResult.data.cohesionMap,
    vocabularyUpgrades: correctionResult.data.vocabularyUpgrades,
    grammarPatterns: correctionResult.data.grammarPatterns,
    modelAnswerNotes: modelAnswerResult.data.modelAnswerNotes,
    practicePlan: learningResult.data.practicePlan,
    targetBandGap: synthesisResult.data.targetBandGap,
    topPriorities: synthesisResult.data.topPriorities,
    encouragement: synthesisResult.data.encouragement,
    wordCount: measured.wordCount,
    analysis,
    agentTraceSummary: traces,
  };

  const scored = examinerResult.trace.ok;
  if (input.learnerId && scored) {
    await store.recordAttempt(input.learnerId, {
      exam: input.mode,
      task: `${input.track}:${input.part}`,
      score,
      scoreMax: scale.max,
      traits: Object.fromEntries(traits.map((trait) => [trait.key, flatCriteria[trait.key]])),
      wordCount: measured.wordCount,
      priorities: report.topPriorities,
    });
    if (report.topPriorities[0]) await store.remember(input.learnerId, 'focus', `${input.mode} ${task.label}: ${report.topPriorities[0]}`);
  }
  return report;
}

// ── Question generation ─────────────────────────────────────────────────────

const PUBLIC_ITEM_FIELDS = ['context', 'prefix', 'suffix', 'blanks', 'tiles'];

function publicStimulus(stimulus) {
  if (!stimulus) return stimulus;
  // Search queries are server-side only. The image record exposes its id and attribution, never an upstream URL.
  const { imageQueries, ...rest } = stimulus;
  if (!rest.items) return rest;
  return {
    ...rest,
    items: rest.items.map((item) => Object.fromEntries(PUBLIC_ITEM_FIELDS.map((field) => [field, item[field]]))),
  };
}

// Picks a theme the recent ring does not hold, and claims it before the model call. A request that loses the claim picks again
// from the rest, so simultaneous requests get different topics. Ten rounds covers any realistic burst. If every round clashes,
// it keeps its last pick, still avoiding the themes it already lost.
async function reserveTheme(mode, task) {
  const listKey = topics.listFor(mode, task);
  const recent = await store.recentThemes(listKey);
  const clashed = [];
  let chosen;
  for (let tries = 0; tries < 10; tries += 1) {
    chosen = topics.chooseTheme(mode, task, [...recent, ...clashed]);
    if (await store.claimTheme(chosen.listKey, chosen.theme)) break;
    clashed.push(chosen.theme);
  }
  await store.pushThemes(chosen.listKey, [chosen.theme, chosen.chartType]);
  return chosen;
}

async function generateQuestion(payload, options = {}) {
  const config = getConfig(options);
  const client = options.client || getNimPool();
  const input = baseInput({ ...payload, answer: '' });
  const task = getTaskConfig(input.mode, input.part, input.track);
  const traces = [];
  let composed = null;
  let verdict = { ok: true, issues: [] };
  let usedFallback = false;

  // Code picks the theme so repeated requests spread across topics. A learner's own topic wins.
  const typed = String(payload.topic || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const chosen = typed ? null : await reserveTheme(input.mode, task);
  const topicHint = typed || topics.themeHint(chosen);
  // The stem check covers essay prompts only.
  const stemKey = `stems:${input.mode}:${input.track}:${input.part}`;
  const stemCheck = task.kind === 'essay';
  const recentOpenings = stemCheck ? await store.recentThemes(stemKey) : [];

  // Two attempts. Each attempt may retry on invalid content. The verifier can ask for one more.
  for (let attempt = 0; attempt < 2 && !composed; attempt += 1) {
    const prompt = questions.buildQuestionPrompt({ ...input, topicHint });
    const result = await runJsonAgent({
      client,
      model: config.slm,
      name: prompt.name,
      system: prompt.system,
      user: attempt ? `${prompt.user}\n\nThe previous item was rejected: ${verdict.issues.join('; ') || 'it did not pass validation'}. Write a different item.` : prompt.user,
      validate: (raw) => questions.normalizeQuestion(raw, input),
      fallback: null,
      timeoutMs: config.timeoutMs,
      maxTokens: 3072,
      temperature: 0.7,
      maxRetries: 3,
      callModel: options.callModel,
    });
    traces.push(result.trace);
    if (!result.data) continue;
    const candidate = result.data;
    if (stemCheck && questions.overlapsRecent(questions.openingOf(candidate.question), recentOpenings)) {
      verdict = { ok: false, issues: ['it opens with the same topic wording as a recent item; choose a different topic and start differently'] };
      continue;
    }
    if (options.skipVerify) {
      composed = candidate;
      break;
    }
    // Two keys. The fast model reads every item. Only when it objects does the large model decide.
    const verify = (model) => runJsonAgent({
      client,
      model,
      ...questions.verifyPrompt(input, candidate),
      validate: (raw) => questions.normalizeVerdict(raw, candidate.question),
      fallback: () => ({ ok: true, issues: [] }),
      timeoutMs: config.timeoutMs,
      maxTokens: 600,
      temperature: 0,
      maxRetries: 1,
      callModel: options.callModel,
    });
    let check = await verify(config.slm);
    traces.push(check.trace);
    if (!check.data.ok) {
      check = await verify(config.model);
      traces.push(check.trace);
    }
    verdict = { ...check.data, unchecked: !check.trace.ok };
    if (verdict.ok) composed = candidate;
  }

  if (!composed) {
    composed = questions.normalizeQuestion(questions.fallbackRaw(input), input);
    usedFallback = true;
  }
  if (stemCheck && !usedFallback) await store.pushThemes(stemKey, [questions.openingOf(composed.question)]);

  // A picture item gets a real photo. When none passes, the text description stays and verified says why.
  let imageStatus;
  const imagesOn = options.skipImage !== true && process.env.WJ_IMAGES !== '0';
  if (images.needsImage(input.mode, task) && imagesOn) {
    const found = await images.findPictureImage({
      queries: composed.stimulus.imageQueries || [],
      scene: composed.stimulus.scene || '',
      keywords: composed.stimulus.keywords || [],
      client,
      model: config.model,
      callModel: options.callModel,
      transport: options.imageTransport,
      http: options.imageHttp,
      providers: options.imageProviders,
      budgetMs: Number(process.env.WJ_IMAGE_BUDGET_MS || 30000),
      maxValidate: Number(process.env.WJ_IMAGE_MAX_VALIDATE || 12),
      parallel: Number(process.env.WJ_IMAGE_PARALLEL || 4),
      onEvent: options.onImageEvent,
      avoid: await store.recentThemes('pictures'),
    });
    if (found.image) {
      if (found.picture?.key) await store.pushThemes('pictures', [found.picture.key]);
      composed.stimulus.image = found.image;
      // Picture first: the description and key words come from the photo that was chosen, so the text the
      // learner and the grader see always matches the picture on screen.
      const sceneWords = String(found.picture?.scene || '').trim().split(/\s+/).filter(Boolean);
      if (found.picture && sceneWords.length >= 15 && Array.isArray(found.picture.keywords) && found.picture.keywords.length === 2) {
        composed.stimulus.scene = sceneWords.slice(0, 60).join(' ');
        composed.stimulus.keywords = found.picture.keywords;
        composed.question = questions.pictureQuestionText(composed.stimulus.scene, composed.stimulus.keywords);
      }
      imageStatus = { found: true, reason: '' };
    } else {
      imageStatus = { found: false, reason: found.reason };
      console.warn(`[images] no picture for TOEIC picture item: ${found.reason}`);
    }
  }

  const verifiedState = { ok: !usedFallback && !verdict.unchecked, fallback: usedFallback, unchecked: Boolean(verdict.unchecked), issues: verdict.issues };
  const full = questions.buildPayload(input, composed, { verified: imageStatus ? { ...verifiedState, image: imageStatus } : verifiedState });
  await store.saveQuestion(full.id, input.mode, `${input.track}:${input.part}`, full);
  const { stimulus, ...rest } = full;
  return {
    ...rest,
    taskLabel: task.label,
    stimulus: publicStimulus(stimulus),
    agentTraceSummary: traces,
  };
}

// ── Chat ────────────────────────────────────────────────────────────────────

async function assistChat(payload, options = {}) {
  return runChatTurn(payload, { ...options, getConfig });
}

// Per-criterion median of several examiner runs. Reasons and evidence come from the run nearest the median.
function medianExaminer(runs) {
  const good = runs.filter((run) => run.trace.ok);
  if (!good.length) return runs[0];
  const keys = Object.keys(good[0].data.criteria);
  const median = (values) => { const sorted = [...values].sort((a, b) => a - b); const mid = Math.floor(sorted.length / 2); return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2; };
  const criteria = {};
  keys.forEach((key) => {
    const target = median(good.map((run) => run.data.criteria[key].score));
    const nearest = [...good].sort((a, b) => Math.abs(a.data.criteria[key].score - target) - Math.abs(b.data.criteria[key].score - target))[0];
    criteria[key] = { ...nearest.data.criteria[key], score: target };
  });
  return { data: { criteria }, trace: good[0].trace };
}

// Scores only: analysis then examiner, with no coaching agents. The benchmark uses it, so a
// grader change can be measured without paying for the whole report.
async function scoreEssay(payload, options = {}) {
  const config = getConfig(options);
  const client = options.client || getNimPool();
  const input = baseInput(payload);
  const runAgent = makeAgentRunner(client, config, options.callModel);
  const measured = measureDraft(input.mode, input.part, input.answer, input.track);
  const preContext = { ...input, ...measured, learnerNotes: '', visualFacts: [] };
  const analysisResult = await runAgent(prompts.inputAnalyzer(preContext), config.slm, normalizeAnalysis, () => fallbackAnalysis(input), [], { maxTokens: 2048, temperature: 0.2 });
  const analysis = { ...analysisResult.data, wordCount: measured.wordCount, visualFacts: analysisResult.data.visualFacts || [] };
  const traitFacts = { ...measured, part: input.part, track: input.track, answer: input.answer };
  const samples = Math.max(1, Number(options.samples || process.env.WJ_SAMPLES || 1));
  const runs = await Promise.all(Array.from({ length: samples }, () => runAgent(
    prompts.examiner({ ...preContext, analysis, anchors: options.anchors || '' }),
    config.model,
    (value) => normalizeExaminer(value, input.mode, traitFacts),
    () => fallbackExaminer(input),
    [],
    { maxTokens: 4096, temperature: samples > 1 ? 0.5 : 0 },
  )));
  const examinerResult = samples > 1 ? medianExaminer(runs) : runs[0];
  const flat = flattenCriteria(examinerResult.data, input.mode, input.part, input.track);
  const { score, scale } = calculateTaskScore(input.mode, input.part, input.track, flat);
  return { score, scale, flat, criteria: examinerResult.data.criteria, evidence: Object.values(examinerResult.data.criteria).flatMap((item) => item.evidence || []),
    evidenceStats: Object.values(examinerResult.data.criteria).reduce((sum, item) => ({ verbatim: sum.verbatim + (item.evidenceStats?.verbatim || 0), snapped: sum.snapped + (item.evidenceStats?.snapped || 0), dropped: sum.dropped + (item.evidenceStats?.dropped || 0) }), { verbatim: 0, snapped: 0, dropped: 0 }), ok: examinerResult.trace.ok, trace: examinerResult.trace, wordCount: measured.wordCount };
}

module.exports = {
  reserveTheme,
  scoreEssay,
  assistChat,
  evaluateWriting,
  fallbackAnalysis,
  generateQuestion,
  publicStimulus,
};
