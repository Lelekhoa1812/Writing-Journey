#!/usr/bin/env node
// Grader benchmark. Usage:
//   node eval/run.js [--cases ielts-t2,pte-swt] [--retest 2] [--concurrency 4] [--out eval/results/latest.json]
// Needs live model keys in .env. Costs real calls, so it is never part of `npm test`.
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { scoreEssay } = require('../services/orchestrator');
const { CASES } = require('./cases');
const { ladder, pad } = require('./degrade');

function arg(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}

async function pool(tasks, size) {
  const results = new Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < tasks.length) {
      const index = next++;
      results[index] = await tasks[index]().catch((error) => ({ error: error.message }));
    }
  }));
  return results;
}

function spearman(values) {
  // Rank correlation between level order (0 best) and score. 1 means perfectly ordered.
  const n = values.length;
  const levels = values.map((_, index) => -index);
  const rank = (list) => list.map((value) => list.filter((other) => other < value).length + (list.filter((other) => other === value).length - 1) / 2);
  const a = rank(levels);
  const b = rank(values);
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const [ma, mb] = [mean(a), mean(b)];
  const num = a.reduce((sum, value, index) => sum + (value - ma) * (b[index] - mb), 0);
  const den = Math.sqrt(a.reduce((sum, value) => sum + (value - ma) ** 2, 0) * b.reduce((sum, value) => sum + (value - mb) ** 2, 0));
  return den ? num / den : 0;
}

function sd(values) {
  if (values.length < 2) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1));
}

async function main() {
  const wanted = (arg('cases', '') || '').split(',').filter(Boolean);
  const cases = CASES.filter((item) => !wanted.length || wanted.includes(item.id));
  const retest = Number(arg('retest', 2));
  const concurrency = Number(arg('concurrency', 4));
  const jobs = [];
  const squash = (text) => String(text).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const plan = cases.map((base, caseIndex) => {
    const levels = ladder(base.answer);
    const other = CASES.find((item) => item.mode !== base.mode && item.id !== base.id) || CASES[(caseIndex + 1) % CASES.length];
    const variants = [
      ...levels.map((answer, level) => ({ kind: `L${level}`, answer })),
      { kind: 'padded', answer: pad(base.answer) },
      { kind: 'offtopic', answer: other.answer },
      ...Array.from({ length: retest }, (_, index) => ({ kind: `retest${index + 1}`, answer: base.answer })),
    ];
    return { base, variants };
  });
  let offset = 0;
  plan.forEach((entry) => { entry.start = offset; offset += entry.variants.length; });
  plan.forEach(({ base, variants }) => variants.forEach((variant) => {
    jobs.push(() => scoreEssay({ ...base, answer: variant.answer }));
  }));
  console.error(`Running ${jobs.length} scoring calls at concurrency ${concurrency}…`);
  const started = Date.now();
  const raw = await pool(jobs, concurrency);

  const report = [];
  for (const { base, variants, start } of plan) {
    const got = Object.fromEntries(variants.map((variant, index) => [variant.kind, raw[start + index]]));
    const max = got.L0?.scale?.max || 1;
    const norm = (key) => (got[key]?.score != null ? got[key].score / max : null);
    const levels = [0, 1, 2, 3, 4].map((level) => norm(`L${level}`));
    const usable = levels.every((value) => value != null);
    const retests = [norm('L0'), ...Array.from({ length: retest }, (_, index) => norm(`retest${index + 1}`))].filter((value) => value != null);
    const violations = usable ? levels.slice(1).filter((value, index) => value > levels[index] + 1e-9).length : null;
    // Raw fidelity: share of the model's quotes that were verbatim before the validator repaired them.
    let quoted = 0;
    let found = 0;
    variants.forEach((variant) => {
      if (!['L0', 'L1', 'L2', 'padded'].includes(variant.kind)) return;
      const stats = got[variant.kind]?.evidenceStats;
      if (!stats) return;
      quoted += stats.verbatim + stats.snapped + stats.dropped;
      found += stats.verbatim;
    });
    report.push({
      id: base.id,
      evidenceFidelity: quoted ? Number((found / quoted).toFixed(2)) : null,
      max,
      scores: Object.fromEntries(variants.map((variant) => [variant.kind, got[variant.kind]?.score ?? null])),
      criteria: Object.fromEntries(variants.filter((v) => ['L0', 'L2', 'L4', 'offtopic'].includes(v.kind)).map((v) => [v.kind, got[v.kind]?.flat ? Object.fromEntries(Object.entries(got[v.kind].flat).filter(([key]) => !key.endsWith('_reason'))) : null])),
      monotoneViolations: violations,
      spearman: usable ? Number(spearman(levels).toFixed(2)) : null,
      spread: usable ? Number((levels[0] - levels[4]).toFixed(2)) : null,
      paddedDelta: norm('padded') != null && norm('L0') != null ? Number((norm('padded') - norm('L0')).toFixed(2)) : null,
      offtopicGap: norm('offtopic') != null && norm('L0') != null ? Number((norm('L0') - norm('offtopic')).toFixed(2)) : null,
      retestSd: Number(sd(retests).toFixed(3)),
      failed: variants.filter((variant) => !got[variant.kind] || got[variant.kind].error || got[variant.kind].ok === false).map((variant) => variant.kind),
    });
  }
  const summary = {
    at: new Date().toISOString(),
    seconds: Math.round((Date.now() - started) / 1000),
    cases: report,
    totals: {
      monotoneViolations: report.reduce((sum, item) => sum + (item.monotoneViolations || 0), 0),
      meanSpearman: Number((report.reduce((sum, item) => sum + (item.spearman || 0), 0) / report.length).toFixed(2)),
      meanSpread: Number((report.reduce((sum, item) => sum + (item.spread || 0), 0) / report.length).toFixed(2)),
      paddingRewarded: report.filter((item) => (item.paddedDelta || 0) > 0.05).length,
      offtopicNotPunished: report.filter((item) => (item.offtopicGap || 0) < 0.2).length,
      meanRetestSd: Number((report.reduce((sum, item) => sum + item.retestSd, 0) / report.length).toFixed(3)),
      meanEvidenceFidelity: Number((report.reduce((sum, item) => sum + (item.evidenceFidelity || 0), 0) / report.length).toFixed(2)),
      failedCalls: report.reduce((sum, item) => sum + item.failed.length, 0),
    },
  };
  const out = arg('out', path.join(__dirname, 'results', 'latest.json'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary.totals, null, 2));
  report.forEach((item) => console.log(item.id.padEnd(17), 'L0-4', Object.entries(item.scores).filter(([k]) => /^L/.test(k)).map(([, v]) => v).join(' '), '| pad', item.scores.padded, '| off', item.scores.offtopic, '| sd', item.retestSd, '| viol', item.monotoneViolations, '| quotes', item.evidenceFidelity, item.failed.length ? `| FAILED ${item.failed}` : ''));
  process.exit(0);
}

main();
