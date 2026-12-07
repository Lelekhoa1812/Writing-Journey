// Rubric cards handed to the examiner agent.
// The wording is a paraphrase of the published descriptors, not a copy:
//   IELTS  public Writing band descriptors (updated May 2023)
//   PTE    Pearson score guide trait tables
//   TOEFL  ETS 2026 Email and Academic Discussion scoring guides (0-5)
//   TOEIC  ETS examinee handbook scoring guides (0-3, 0-4, 0-5)
// Practice marks are estimates. They are never official results.

const { getTaskConfig, getTrack, normalizeMode } = require('./examConfig');

function nearestBands(target) {
  const band = Math.max(4, Math.min(8.5, Number(target) || 7));
  const mid = Math.round(band);
  return [Math.max(4, mid - 1), mid, Math.min(9, mid + 1)];
}

function nearestPte(target) {
  const points = [40, 50, 65, 79, 90];
  const goal = Number(target) || 65;
  return [...points]
    .sort((left, right) => Math.abs(left - goal) - Math.abs(right - goal) || left - right)
    .slice(0, 3)
    .sort((left, right) => left - right);
}

// ── IELTS band ladders (whole bands, as the descriptors are written) ────────

const IELTS = {
  TA_ACADEMIC: {
    9: 'Every requirement is fully and appropriately met, with extremely rare lapses.',
    8: 'All requirements are covered relevantly and sufficiently. Key features are skilfully selected and clearly illustrated. Occasional omissions only.',
    7: 'Requirements are covered. A clear overview is given, data are categorised, and main trends or differences are identified. Key features are clear but could be illustrated more fully.',
    6: 'The format fits. A relevant overview is attempted and key features are adequately highlighted with figures. Some detail is inaccurate, missing or excessive.',
    5: 'The task is generally addressed, but key features are not adequately covered. Recounting is mainly mechanical, there may be no overview, and data may be missing.',
    4: 'Only an attempt. Few key features are selected, and those given may be irrelevant, repetitive or inaccurate.',
  },
  TA_GENERAL: {
    9: 'Every requirement is fully and appropriately met, with extremely rare lapses.',
    8: 'All bullet points are clearly presented and appropriately extended. The purpose and tone are secure.',
    7: 'All bullet points are covered and clearly highlighted, though extension could be fuller. The purpose is clear and the tone is consistent.',
    6: 'All bullet points are covered and adequately highlighted. The purpose is generally clear, with minor tone inconsistencies and some irrelevant or inaccurate detail.',
    5: 'All bullet points appear, but one or more are not adequately covered. The purpose may be unclear and the tone variable. Detail is limited.',
    4: 'Not every bullet point is presented. The purpose may be confused, and the tone or format may be inappropriate.',
  },
  TR: {
    9: 'The prompt is addressed and explored in depth. The position is clear and fully developed. Ideas are fully extended and well supported.',
    8: 'The prompt is addressed sufficiently. The position is clear and well developed. Ideas are relevant, well extended and supported.',
    7: 'The main parts of the prompt are addressed. The position is clear and developed. Main ideas are extended and supported, though some over-generalise or lack precision.',
    6: 'The main parts are addressed, though some more fully than others. A relevant position is presented, but conclusions may become unclear or repetitive. Some ideas are inadequately developed or unclear.',
    5: 'The main parts are only partially addressed. A position is expressed but development is not always clear. Ideas are limited and may be irrelevant, repetitive or lack detail.',
    4: 'The prompt is addressed only in a minimal way, or the answer is tangential. The position is unclear. Ideas are few and underdeveloped.',
  },
  CC: {
    9: 'The message is followed effortlessly. Cohesion rarely attracts attention. Paragraphing is skilfully managed.',
    8: 'The message is followed with ease. Ideas are logically sequenced and cohesion is well managed, with occasional lapses.',
    7: 'Ideas are logically organised with clear progression. A range of cohesive devices, including reference and substitution, is used flexibly with some inaccuracy or over or under use.',
    6: 'Ideas are arranged coherently with clear overall progression. Cohesive devices work to good effect, but linking within or between sentences may be faulty or mechanical.',
    5: 'Organisation is evident but not wholly logical. Sentences are not fluently linked. Cohesive devices are limited or overused, and writing may be repetitive.',
    4: 'Ideas are not arranged coherently and there is no clear progression. Only basic cohesive devices appear, and they may be inaccurate or repetitive.',
  },
  LR: {
    9: 'A wide range is used accurately and appropriately, with very natural and sophisticated control. Errors are extremely rare.',
    8: 'A wide range conveys precise meaning fluently. Uncommon or idiomatic items are used skilfully, despite occasional errors in choice or collocation.',
    7: 'The range allows some flexibility and precision. Some less common and idiomatic items are used, with some awareness of style and collocation. Only a few spelling or word-formation errors.',
    6: 'The range is generally adequate. Meaning is clear despite restricted range or imprecise choice. Some spelling or word-formation errors do not impede communication.',
    5: 'The range is limited but minimally adequate. Simple vocabulary is accurate but offers little variation. Errors in spelling or word formation are noticeable and can cause some difficulty.',
    4: 'The range is limited and inadequate or unrelated to the task. Vocabulary is basic and repetitive. Word choice, formation or spelling errors may impede meaning.',
  },
  GR: {
    9: 'A wide range of structures is used with full flexibility and control. Errors are extremely rare.',
    8: 'A wide range is used flexibly and accurately. Most sentences are error-free. Errors are occasional and non-systematic.',
    7: 'A variety of complex structures is used with some flexibility and accuracy. Error-free sentences are frequent. A few errors persist without impeding communication.',
    6: 'A mix of simple and complex forms is used, but flexibility is limited. Complex structures are less accurate than simple ones. Errors rarely impede communication.',
    5: 'The range is limited and repetitive. Complex sentences are attempted but tend to be faulty. Errors may be frequent and cause some difficulty, and punctuation may be faulty.',
    4: 'A very limited range is used and simple sentences predominate. Errors are frequent and may impede meaning. Punctuation is often faulty.',
  },
};

function ladder(name, bands) {
  return bands.map((band) => `  Band ${band}: ${IELTS[name][band]}`).join('\n');
}

function ieltsCard(input, task, track) {
  const bands = nearestBands(input.targetScore || input.band);
  const isReport = task.kind === 'report';
  const isLetter = task.kind === 'letter';
  const first = isReport ? 'TA_ACADEMIC' : isLetter ? 'TA_GENERAL' : 'TR';
  const firstName = isReport ? 'Task achievement (Academic)' : isLetter ? 'Task achievement (General Training letter)' : 'Task response';
  const lines = [
    `Practice rubric for ${task.promptLabel}. This is a practice estimate, not an official IELTS result.`,
    'Judge each criterion as a WHOLE band from 0 to 9 against the descriptor that the script fully fits. A script must fully fit the positive features of a band. Negative features limit the band.',
    'The four criteria carry equal weight. Do not average them yourself. The code does that.',
    `Limiters: a response of 20 words or fewer is Band 1 on every criterion. Off-topic, memorised or copied material limits Task ${task.id === '1' ? 'achievement' : 'response'} and the language criteria. Notes or bullet points in place of sentences are penalised.`,
    'Band 0 means no attempt. Any answer that attempts the task scores at least Band 1 on each criterion, even when it is off-topic, memorised or almost unintelligible.',
  ];
  if (isReport) {
    lines.push('Academic Task 1 asks for an overview, selected key features and comparisons. No overview limits Task achievement. Do not expect an opinion. Check every figure the candidate quotes against the chart facts. A wrong figure is an accuracy fault.');
  } else if (isLetter) {
    lines.push('General Training Task 1 is a letter. Check that all three bullet points are covered, that the purpose is clear in the opening, and that the tone fits the register (formal, semi-formal or personal) with a matching greeting and sign-off.');
  } else {
    lines.push('Task 2 needs a clear position that stays consistent, every part of the question addressed, and ideas that are extended and supported. A memorised template that does not answer this question limits Task response.');
  }
  lines.push(`${firstName}:\n${ladder(first, bands)}`);
  lines.push(`Coherence and cohesion:\n${ladder('CC', bands)}`);
  lines.push(`Lexical resource:\n${ladder('LR', bands)}`);
  lines.push(`Grammatical range and accuracy:\n${ladder('GR', bands)}`);
  lines.push(`Bands shown surround the learner's target ${input.targetScore || input.band || '7.0'}. Lower and higher descriptors still apply when the script fits them.`);
  return lines.join('\n');
}

// ── PTE ─────────────────────────────────────────────────────────────────────

function pteCard(input, task, track) {
  const target = input.targetScore || input.band || '65';
  const head = [
    `Score ${task.promptLabel} in raw trait points. Do not invent a 10 to 90 score. Pearson publishes no per-item conversion.`,
    `The learner's score-report goal is ${target}. That goal is not this item's total.`,
    `The item total is ${task.itemMax}. If Content or Form is 0, the item total is 0 and no other trait scores.`,
  ];
  if (track.id === 'academic' && task.kind === 'summary') {
    return [...head,
      'Content 0 to 4: the main idea plus the needed support from the passage, in one sentence. Form 0 or 1: one sentence of 5 to 75 words, not in capitals. Grammar 0 to 2: 2 is correct grammar with consistent structure, 1 is some errors that do not hinder, 0 is defective grammar. Vocabulary 0 to 2: 2 is appropriate and precise, 1 is mostly appropriate with some imprecision, 0 is limited or inappropriate.',
      'A strong sentence names the main idea and one necessary support, joins them with a connector or relative clause, and adds no opinion.',
    ].join('\n');
  }
  if (track.id === 'academic') {
    return [...head,
      'Content 0 to 6: the prompt is fully addressed with a clear position and relevant support. Development, structure and coherence 0 to 6: logical paragraphs, an introduction, developed body and conclusion, and connected ideas. Form 0 to 2: 200 to 300 words is 2, 120 to 199 or 301 to 380 is 1, under 120 or over 380 is 0, and capitals only or no punctuation is 0. Grammar 0 to 2, General linguistic range 0 to 6 (range and accuracy of language to express ideas without restriction), Vocabulary range 0 to 2, Spelling 0 to 2 (consistent spelling variety, few or no errors).',
    ].join('\n');
  }
  if (task.kind === 'summary') {
    return [...head,
      'PTE Core Summarize Written Text: Content 0 to 2, Form 0 to 2 (25 to 50 words is 2, 5 to 24 or 51 to 60 is 1, otherwise 0), Grammar 0 to 2, Vocabulary 0 to 2. Item total 8.',
    ].join('\n');
  }
  return [...head,
    'PTE Core Write Email: Content 0 to 3 (every point of the situation is dealt with), Email conventions 0 to 2 (greeting, register and sign-off fit the reader), Form 0 to 2 (50 to 120 words is 2, 30 to 49 or 121 to 140 is 1, otherwise 0), Organisation 0 to 2, Vocabulary 0 to 2, Grammar 0 to 2, Spelling 0 to 2. Item total 15.',
  ].join('\n');
}

// ── TOEFL (2026, 0-5 holistic) ──────────────────────────────────────────────

const TOEFL_EMAIL = {
  5: 'Fully successful. Effective, clearly expressed, with consistent facility in the language. Elaboration effectively supports the purpose, syntax varies and word choice is precise and idiomatic, social conventions (politeness, register, how requests or refusals are phrased) are consistently right, and errors are only the kind a competent writer makes under time pressure.',
  4: 'Generally successful. Mostly effective and easily understood. Adequate elaboration, varied syntax and appropriate words, mostly appropriate social conventions, few errors.',
  3: 'Partially successful. The task is generally accomplished, but language limits may stop parts of the message being clear. Elaboration only partly supports the purpose, range is moderate, and errors in structure, word form, idiom or social conventions are noticeable.',
  2: 'Mostly unsuccessful. An attempt that is mostly ineffective. The message is limited or hard to interpret. Elaboration is limited or irrelevant, language is connected only at sentence level, and errors accumulate.',
  1: 'Unsuccessful. An ineffective attempt that may be unintelligible. Very little elaboration, telegraphic phrases, serious and frequent errors, and little original language beyond what is borrowed from the prompt.',
  0: 'Blank, off topic, not English, copied from the prompt, or random keystrokes.',
};

const TOEFL_DISCUSSION = {
  5: 'Fully successful. A relevant and very clearly expressed contribution to the discussion with consistent facility in the language. Explanations and examples are well elaborated, syntax is varied and word choice precise and idiomatic, and errors are only those expected from a competent writer on a first draft.',
  4: 'Generally successful. A relevant contribution, easily understood. Elaboration is adequate, syntax varied, word choice appropriate, few errors.',
  3: 'Partially successful. Mostly relevant and mostly understandable. Part of an explanation, example or detail may be missing, unclear or irrelevant. Some variety in syntax and range in vocabulary, with noticeable errors.',
  2: 'Mostly unsuccessful. An attempt to contribute, but language limits make ideas hard to follow. Ideas are poorly elaborated or only partly relevant, range is limited, and errors accumulate.',
  1: 'Unsuccessful. Few or no coherent ideas, severely limited language, serious and frequent errors, and little original language beyond the posts.',
  0: 'Blank, off topic, not English, copied from the prompt, or random keystrokes.',
};

function toeflCard(task) {
  const email = task.kind === 'email';
  const table = email ? TOEFL_EMAIL : TOEFL_DISCUSSION;
  return [
    `Score ${task.promptLabel} as one holistic integer from 0 to 5, using the ETS 2026 scoring guide wording below. This is a practice estimate, not an ETS score.`,
    email
      ? 'The email must achieve the stated communicative goals (each bullet), follow social conventions, be adequately elaborated, clear and cohesive, use a range of structures and vocabulary accurately, and follow spelling, punctuation and capitalisation conventions. There is no stated minimum length.'
      : 'The post must contribute to the discussion: take and support a position, respond to the arguments in the professor and student posts or use their information, in the writer\'s own words. ETS says an effective response contains at least 100 words. Copying the posts earns little credit.',
    ...[5, 4, 3, 2, 1, 0].map((score) => `  ${score}: ${table[score]}`),
    'Typos and common slips such as there or their do not stop a 5. Do not give half points. Do not map this score to a 1 to 6 band. ETS has not published that conversion for single tasks.',
  ].join('\n');
}

// ── TOEIC ───────────────────────────────────────────────────────────────────

const TOEIC_PICTURE = {
  3: 'ONE sentence with no grammatical errors, using a form of both key words appropriately, and consistent with the picture.',
  2: 'One or more sentences with grammar errors that do not obscure meaning, containing both key words (not necessarily in one sentence, and forms may be inaccurate), and consistent with the picture.',
  1: 'Errors that interfere with meaning, or one or both key words are missing, or the sentence is not consistent with the picture.',
  0: 'Blank, in another language, or keystroke characters.',
};

const TOEIC_EMAIL = {
  4: 'Effectively addresses ALL the tasks in the prompt in multiple sentences that clearly convey the required information, instructions or questions. Organisational logic or connecting words create coherence. Tone and register suit the audience. At most a few isolated errors that do not obscure meaning.',
  3: 'Mostly successful but falls short on ONE required task (omitted, unsuccessful or incomplete). Some organisation. Some awareness of audience. Noticeable errors, and at most one sentence whose meaning is obscured.',
  2: 'Several weaknesses. Only ONE required task is addressed, or two or three are addressed unsuccessfully or incompletely. Connections between ideas may be missing. Little awareness of audience. Errors obscure meaning in more than one sentence.',
  1: 'Seriously flawed. Conveys little or nothing the prompt requires and addresses none of the required tasks. Connections missing. Tone may be wrong. Frequent errors obscure meaning most of the time.',
  0: 'Copies words from the prompt, rejects the topic, is unconnected to it, is not in English, is keystroke characters, or is blank.',
};

const TOEIC_ESSAY = {
  5: 'Largely accomplishes all of: effectively addresses the topic and task; well organised and developed with clearly appropriate explanations, examples or details; unity, progression and coherence; consistent facility in language with syntactic variety, appropriate word choice and idiomaticity, though minor errors may occur.',
  4: 'Addresses the topic and task well, though some points may not be fully elaborated; generally well organised and developed; unity and progression with occasional redundancy, digression or unclear connections; facility in language with syntactic variety and range of vocabulary, with occasional minor errors that do not interfere with meaning.',
  3: 'Marked by one or more of: somewhat developed explanations or details; unity and progression with connections occasionally obscured; inconsistent sentence formation or word choice that occasionally obscures meaning; accurate but limited range of structures and vocabulary.',
  2: 'May show: limited development; inadequate organisation or connection of ideas; inappropriate or insufficient support for generalisations; noticeably inappropriate word choice or forms; an accumulation of structural or usage errors.',
  1: 'Seriously flawed by: serious disorganisation or underdevelopment; little or no detail, irrelevant specifics or doubtful responsiveness; serious and frequent errors.',
  0: 'Copies the prompt, rejects the topic, is unconnected, not in English, keystroke characters, or blank.',
};

function toeicCard(task) {
  if (task.kind === 'picture') {
    return [
      `Score ${task.promptLabel} as an integer 0 to 3. Practice estimate. ETS scores grammar and relevance to the picture.`,
      'The learner writes ONE sentence that uses both given words or phrases. Word forms may change and order is free. The picture is described in the question text. Judge consistency against that description only.',
      ...[3, 2, 1, 0].map((score) => `  ${score}: ${TOEIC_PICTURE[score]}`),
    ].join('\n');
  }
  if (task.kind === 'email') {
    return [
      `Score ${task.promptLabel} as an integer 0 to 4. Practice estimate. ETS scores quality and variety of sentences, vocabulary and organisation, and whether each required task in the directions is completed.`,
      'List the required tasks from the directions first (for example "at least two requests for information"). Count how many the reply completes. The count decides between 4, 3, 2 and 1.',
      ...[4, 3, 2, 1, 0].map((score) => `  ${score}: ${TOEIC_EMAIL[score]}`),
    ].join('\n');
  }
  return [
    `Score ${task.promptLabel} as an integer 0 to 5. Practice estimate. ETS scores whether the opinion is supported with reasons or examples, grammar, vocabulary and organisation.`,
    'ETS directions say an effective essay will typically contain at least 300 words. That is guidance, not a published scoring threshold. Do not subtract points for length alone. Thin development is what lowers the score.',
    ...[5, 4, 3, 2, 1, 0].map((score) => `  ${score}: ${TOEIC_ESSAY[score]}`),
  ].join('\n');
}

function rubricCard(input = {}) {
  const mode = normalizeMode(input.mode);
  const task = getTaskConfig(mode, input.part, input.track);
  const track = getTrack(mode, input.track);
  if (mode === 'PTE') return pteCard(input, task, track);
  if (mode === 'TOEFL') return toeflCard(task);
  if (mode === 'TOEIC') return toeicCard(task);
  return ieltsCard(input, task, track);
}

module.exports = {
  nearestBands,
  nearestPte,
  rubricCard,
};
