// Turns a marked report into an ordered list of blocks for the PDF renderer. Pure: no DOM, no jsPDF,
// so the section logic is unit tested. Every learner-facing string passes through sanitizeText.
import { PDF_COPY } from './pdfCopy.js';
import { plainCorrection, sanitizeText } from './pdfText.js';

const L = PDF_COPY.labels;
const arr = (value) => (Array.isArray(value) ? value : []);
const text = (value) => String(value ?? '').trim();

function criteriaRows(report) {
  const traits = arr(report.traits);
  if (traits.length) return traits.map((trait) => ({ key: trait.key, ...trait, ...(report.criteria?.[trait.key] || {}) }));
  return Object.entries(report.criteria || {}).map(([key, value]) => ({ key, ...value }));
}

export function formatScore(report) {
  const precision = report?.scoreScale?.precision ?? 0;
  return Number(report?.score ?? 0).toFixed(precision);
}

export function buildPdfDocument(report = {}, meta = {}) {
  let replaced = 0;
  const clean = (value) => {
    const result = sanitizeText(value);
    replaced += result.replaced;
    return result.text;
  };
  const scale = report.scoreScale || {};
  const max = scale.max || 9;
  const criteria = criteriaRows(report);
  const blocks = [];
  const add = (block) => blocks.push(block);
  const para = (value, style = 'body') => { const t = clean(text(value)); if (t) add({ type: 'paragraph', text: t, style }); };
  const section = (title) => add({ type: 'section', text: title });
  const labelled = (label, value) => { const t = clean(text(value)); if (t) add({ type: 'labelled', label, text: t }); };

  add({
    type: 'header',
    product: PDF_COPY.product,
    kicker: PDF_COPY.headerKicker,
    title: clean(`${report.mode || ''}${report.taskLabel ? ` · ${report.taskLabel}` : ''}`),
    meta: [
      [L.exam, clean(report.mode || '')],
      [L.task, clean(report.taskLabel || '')],
      [L.date, clean(meta.date || '')],
      [L.words, report.wordCount ? String(report.wordCount) : ''],
      [L.timeLimit, meta.timeLimit ? clean(meta.timeLimit) : ''],
    ].filter(([, value]) => value),
  });

  add({
    type: 'score',
    label: L.overall,
    score: formatScore(report),
    max,
    notice: clean(report.scoreNotice || PDF_COPY.notice),
  });

  add({
    type: 'table',
    columns: [L.criterion, L.score, L.scale],
    rows: criteria.map((item) => ({
      cells: [clean(item.label || item.key || ''), `${item.score ?? 0} / ${item.max ?? max}`],
      score: Number(item.score) || 0,
      max: Number(item.max) || max,
    })),
  });

  if (criteria.length) {
    section(L.reasons);
    for (const item of criteria) {
      add({ type: 'subhead', text: `${clean(item.label || item.key || '')}  ${item.score ?? 0} / ${item.max ?? max}` });
      para(item.reason, 'body');
      const evidence = arr(item.evidence).map((quote) => clean(String(quote).replace(/^[\s"'“‘]+|[\s"'”’]+$/g, '')).trim()).filter(Boolean);
      if (evidence.length) {
        add({ type: 'caption', text: L.evidence });
        for (const quote of evidence) add({ type: 'quote', text: `“${quote}”` });
      }
      labelled(L.next, item.nextStep);
    }
  }

  if (report.overview || arr(report.targetBandGap).length || arr(report.topPriorities).length || report.encouragement) {
    section(L.overview);
    para(report.overview);
    if (arr(report.targetBandGap).length) labelled(L.targetGap, arr(report.targetBandGap).join('; '));
    arr(report.topPriorities).forEach((item, index) => add({ type: 'numbered', index: index + 1, text: clean(text(item)) }));
    para(report.encouragement, 'muted');
  }

  if (arr(report.buildResults).length) {
    section(L.sentences);
    for (const row of report.buildResults) {
      add({ type: 'subhead', text: `Item ${row.item} · ${row.correct ? L.itemCorrect : L.itemNotYet}` });
      labelled('', row.context);
      if (!row.correct) add({ type: 'pair', was: clean(text(row.attemptSentence)), now: clean(text(row.keySentence)) });
      else labelled('', row.keySentence);
      labelled('', row.why);
    }
  }

  if (arr(report.diagnostics).length || arr(report.ideaInsights).length || arr(report.cohesionMap).length) {
    section(L.diagnosis);
    for (const row of arr(report.diagnostics)) {
      add({ type: 'subhead', text: clean(`${text(row.issue)}${row.criterion ? `  (${text(row.criterion)})` : ''}`) });
      labelled(L.cause, row.rootCause);
      labelled(L.cost, row.whyItMatters);
      labelled(L.fix, row.fixStrategy);
    }
    if (arr(report.ideaInsights).length) {
      add({ type: 'caption', text: L.ideas });
      for (const row of report.ideaInsights) {
        add({ type: 'pair', was: clean(text(row.originalIdea)), now: clean(text(row.deeperAlternative)) });
        para(row.problem, 'muted');
      }
    }
    if (arr(report.cohesionMap).length) {
      add({ type: 'caption', text: L.flow });
      for (const row of report.cohesionMap) {
        labelled(`${String(row.step ?? '').padStart(2, '0')}`, `${text(row.role)}. ${text(row.linkQuality)}${row.linkQuality ? '. ' : ''}${text(row.improvement)}`);
      }
    }
  }

  if (arr(report.sentenceInsights).length) {
    section(L.clinic);
    for (const row of report.sentenceInsights) {
      add({ type: 'subhead', text: clean(`Sentence ${text(row.sentenceNumber)} · ${text(row.issueType)}`) });
      add({ type: 'pair', was: clean(text(row.original)), now: clean(text(row.revised)) });
      para(`${text(row.whyWrong)} ${text(row.principle)}`.trim(), 'muted');
    }
  }

  if (arr(report.vocabularyUpgrades).length || arr(report.grammarPatterns).length) {
    section(L.vocabulary);
    for (const row of arr(report.vocabularyUpgrades)) {
      add({ type: 'pair', was: clean(text(row.original)), now: clean(text(row.upgrade)) });
      para(row.reason, 'muted');
    }
    for (const row of arr(report.grammarPatterns)) {
      add({ type: 'subhead', text: clean(text(row.pattern)) });
      para(row.problem, 'muted');
      para(row.exampleFix, 'body');
    }
  }

  if (report.correction) {
    section(L.correction);
    para(plainCorrection(report.correction));
    arr(report.correctionNotes).forEach((note) => add({ type: 'bullet', text: clean(text(note)) }));
  }

  if (report.modelAnswer) {
    section(L.model);
    para(report.modelAnswer);
    arr(report.modelAnswerNotes).forEach((note) => add({ type: 'bullet', text: clean(text(note)) }));
  }

  if (arr(report.practicePlan).length) {
    section(L.plan);
    for (const [index, row] of report.practicePlan.entries()) {
      add({ type: 'subhead', text: clean(`${String(row.priority || index + 1).padStart(2, '0')} · ${text(row.focus)}`) });
      para(row.drill);
      labelled(L.doneWhen, row.successSignal);
    }
  }

  if (meta.answer && text(meta.answer)) {
    section(L.yourAnswer);
    para(meta.answer, 'body');
  }

  return { blocks, replaced };
}
