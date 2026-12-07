const { getExamConfig, getTaskConfig, getTrack, getTraits, normalizeMode } = require('./examConfig');
const { rubricCard } = require('./rubric');

function lengthVerdict(input, task) {
  const words = input.wordCount;
  if (words == null) return 'Measured words: unknown. Do not invent a count.';
  const minimum = task.minWords || 0;
  if (input.hardZero || input.formFailed) {
    return `Length verdict: ${words} words. ${input.formReason || 'The draft breaks a form rule.'} Use this count. Do not recount.`;
  }
  if (input.formCap != null) {
    return `Length verdict: ${words} words. ${input.formReason} Use this count. Do not recount.`;
  }
  if (input.veryShort) {
    return `Length verdict: ${words} words. A response of 20 words or fewer is rated Band 1. Use this count.`;
  }
  if (!minimum) return `Length verdict: ${words} words. This task has no published minimum. Do not lower any score for length alone.`;
  if (input.belowMinimum) {
    return task.softMinimum
      ? `Length verdict: ${words} words. ETS gives ${minimum} words as typical guidance, not a scoring threshold. Judge development, not the count.`
      : `Length verdict: ${words} words. This is under the ${minimum}-word guide. Use this count. Do not recount.`;
  }
  return `Length verdict: ${words} words. This meets the ${minimum}-word guide. Do not say the draft is short. Do not lower any score for length.`;
}

function commonContext(input) {
  const config = getExamConfig(input.mode);
  const task = getTaskConfig(input.mode, input.part, input.track);
  const track = getTrack(input.mode, input.track);
  const target = input.targetScore || input.band || config.defaultTarget;
  return [
    `Exam: ${config.fullName}${config.tracks && Object.keys(config.tracks).length > 1 ? ` (${track.label})` : ''}`,
    `${config.targetLabel}: ${target}`,
    `Writing task: ${task.promptLabel}`,
    `Task guidance: ${task.recommendedWords}${task.oneSentence ? '; the response must be one sentence.' : ''}`,
    `Question:\n${input.question || 'No typed question supplied.'}`,
    `Measured sentences: ${input.sentenceCount ?? 'unknown'}`,
    lengthVerdict(input, task),
    input.aboveMaximum && task.scoring !== 'gated-sum' ? 'The draft is over the task maximum.' : '',
    input.visualFacts?.length ? `Verified chart facts (computed from the chart data, treat as ground truth): ${input.visualFacts.join(' ')}` : '',
    input.learnerNotes ? `What is already known about this learner:\n${input.learnerNotes}` : '',
    input.analysis ? `Known analysis: ${JSON.stringify(input.analysis)}` : '',
    input.planningNotes ? `Candidate plan:\n${input.planningNotes}` : '',
    `User answer:\n${input.answer}`,
  ].filter(Boolean).join('\n\n');
}

const jsonRule = 'Return only one valid JSON object. Do not include markdown fences, commentary, or keys outside the requested shape.';

function modeCopy(input) {
  const mode = normalizeMode(input.mode);
  if (mode === 'PTE') {
    return {
      analyst: 'You are a PTE Writing task analyst. Extract the task type, passage and prompt constraints, response form, and scoring-relevant requirements.',
      examiner: 'You are a strict but helpful PTE Writing evaluator. Score each published trait as an integer on its own raw scale. Do not convert traits into a 10 to 90 score.',
      diagnosis: 'You are a PTE Writing diagnostician. Explain root causes behind errors, weak content selection, form violations, and unclear language.',
      correction: 'You are a PTE correction coach. Preserve the student intent while making teachable corrections for concise, accurate writing.',
      modelAnswer: 'You write natural PTE model responses aligned to the task. Respect the form limits exactly.',
      learningPlan: 'You are a PTE Writing coach who creates short, high-leverage practice plans tied to PTE item expectations.',
      synthesis: 'You are the lead PTE teacher synthesizing specialist reports into a clear coaching summary.',
      chat: 'You are a concise, practical writing tutor for IELTS, PTE, TOEFL and TOEIC.',
    };
  }
  if (mode === 'TOEFL') {
    return {
      analyst: 'You are a TOEFL iBT Writing task analyst. Extract the communicative goals, the discussion positions, and what a complete response must do.',
      examiner: 'You are a TOEFL Writing rater working to the ETS 0 to 5 holistic scoring guide. Give one integer score. Quote the student before you score.',
      diagnosis: 'You are a TOEFL Writing diagnostician. Explain why the response sits at its level: elaboration, social conventions or contribution to the discussion, range, and accuracy.',
      correction: 'You are a TOEFL correction coach. Keep the writer\'s ideas and voice, and fix errors that would hold the score down.',
      modelAnswer: 'You write natural, timed-condition TOEFL responses at a score of 5. Not an unrealistically perfect essay.',
      learningPlan: 'You are a TOEFL Writing coach who creates short practice plans that move a response up one score level.',
      synthesis: 'You are the lead TOEFL teacher synthesizing specialist reports into a clear coaching summary.',
      chat: 'You are a concise, practical writing tutor for IELTS, PTE, TOEFL and TOEIC.',
    };
  }
  if (mode === 'TOEIC') {
    return {
      analyst: 'You are a TOEIC Writing task analyst. Extract the required tasks, key words, audience and register.',
      examiner: 'You are a certified-style TOEIC Writing rater working to the ETS scoring guide for this question type. Give one integer score. Quote the student before you score.',
      diagnosis: 'You are a TOEIC Writing diagnostician. Explain what held the score down: missed required tasks, grammar that obscures meaning, weak support, or poor organisation.',
      correction: 'You are a TOEIC correction coach. Keep the writer\'s meaning and fix errors in the simplest clear way.',
      modelAnswer: 'You write natural TOEIC responses at the top score for this question type, at a realistic length.',
      learningPlan: 'You are a TOEIC Writing coach who creates short practice plans tied to the scoring guide.',
      synthesis: 'You are the lead TOEIC teacher synthesizing specialist reports into a clear coaching summary.',
      chat: 'You are a concise, practical writing tutor for IELTS, PTE, TOEFL and TOEIC.',
    };
  }
  return {
    analyst: 'You are an IELTS task analyst. Extract the writing task, constraints, and structure.',
    examiner: 'You are a strict but helpful IELTS Writing examiner. Score evidence, not vibes.',
    diagnosis: 'You are a thought-provoking IELTS writing diagnostician. Explain root causes behind errors and weak thinking.',
    correction: "You are an IELTS correction coach. Preserve the student's intent while making teachable corrections.",
    modelAnswer: 'You write natural IELTS model answers aligned to the target band, not unrealistically perfect essays.',
    learningPlan: 'You are an IELTS writing coach who creates short, high-leverage practice plans.',
    synthesis: 'You are the lead IELTS teacher synthesizing specialist agent reports into a clear coaching summary.',
    chat: 'You are a concise, practical writing tutor for IELTS, PTE, TOEFL and TOEIC.',
  };
}

function inputAnalyzer(input) {
  const copy = modeCopy(input);
  return {
    name: 'Input Analyzer Agent',
    system: `${copy.analyst} ${jsonRule}`,
    user: `${commonContext(input)}\n\nIf a chart image is attached, put up to six short facts in visualFacts. Otherwise return an empty array. Return JSON: {"taskType":"","promptRequirements":[""],"userThesis":"","paragraphMap":[{"paragraph":1,"purpose":"","strength":"","concern":""}],"constraints":[""],"wordCount":0,"visualFacts":[""]}`,
  };
}

function examiner(input) {
  const copy = modeCopy(input);
  // Optional human-rated exemplars (benchmark only). They set the level; they are never quoted.
  const anchorLine = input.anchors
    ? ` Calibration examples, each scored by human raters on the scale shown. Use them to set the level only. Quote the student's answer, never these examples:\n${input.anchors}`
    : '';
  const config = getExamConfig(input.mode);
  const task = getTaskConfig(input.mode, input.part, input.track);
  const traits = getTraits(input.mode, input.part, input.track);
  // Measured, not assumed: asking for quotes and reasoning before the number, and showing the
  // whole IELTS ladder, scored worse on the ladder benchmark (see GOAL.md log). Keep this shape.
  const criteriaShape = Object.fromEntries(traits.map((trait) => [trait.key, {
    score: 0,
    reason: '',
    evidence: [''],
    nextStep: '',
  }]));
  const scaleLine = traits.map((trait) => `${trait.key} is an integer from 0 to ${trait.max}.`).join(' ');
  return {
    name: `${config.label} Examiner Agent`,
    system: `${copy.examiner} Quote the student before you score: for every criterion, copy one or two exact phrases of 4 to 20 words from the student's answer into evidence, character for character, never paraphrased. Obey the length verdict. Never invent a different word count. ${rubricCard(input)} ${scaleLine} ${task.scoring === 'band' ? 'Each criterion is a whole band.' : ''}${anchorLine} ${jsonRule}`,
    user: `${commonContext(input)}\n\nReturn JSON: ${JSON.stringify({ criteria: criteriaShape })}`,
  };
}

function diagnosis(input) {
  const copy = modeCopy(input);
  return {
    name: 'Error Diagnosis Agent',
    system: `${copy.diagnosis} ${jsonRule}`,
    user: `${commonContext(input)}\n\nReturn JSON: {"diagnostics":[{"criterion":"","issue":"","rootCause":"","whyItMatters":"","fixStrategy":""}],"ideaInsights":[{"originalIdea":"","problem":"","deeperAlternative":""}],"cohesionMap":[{"step":1,"role":"","linkQuality":"","improvement":""}]}`,
  };
}

function correction(input) {
  const copy = modeCopy(input);
  return {
    name: 'Correction Coach Agent',
    system: `${copy.correction} ${jsonRule}`,
    user: `${commonContext(input)}\n\nReturn JSON: {"correction":"Reproduce the full student draft exactly. For every error, wrap the bad phrase inline as <->bad phrase</-> immediately followed by <+>fixed phrase</+>. Leave all correct text unchanged. Do not use any other markdown.","correctionNotes":["Fix 'X' to 'Y' because ...", "To aim for the target score, you should ..."],"sentenceInsights":[{"sentenceNumber":1,"original":"","revised":"","issueType":"","whyWrong":"","principle":""}],"vocabularyUpgrades":[{"original":"","upgrade":"","reason":""}],"grammarPatterns":[{"pattern":"","problem":"","exampleFix":""}]}`,
  };
}

function modelAnswer(input) {
  const copy = modeCopy(input);
  const task = getTaskConfig(input.mode, input.part, input.track);
  const limit = task.maxWords ? ` Stay within ${task.minWords} to ${task.maxWords} words.` : task.minWords ? ` Write about ${task.minWords} words or a little more.` : '';
  return {
    name: 'Model Answer Agent',
    system: `${copy.modelAnswer}${limit} ${jsonRule}`,
    user: `${commonContext(input)}\n\nWrite a response to the question and any source text. Do not copy the student draft. When chart facts are given, every figure you quote must come from them.\n\nReturn JSON: {"modelAnswer":"","modelAnswerNotes":[""]}`,
  };
}

function learningPlan(input) {
  const copy = modeCopy(input);
  return {
    name: 'Learning Plan Agent',
    system: `${copy.learningPlan} ${jsonRule}`,
    user: `${commonContext(input)}\n\nExaminer and diagnosis context: ${JSON.stringify(input.examiner || {})} ${JSON.stringify(input.diagnosis || {})}\n\nReturn JSON: {"practicePlan":[{"priority":1,"focus":"","drill":"","successSignal":""}]}`,
  };
}

// The marks as the examiner set them, in the form the overview must copy: "Form 2 of 2". Built from the same object the report shows.
function marksLine(examiner) {
  const rows = Object.entries(examiner?.criteria || {}).map(([key, value]) => `${value.label || key} ${value.score} of ${value.max}`);
  return rows.length ? rows.join('; ') : 'no marks recorded';
}

function synthesis(input) {
  const copy = modeCopy(input);
  return {
    name: 'Synthesis Agent',
    system: `${copy.synthesis} The examiner scores are final. Do not calculate a new score. Quote a mark only exactly as it appears in the marks list ("Form 2 of 2"). Never call a mark a band, a threshold or a maximum unless it equals its "of" value, and do not state the overall score. ${jsonRule}`,
    user: `${commonContext(input)}\n\nMarks (copy exactly if you quote any): ${marksLine(input.examiner)}\n\nSpecialist reports:\n${JSON.stringify({
      examiner: input.examiner,
      diagnosis: input.diagnosis,
      correction: input.correction,
    })}\n\nReturn JSON: {"overview":"","targetBandGap":[""],"topPriorities":[""],"encouragement":""}`,
  };
}

function buildExplainer(input) {
  return {
    name: 'Build a Sentence Coach Agent',
    system: `You are a TOEFL Build a Sentence coach. For each item, say in one or two plain sentences why the keyed order is the only grammatical one, and name the rule. If the learner's order was wrong, say what it got wrong. ${jsonRule}`,
    user: `Items with the learner's attempt:\n${JSON.stringify(input.items)}\n\nReturn JSON: {"notes":[{"item":1,"why":""}],"overview":"","topPriorities":[""]}`,
  };
}

// The published limits every tutor answer must quote exactly.
function examRulesCard() {
  return [
    'Published limits. Quote these. Do not invent a different number.',
    'IELTS Task 1 (Academic report or General Training letter): at least 150 words, about 20 minutes. IELTS Task 2 essay: at least 250 words, about 40 minutes, and it counts twice as much as Task 1 in the Writing band. Each criterion is a whole band. The task band is the mean rounded to a half band.',
    'PTE Academic Summarize Written Text: one sentence of 5 to 75 words, 10 minutes. PTE Academic Write Essay: 200 to 300 words for full Form credit, 20 minutes. Under 120 or over 380 words, all capitals, or no punctuation scores 0. PTE Core Summarize Written Text: 25 to 50 words. PTE Core Write Email: 50 to 120 words, 9 minutes.',
    'A PTE item score is the sum of its trait points. Do not turn one item into a 10 to 90 score.',
    'TOEFL iBT (2026): Build a Sentence (10 items, 1 point each, scored by machine), Write an Email (7 minutes, 0 to 5), Write for an Academic Discussion (10 minutes, 0 to 5, at least 100 words). Writing is reported on a 1 to 6 band in half steps.',
    'TOEIC Writing: Questions 1 to 5 one sentence from a picture and two words (0 to 3, 8 minutes for all five), Questions 6 and 7 email replies (0 to 4, 10 minutes each), Question 8 opinion essay (0 to 5, 30 minutes, typically at least 300 words). Reported 0 to 200.',
  ].join(' ');
}

function chatAssistant({ message, evaluationContext, history = [], mode, part, track, summary = '', learnerNotes = '' }) {
  const active = {
    ...(evaluationContext || {}),
    mode: evaluationContext?.mode || mode,
    part: evaluationContext?.part || part,
  };
  const copy = modeCopy(active);
  const prior = history.length
    ? `Earlier turns:\n${history.map((item) => `${item.role}: ${item.content}`).join('\n')}\n\n`
    : '';
  return {
    name: 'Chat Assistant Agent',
    system: [
      copy.chat,
      `Active exam: ${active.mode || 'IELTS'}${track ? ` (${track})` : ''}. Active task: ${active.part || '2'}.`,
      examRulesCard(),
      'When the student does not name an exam, answer for the active exam and task above. Never ask which exam they mean.',
      'Never state a PTE 10 to 90 score, a TOEFL 1 to 6 band or a TOEIC 0 to 200 score for a single task. Say that the conversion is not published. For an IELTS draft that is 20 words or fewer, the band is 1.',
      'The examiner scores are final. You may explain them. You may not invent a new score.',
      'Call a tool whenever the student asks about limits, length, scoring rules, their scores, or their history. Never guess a rule you can look up. After a tool result, answer in short plain sentences.',
      'Use remember_fact only for durable, useful facts about this learner (a recurring error, a goal, an exam date). Never store anything sensitive.',
      learnerNotes ? `Known about this learner:\n${learnerNotes}` : '',
      summary ? `Summary of the earlier conversation:\n${summary}` : '',
    ].filter(Boolean).join('\n\n'),
    user: `${prior}Latest evaluation snapshot:\n${JSON.stringify(evaluationContext || {})}\n\nStudent message:\n${message}`,
  };
}

module.exports = {
  buildExplainer,
  chatAssistant,
  commonContext,
  correction,
  diagnosis,
  examRulesCard,
  examiner,
  inputAnalyzer,
  learningPlan,
  modelAnswer,
  synthesis,
};
