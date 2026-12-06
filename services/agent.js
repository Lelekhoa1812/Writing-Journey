// Chat tutor agent. One turn = load bounded memory, run a bounded tool loop, store the turn.
//
// Memory is three layers, each with a hard cap:
//   window   the last WINDOW_TURNS turns (Redis list, trimmed on every write)
//   summary  one rolling paragraph that replaces turns once the window grows past COMPACT_AT turns
//            or CHAR_BUDGET characters (written back with store.compactSession)
//   learner  durable facts and past scores (Postgres), read through tools and a short digest
// A request never sends more than CHAR_BUDGET characters of history to the model.

const prompts = require('./prompts');
const store = require('./store');
const { getExamConfig, getTaskConfig, getTraits, getTrack, normalizeMode, scaleFor } = require('./examConfig');
const { getWordCount, measureDraft } = require('./score');
const { rubricCard } = require('./rubric');
const { getNimPool, runToolLoop } = require('./nimClient');
const { claimNote, contradictions, knownTraps, repairTraps, correctionNote, sourcesFrom, ungroundedNumbers } = require('./guard');

const MAX_MESSAGE = 2000;
const COMPACT_AT = 14;
const KEEP_TURNS = 6;
const CHAR_BUDGET = 9000;
const MAX_ROUNDS = 4;
const MAX_REMEMBER_PER_TURN = 2;
const FACT_KINDS = ['goal', 'weakness', 'strength', 'exam_date', 'preference', 'focus'];
const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/;

function cleanSessionId(value) {
  return typeof value === 'string' && SESSION_ID.test(value) ? value : store.newId();
}

function compactEvaluation(context) {
  if (!context || typeof context !== 'object') return null;
  const criteria = context.criteria && typeof context.criteria === 'object'
    ? Object.fromEntries(Object.entries(context.criteria).slice(0, 8).map(([key, value]) => [key, {
      score: value?.score,
      max: value?.max,
      reason: String(value?.reason || '').slice(0, 240),
      nextStep: String(value?.nextStep || '').slice(0, 180),
    }]))
    : {};
  return {
    mode: context.mode,
    track: context.track,
    targetScore: context.targetScore || context.band || '',
    taskLabel: context.taskLabel || '',
    part: context.part || '',
    score: context.score,
    scoreScale: context.scoreScale,
    overview: String(context.overview || '').slice(0, 700),
    topPriorities: Array.isArray(context.topPriorities) ? context.topPriorities.slice(0, 3).map(String) : [],
    criteria,
  };
}

function clipHistory(turns) {
  const clean = (Array.isArray(turns) ? turns : [])
    .map((item) => ({
      role: item?.role === 'assistant' ? 'assistant' : 'user',
      content: String(item?.content || '').slice(0, 1200),
    }))
    .filter((item) => item.content);
  // Drop the oldest turns until the history fits the character budget.
  let total = clean.reduce((sum, item) => sum + item.content.length, 0);
  while (clean.length && total > CHAR_BUDGET) total -= clean.shift().content.length;
  // A window must open on a user turn so the model sees a coherent exchange.
  while (clean.length && clean[0].role !== 'user') clean.shift();
  return clean;
}

const OFFICIAL_BUILD_ITEMS = 10;

const SCORE_NOTES = {
  items: 'One point per sentence built correctly. Scored by code. Not a 0 to 5 task.',
  holistic: 'One holistic rating from a descriptor ladder.',
  'gated-sum': 'Trait points add up. Content 0 or Form 0 scores the whole item 0.',
  band: 'Four criteria, each a whole band. Task band is their mean rounded to a half band.',
};

const REPORTING = {
  IELTS: 'Writing band is 0 to 9 in half steps. Task 2 counts twice as much as Task 1.',
  PTE: 'Item scores are trait points. Pearson reports a 10 to 90 Writing score from all items with an unpublished algorithm, so one item cannot be converted.',
  TOEFL: 'Each task is rated 0 to 5. The Writing section is reported on a 1 to 6 band in half steps. The conversion from task ratings to the band is not published.',
  TOEIC: 'Each task is rated on its own small scale. Writing is reported 0 to 200 with an unpublished conversion, so one task cannot be converted.',
};

const GATES = {
  PTE: (task, track) => (track.id === 'academic' && task.kind === 'essay'
    ? 'Form gate: 200 to 300 words is full Form credit, 120 to 199 or 301 to 380 is partial, under 120 or over 380 words scores 0 for Form, and a draft in all capitals or with no punctuation scores 0 for Form. Form 0 or Content 0 makes the whole item 0.'
    : 'Form 0 or Content 0 makes the whole item 0.'),
};

function rulesFor(active) {
  const mode = normalizeMode(active.exam || active.mode);
  const config = getExamConfig(mode);
  const task = getTaskConfig(mode, active.task || active.part, active.track);
  const track = getTrack(mode, active.track);
  const scale = scaleFor(mode, task.id, track.id);
  const items = task.scoring === 'items';
  return {
    exam: config.label,
    track: track.label || track.id,
    task: task.label || task.promptLabel,
    recommendedWords: task.recommendedWords,
    minWords: task.minWords || null,
    maxWords: task.maxWords || null,
    minutes: task.timeMinutes || null,
    scoring: task.scoring,
    scoreNote: SCORE_NOTES[task.scoring] || undefined,
    reporting: REPORTING[mode],
    gates: GATES[mode]?.(task, track),
    scoreScale: items ? { min: 0, max: OFFICIAL_BUILD_ITEMS, precision: 0 } : scale,
    criteria: items
      ? [`Sentences built correctly: 0 to ${OFFICIAL_BUILD_ITEMS} on the real test. This desk's practice set has ${scale.max}.`]
      : getTraits(mode, task.id, track.id).map((trait) => `${trait.label || trait.key}: 0 to ${trait.max}`),
    note: task.note || undefined,
  };
}

function toolList() {
  const target = {
    exam: { type: 'string', description: 'IELTS, PTE, TOEFL or TOEIC. Defaults to the active exam.' },
    task: { type: 'string', description: 'Task id. Defaults to the active task.' },
    track: { type: 'string', description: 'Track id such as academic, general, core. Defaults to the active track.' },
  };
  return [
    {
      name: 'get_exam_rules',
      description: 'Published length, timing and score scale. Omit task to get every task of the exam in one call. Use before quoting any limit.',
      parameters: { type: 'object', properties: target },
    },
    {
      name: 'lookup_rubric',
      description: 'The official scoring descriptors, in short form, for a writing task.',
      parameters: { type: 'object', properties: target },
    },
    {
      name: 'count_words',
      description: 'Exact word count of a draft. Never count words yourself.',
      parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    },
    {
      name: 'check_draft',
      description: 'Measure a draft against the active task limits: words, sentences, length verdict and form gates.',
      parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    },
    {
      name: 'get_score_snapshot',
      description: 'The scores and priorities from the latest evaluation on screen.',
      parameters: { type: 'object', properties: {} },
    },
    {
      name: 'recall_learner_history',
      description: 'Past attempts and remembered facts about this learner.',
      parameters: { type: 'object', properties: {} },
    },
    {
      name: 'remember_fact',
      description: 'Store one durable, useful fact about the learner. No personal or sensitive data.',
      parameters: {
        type: 'object',
        properties: {
          kind: { type: 'string', description: `One of ${FACT_KINDS.join(', ')}.` },
          fact: { type: 'string', description: 'One short sentence.' },
        },
        required: ['kind', 'fact'],
      },
    },
  ];
}

// Models pass a task label as often as an id. Accept both.
function resolveTarget(active, args) {
  const mode = normalizeMode(args.exam || active.exam);
  const trackConfig = getTrack(mode, args.track || active.track);
  const wanted = String(args.task || '').trim().toLowerCase();
  const tasks = Object.values(trackConfig.tasks);
  const hit = wanted
    ? tasks.find((task) => [task.id, task.label, task.promptLabel].some((value) => String(value || '').toLowerCase() === wanted))
      || tasks.find((task) => [task.label, task.promptLabel].some((value) => String(value || '').toLowerCase().includes(wanted)))
    : null;
  const task = hit || (mode === active.exam ? getTaskConfig(mode, active.task, trackConfig.id) : tasks[0]);
  return { exam: mode, track: trackConfig.id, task: task.id };
}

function makeExecutor({ active, snapshot, learnerId }) {
  let remembered = 0;
  return async function execute(name, args) {
    const where = resolveTarget(active, args);
    if (name === 'get_exam_rules') {
      // No task named: return every task of the exam and track in one answer.
      if (!String(args.task || '').trim()) {
        const trackConfig = getTrack(where.exam, where.track);
        return { tasks: Object.values(trackConfig.tasks).map((task) => rulesFor({ exam: where.exam, track: trackConfig.id, task: task.id })) };
      }
      return rulesFor(where);
    }
    if (name === 'lookup_rubric') {
      const mode = normalizeMode(where.exam);
      return { rubric: String(rubricCard({ mode, part: where.task, track: where.track }) || '').slice(0, 3200) };
    }
    if (name === 'count_words') return { words: getWordCount(String(args.text || '')) };
    if (name === 'check_draft') {
      const mode = normalizeMode(active.exam);
      const measured = measureDraft(mode, active.task, String(args.text || ''), active.track);
      return {
        words: measured.wordCount,
        sentences: measured.sentenceCount,
        belowMinimum: measured.belowMinimum,
        aboveMaximum: measured.aboveMaximum,
        formCap: measured.formCap,
        formReason: measured.formReason || undefined,
        allCaps: measured.allCaps,
      };
    }
    if (name === 'get_score_snapshot') return snapshot || { available: false };
    if (name === 'recall_learner_history') {
      if (!learnerId) return { available: false };
      const [attempts, memories] = await Promise.all([store.recentAttempts(learnerId, 5), store.recallMemories(learnerId, 10)]);
      return { attempts, memories };
    }
    if (name === 'remember_fact') {
      if (!learnerId) return { saved: false, reason: 'no_learner' };
      if (remembered >= MAX_REMEMBER_PER_TURN) return { saved: false, reason: 'limit_per_turn' };
      const kind = FACT_KINDS.includes(args.kind) ? args.kind : 'focus';
      const fact = String(args.fact || '').replace(/\s+/g, ' ').trim().slice(0, 240);
      if (fact.length < 4) return { saved: false, reason: 'empty' };
      remembered += 1;
      await store.remember(learnerId, kind, fact);
      return { saved: true };
    }
    return { error: 'unknown_tool' };
  };
}

async function learnerDigest(learnerId) {
  if (!learnerId) return '';
  const [attempts, memories] = await Promise.all([store.recentAttempts(learnerId, 3), store.recallMemories(learnerId, 6)]);
  const lines = [];
  (memories || []).forEach((item) => lines.push(`- ${item.kind}: ${item.body}`));
  (attempts || []).forEach((item) => lines.push(`- Earlier ${item.exam} task ${item.task}: ${item.score}/${item.scoreMax}`));
  return lines.join('\n').slice(0, 900);
}

// Fold the oldest turns into the rolling summary. Failure keeps the turns, so no memory is lost.
async function compactIfNeeded({ sessionId, turns, summary, client, config, timeoutMs }) {
  const size = turns.reduce((sum, item) => sum + String(item.content || '').length, 0);
  if (turns.length <= COMPACT_AT && size <= CHAR_BUDGET) return { turns, summary, compacted: false };
  const old = turns.slice(0, Math.max(0, turns.length - KEEP_TURNS));
  if (!old.length) return { turns, summary, compacted: false };
  const transcript = old.map((item) => `${item.role}: ${String(item.content).slice(0, 600)}`).join('\n');
  try {
    const result = await client.complete({
      role: 'slm',
      timeoutMs,
      maxTokens: 500,
      temperature: 0.1,
      messages: [
        { role: 'system', content: 'You maintain a short memory of a tutoring chat about English writing exams. Merge the old summary and the new turns into one summary under 140 words. Keep: the learner goal, the exam and task, scores discussed, errors found, advice given, open questions. Drop greetings and repetition. Plain sentences. No headings.' },
        { role: 'user', content: `Old summary:\n${summary || '(none)'}\n\nNew turns:\n${transcript}` },
      ],
    });
    const next = String(result.text || '').trim().slice(0, 1400);
    if (!next) return { turns, summary, compacted: false };
    await store.compactSession(sessionId, next, KEEP_TURNS);
    return { turns: turns.slice(-KEEP_TURNS), summary: next, compacted: true };
  } catch (error) {
    // Bounded anyway: the request keeps only the newest turns that fit the budget.
    return { turns: turns.slice(-KEEP_TURNS), summary, compacted: false };
  }
}

async function runChatTurn(payload = {}, options = {}) {
  const message = String(payload.message || '').trim().slice(0, MAX_MESSAGE);
  if (!message) {
    const error = new Error('Message is required.');
    error.status = 400;
    throw error;
  }
  const config = options.getConfig ? options.getConfig(options) : { timeoutMs: 60000 };
  const client = options.client || getNimPool();
  const learnerId = payload.learnerId || '';
  const sessionId = cleanSessionId(payload.sessionId);
  // Stored under the learner, so one learner can never read or clear another's window.
  const scoped = `${learnerId || 'anon'}:${sessionId}`;
  const evaluation = payload.evaluationContext && typeof payload.evaluationContext === 'object' ? payload.evaluationContext : null;
  const snapshot = compactEvaluation(evaluation);
  const mode = normalizeMode(payload.mode || evaluation?.mode);
  const track = getTrack(mode, payload.track || evaluation?.track).id;
  const part = getTaskConfig(mode, payload.part || evaluation?.part, track).id;
  const active = { exam: mode, track, task: part };

  const stored = await store.loadSession(scoped);
  // The server owns the window. A client-supplied history is used only when the store has nothing.
  const base = stored.turns.length || stored.summary ? stored.turns : (Array.isArray(payload.history) ? payload.history : []);
  const folded = await compactIfNeeded({
    sessionId: scoped,
    turns: base,
    summary: stored.summary,
    client,
    config,
    timeoutMs: config.timeoutMs,
  });
  const history = clipHistory(folded.turns);
  const learnerNotes = await learnerDigest(learnerId);

  const built = prompts.chatAssistant({
    message,
    evaluationContext: snapshot,
    history: [],
    mode,
    part,
    track,
    summary: folded.summary,
    learnerNotes,
  });

  const messages = [
    { role: 'system', content: built.system },
    ...history,
    { role: 'user', content: built.user },
  ];

  let result;
  try {
    result = await runToolLoop({
      pool: client,
      messages,
      tools: toolList(),
      execute: makeExecutor({ active, snapshot, learnerId }),
      role: 'slm',
      timeoutMs: config.timeoutMs,
      maxRounds: MAX_ROUNDS,
      maxTokens: 900,
    });
  } catch (error) {
    return {
      reply: 'The tutor could not reach its model just now. Your session is kept. Try again in a moment.',
      sessionId,
      degraded: true,
      tools: [],
      window: { turns: history.length, compacted: folded.compacted },
    };
  }

  let reply = String(result.text || '').trim();
  let grounded = true;
  const evidence = sourcesFrom(result.transcript || messages);
  const invented = ungroundedNumbers(reply, evidence);
  if (invented.length) {
    // One rewrite with the offending numbers named. If it still invents, the reply is flagged.
    try {
      const again = await client.complete({
        messages: [...(result.transcript || messages), { role: 'assistant', content: reply }, { role: 'user', content: correctionNote(invented) }],
        tools: null,
        role: 'slm',
        timeoutMs: config.timeoutMs,
        maxTokens: 700,
      });
      const fixed = String(again.text || '').trim();
      if (fixed) reply = fixed;
    } catch (error) { /* keep the first draft */ }
    grounded = ungroundedNumbers(reply, evidence).length === 0;
  }
  if (grounded) {
    const traps = knownTraps(reply, active.exam);
    const wrong = traps.length ? traps : await contradictions({ client, reply, facts: evidence, timeoutMs: Math.min(config.timeoutMs, 30000) });
    if (wrong.length) {
      try {
        const again = await client.complete({
          messages: [...(result.transcript || messages), { role: 'assistant', content: reply }, { role: 'user', content: claimNote(wrong) }],
          tools: null,
          role: 'slm',
          timeoutMs: config.timeoutMs,
          maxTokens: 700,
        });
        const fixed = String(again.text || '').trim();
        if (fixed) reply = fixed;
      } catch (error) { /* keep the first draft */ }
    }
    // A rewrite can repeat the mistake. The published fact replaces it.
    reply = repairTraps(reply, active.exam);
  }
  await store.appendTurns(scoped, [
    { role: 'user', content: message },
    { role: 'assistant', content: reply },
  ]);

  return {
    reply,
    sessionId,
    model: result.model,
    keySlot: result.keySlot,
    cachedTokens: result.cachedTokens,
    tools: (result.steps || []).map((step) => ({ tool: step.tool, ok: step.ok })),
    grounded,
    window: { turns: history.length + 2, compacted: folded.compacted, hasSummary: Boolean(folded.summary) },
  };
}

module.exports = {
  CHAR_BUDGET,
  COMPACT_AT,
  KEEP_TURNS,
  clipHistory,
  compactEvaluation,
  compactIfNeeded,
  rulesFor,
  runChatTurn,
  toolList,
};
