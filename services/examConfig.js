// One registry for every exam the desk supports.
// Facts here come from the research notes in research_notes/TOEFL TOEIC IELTS PTE writing scoring/.
// Each exam has tracks (IELTS Academic vs General Training, PTE Academic vs Core). Each track has
// tasks. A task declares its traits, its scoring type, and its length and timing rules, so the
// prompts, validators, scorer and UI all read the same facts.
//
// Scoring types
//   band      IELTS. Four criteria judged as whole bands 0-9; the task band is their mean, rounded to the nearest half band.
//   gated-sum PTE. Integer trait points that sum to the item total. Content 0 or Form 0 removes every other trait.
//   holistic  TOEFL Email and Academic Discussion (0-5), TOEIC items (0-3, 0-4, 0-5). One score from a descriptor ladder.
//   items     TOEFL Build a Sentence. One point per correctly built sentence, scored by code, not by a model.

const MODE_IELTS = 'IELTS';
const MODE_PTE = 'PTE';
const MODE_TOEFL = 'TOEFL';
const MODE_TOEIC = 'TOEIC';
const MODES = [MODE_IELTS, MODE_PTE, MODE_TOEFL, MODE_TOEIC];

const IELTS_CRITERIA = ['TR', 'CC', 'LR', 'GR'];

function ieltsTraits(firstLabel) {
  return [
    { key: 'TR', max: 9, label: firstLabel },
    { key: 'CC', max: 9, label: 'Coherence and cohesion' },
    { key: 'LR', max: 9, label: 'Lexical resource' },
    { key: 'GR', max: 9, label: 'Grammatical range and accuracy' },
  ];
}

const PTE_SWT_TRAITS = [
  { key: 'Content', max: 4, label: 'Content' },
  { key: 'Form', max: 1, label: 'Form' },
  { key: 'Grammar', max: 2, label: 'Grammar' },
  { key: 'Vocabulary', max: 2, label: 'Vocabulary' },
];
const PTE_ESSAY_TRAITS = [
  { key: 'Content', max: 6, label: 'Content' },
  { key: 'Form', max: 2, label: 'Form' },
  { key: 'Development', max: 6, label: 'Development, structure and coherence' },
  { key: 'Grammar', max: 2, label: 'Grammar' },
  { key: 'LinguisticRange', max: 6, label: 'General linguistic range' },
  { key: 'Vocabulary', max: 2, label: 'Vocabulary range' },
  { key: 'Spelling', max: 2, label: 'Spelling' },
];
const PTE_CORE_SWT_TRAITS = [
  { key: 'Content', max: 2, label: 'Content' },
  { key: 'Form', max: 2, label: 'Form' },
  { key: 'Grammar', max: 2, label: 'Grammar' },
  { key: 'Vocabulary', max: 2, label: 'Vocabulary' },
];
const PTE_EMAIL_TRAITS = [
  { key: 'Content', max: 3, label: 'Content' },
  { key: 'EmailConventions', max: 2, label: 'Email conventions' },
  { key: 'Form', max: 2, label: 'Form' },
  { key: 'Organisation', max: 2, label: 'Organisation' },
  { key: 'Vocabulary', max: 2, label: 'Vocabulary' },
  { key: 'Grammar', max: 2, label: 'Grammar' },
  { key: 'Spelling', max: 2, label: 'Spelling' },
];

function holistic(max, label = 'Task score') {
  return [{ key: 'Score', max, label }];
}

const EXAMS = {
  [MODE_IELTS]: {
    mode: MODE_IELTS,
    label: 'IELTS',
    fullName: 'IELTS Writing',
    targetLabel: 'Target band',
    targetValues: ['4.5', '5.0', '5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5', '9.0'],
    defaultTarget: '7.0',
    scoreLabel: 'Practice band',
    scoreScale: { min: 0, max: 9, precision: 1 },
    defaultTrack: 'academic',
    tracks: {
      academic: {
        id: 'academic',
        label: 'Academic',
        tasks: {
          1: {
            id: '1',
            label: 'Task 1',
            name: 'Visual report',
            promptLabel: 'IELTS Academic Writing Task 1',
            kind: 'report',
            scoring: 'band',
            traits: ieltsTraits('Task achievement'),
            minWords: 150,
            recommendedWords: 'at least 150 words',
            timeMinutes: 20,
            needsVisual: true,
            weight: 1,
          },
          2: {
            id: '2',
            label: 'Task 2',
            name: 'Essay',
            promptLabel: 'IELTS Academic Writing Task 2',
            kind: 'essay',
            scoring: 'band',
            traits: ieltsTraits('Task response'),
            minWords: 250,
            recommendedWords: 'at least 250 words',
            timeMinutes: 40,
            weight: 2,
          },
        },
      },
      general: {
        id: 'general',
        label: 'General Training',
        tasks: {
          1: {
            id: '1',
            label: 'Task 1',
            name: 'Letter',
            promptLabel: 'IELTS General Training Writing Task 1',
            kind: 'letter',
            scoring: 'band',
            traits: ieltsTraits('Task achievement'),
            minWords: 150,
            recommendedWords: 'at least 150 words',
            timeMinutes: 20,
            weight: 1,
          },
          2: {
            id: '2',
            label: 'Task 2',
            name: 'Essay',
            promptLabel: 'IELTS General Training Writing Task 2',
            kind: 'essay',
            scoring: 'band',
            traits: ieltsTraits('Task response'),
            minWords: 250,
            recommendedWords: 'at least 250 words',
            timeMinutes: 40,
            weight: 2,
          },
        },
      },
    },
  },

  [MODE_PTE]: {
    mode: MODE_PTE,
    label: 'PTE',
    fullName: 'PTE Writing',
    targetLabel: 'Score-report goal',
    targetValues: ['10', '20', '30', '36', '42', '50', '58', '65', '73', '79', '84', '90'],
    defaultTarget: '65',
    scoreLabel: 'Item points',
    scoreScale: { min: 0, max: 26, precision: 0 },
    defaultTrack: 'academic',
    tracks: {
      academic: {
        id: 'academic',
        label: 'Academic',
        tasks: {
          1: {
            id: '1',
            label: 'Summarize Written Text',
            name: 'One-sentence summary',
            promptLabel: 'PTE Academic Summarize Written Text',
            kind: 'summary',
            scoring: 'gated-sum',
            traits: PTE_SWT_TRAITS,
            itemMax: 9,
            minWords: 5,
            maxWords: 75,
            oneSentence: true,
            recommendedWords: '5-75 words in one sentence',
            timeMinutes: 10,
            form: { full: [5, 75], zeroBelow: 5, zeroAbove: 75, requireOneSentence: true },
          },
          2: {
            id: '2',
            label: 'Write Essay',
            name: 'Essay',
            promptLabel: 'PTE Academic Write Essay',
            kind: 'essay',
            scoring: 'gated-sum',
            traits: PTE_ESSAY_TRAITS,
            itemMax: 26,
            minWords: 200,
            maxWords: 300,
            recommendedWords: '200-300 words for full Form credit',
            timeMinutes: 20,
            form: { full: [200, 300], partial: [[120, 199], [301, 380]], zeroBelow: 120, zeroAbove: 380 },
          },
        },
      },
      core: {
        id: 'core',
        label: 'Core',
        tasks: {
          1: {
            id: '1',
            label: 'Summarize Written Text',
            name: 'Short summary',
            promptLabel: 'PTE Core Summarize Written Text',
            kind: 'summary',
            scoring: 'gated-sum',
            traits: PTE_CORE_SWT_TRAITS,
            itemMax: 8,
            minWords: 25,
            maxWords: 50,
            oneSentence: false,
            recommendedWords: '25-50 words',
            timeMinutes: 10,
            form: { full: [25, 50], partial: [[5, 24], [51, 60]], zeroBelow: 5, zeroAbove: 60 },
          },
          2: {
            id: '2',
            label: 'Write Email',
            name: 'Email',
            promptLabel: 'PTE Core Write Email',
            kind: 'email',
            scoring: 'gated-sum',
            traits: PTE_EMAIL_TRAITS,
            itemMax: 15,
            minWords: 50,
            maxWords: 120,
            recommendedWords: '50-120 words',
            timeMinutes: 9,
            form: { full: [50, 120], partial: [[30, 49], [121, 140]], zeroBelow: 30, zeroAbove: 140 },
          },
        },
      },
    },
  },

  [MODE_TOEFL]: {
    mode: MODE_TOEFL,
    label: 'TOEFL',
    fullName: 'TOEFL iBT Writing (2026 format)',
    targetLabel: 'Target band',
    targetValues: ['3.0', '3.5', '4.0', '4.5', '5.0', '5.5', '6.0'],
    defaultTarget: '5.0',
    scoreLabel: 'Task score',
    scoreScale: { min: 0, max: 5, precision: 0 },
    defaultTrack: 'ibt',
    tracks: {
      ibt: {
        id: 'ibt',
        label: 'iBT 2026',
        tasks: {
          1: {
            id: '1',
            label: 'Build a Sentence',
            name: 'Build a Sentence',
            promptLabel: 'TOEFL Build a Sentence',
            kind: 'build',
            scoring: 'items',
            traits: [{ key: 'Items', max: 5, label: 'Sentences built correctly' }],
            itemMax: 5,
            practiceItems: 5,
            input: 'tiles',
            minWords: 0,
            recommendedWords: 'arrange the tiles into one grammatical reply',
            // ETS publishes no Build a Sentence time. 6 minutes is 23 - 7 - 10 (Inferred).
            timeMinutes: 6,
            timeInferred: true,
          },
          2: {
            id: '2',
            label: 'Write an Email',
            name: 'Email',
            promptLabel: 'TOEFL Write an Email',
            kind: 'email',
            scoring: 'holistic',
            traits: holistic(5),
            itemMax: 5,
            minWords: 0,
            recommendedWords: 'write as much as you can, in complete sentences',
            timeMinutes: 7,
            goals: 3,
          },
          3: {
            id: '3',
            label: 'Academic Discussion',
            name: 'Write for an Academic Discussion',
            promptLabel: 'TOEFL Write for an Academic Discussion',
            kind: 'discussion',
            scoring: 'holistic',
            traits: holistic(5),
            itemMax: 5,
            minWords: 100,
            recommendedWords: 'at least 100 words',
            timeMinutes: 10,
          },
        },
      },
    },
  },

  [MODE_TOEIC]: {
    mode: MODE_TOEIC,
    label: 'TOEIC',
    fullName: 'TOEIC Writing',
    targetLabel: 'Target writing score',
    targetValues: ['70', '90', '110', '130', '150', '170', '200'],
    defaultTarget: '150',
    scoreLabel: 'Task score',
    scoreScale: { min: 0, max: 5, precision: 0 },
    defaultTrack: 'writing',
    tracks: {
      writing: {
        id: 'writing',
        label: 'Writing',
        tasks: {
          1: {
            id: '1',
            label: 'Q1-5 Picture sentence',
            name: 'Write a sentence based on a picture',
            promptLabel: 'TOEIC Writing Questions 1-5: Write a sentence based on a picture',
            kind: 'picture',
            scoring: 'holistic',
            traits: holistic(3),
            itemMax: 3,
            minWords: 0,
            oneSentence: true,
            recommendedWords: 'one sentence using both words',
            // ETS gives 8 minutes for all five items together.
            timeMinutes: 8,
            blockMinutes: 8,
            blockItems: 5,
          },
          2: {
            id: '2',
            label: 'Q6-7 Email reply',
            name: 'Respond to a written request',
            promptLabel: 'TOEIC Writing Questions 6-7: Respond to a written request',
            kind: 'email',
            scoring: 'holistic',
            traits: holistic(4),
            itemMax: 4,
            minWords: 0,
            recommendedWords: 'several sentences covering every request',
            timeMinutes: 10,
          },
          3: {
            id: '3',
            label: 'Q8 Opinion essay',
            name: 'Write an opinion essay',
            promptLabel: 'TOEIC Writing Question 8: Write an opinion essay',
            kind: 'essay',
            scoring: 'holistic',
            traits: holistic(5),
            itemMax: 5,
            // ETS: "Typically, an effective essay will contain a minimum of 300 words." Guidance, not a scoring rule.
            minWords: 300,
            softMinimum: true,
            recommendedWords: 'typically at least 300 words',
            timeMinutes: 30,
          },
        },
      },
    },
  },
};

function normalizeMode(mode) {
  const normalized = String(mode || '').trim().toUpperCase();
  return MODES.includes(normalized) ? normalized : MODE_IELTS;
}

function getExamConfig(mode) {
  return EXAMS[normalizeMode(mode)];
}

function getTrack(mode, track) {
  const exam = getExamConfig(mode);
  return exam.tracks[String(track || '').toLowerCase()] || exam.tracks[exam.defaultTrack];
}

function getTaskConfig(mode, part, track) {
  const trackConfig = getTrack(mode, track);
  const keys = Object.keys(trackConfig.tasks);
  return trackConfig.tasks[String(part || '')] || trackConfig.tasks[keys[keys.length - 1]];
}

function getTraits(mode, part, track) {
  return getTaskConfig(mode, part, track).traits;
}

function traitMax(traits) {
  return traits.reduce((sum, trait) => sum + trait.max, 0);
}

function scaleFor(mode, part, track) {
  const exam = getExamConfig(mode);
  const task = getTaskConfig(mode, part, track);
  if (task.scoring === 'band') return exam.scoreScale;
  return { min: 0, max: task.itemMax || traitMax(task.traits), precision: 0 };
}

// What the browser needs. No rubric text and no secrets.
function publicCatalog() {
  return Object.fromEntries(MODES.map((mode) => {
    const exam = EXAMS[mode];
    return [mode, {
      mode,
      label: exam.label,
      fullName: exam.fullName,
      targetLabel: exam.targetLabel,
      targetValues: exam.targetValues,
      defaultTarget: exam.defaultTarget,
      scoreLabel: exam.scoreLabel,
      scoreScale: exam.scoreScale,
      defaultTrack: exam.defaultTrack,
      tracks: Object.fromEntries(Object.entries(exam.tracks).map(([key, track]) => [key, {
        id: track.id,
        label: track.label,
        tasks: Object.fromEntries(Object.entries(track.tasks).map(([taskKey, task]) => [taskKey, {
          id: task.id,
          label: task.label,
          name: task.name,
          kind: task.kind,
          scoring: task.scoring,
          traits: task.traits,
          itemMax: task.itemMax || null,
          minWords: task.minWords || 0,
          maxWords: task.maxWords || null,
          softMinimum: Boolean(task.softMinimum),
          oneSentence: Boolean(task.oneSentence),
          recommendedWords: task.recommendedWords,
          timeMinutes: task.timeMinutes,
          timeInferred: Boolean(task.timeInferred),
          needsVisual: Boolean(task.needsVisual),
          input: task.input || 'text',
          practiceItems: task.practiceItems || null,
        }])),
      }])),
    }];
  }));
}

module.exports = {
  EXAMS,
  IELTS_CRITERIA,
  MODES,
  MODE_IELTS,
  MODE_PTE,
  MODE_TOEFL,
  MODE_TOEIC,
  getExamConfig,
  getTaskConfig,
  getTrack,
  getTraits,
  normalizeMode,
  publicCatalog,
  scaleFor,
  traitMax,
};
