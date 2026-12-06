#!/usr/bin/env node
// Absolute-calibration benchmark against the ELLIPSE corpus (Crossley et al. 2023, CC BY 4.0).
// Human raters scored each essay 1 to 5 in half steps. The grader scores the same essays on its
// TOEFL Academic Discussion rubric, and we measure agreement.
//   node eval/ellipse.js [--per 12] [--concurrency 5] [--seed 11] [--out eval/results/ellipse.json]
// Data: eval/data/ellipse/train.csv (not committed). Citation: Crossley, S. A., Tian, Y., Baffour, P.,
// Franklin, A., Kim, Y., Morris, W., Benner, B., Picou, A., & Boser, U. (2023). IJLCR 9(2), 248-269.
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { scoreEssay } = require('../services/orchestrator');
const { prng } = require('./degrade');

function arg(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}

// Minimal RFC 4180 parser. Quoted fields may hold commas, quotes and newlines.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; } else if (ch === '"') quoted = false; else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.length > 1) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const head = rows.shift();
  return rows.map((cells) => Object.fromEntries(head.map((name, index) => [name, cells[index]])));
}

function rank(values) {
  return values.map((value) => values.filter((other) => other < value).length + (values.filter((other) => other === value).length - 1) / 2);
}

function pearson(a, b) {
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const [ma, mb] = [mean(a), mean(b)];
  const num = a.reduce((sum, value, index) => sum + (value - ma) * (b[index] - mb), 0);
  const den = Math.sqrt(a.reduce((sum, value) => sum + (value - ma) ** 2, 0) * b.reduce((sum, value) => sum + (value - mb) ** 2, 0));
  return den ? num / den : 0;
}

// Quadratic weighted kappa over integer labels lo..hi.
function qwk(human, model, lo, hi) {
  const n = hi - lo + 1;
  const observed = Array.from({ length: n }, () => new Array(n).fill(0));
  human.forEach((value, index) => { observed[value - lo][model[index] - lo] += 1; });
  const hist = (list) => Array.from({ length: n }, (_, k) => list.filter((value) => value - lo === k).length);
  const [hh, hm] = [hist(human), hist(model)];
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      const weight = ((i - j) ** 2) / ((n - 1) ** 2);
      num += weight * observed[i][j];
      den += weight * ((hh[i] * hm[j]) / human.length);
    }
  }
  return den ? 1 - num / den : 0;
}

async function pool(tasks, size) {
  const out = new Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < tasks.length) { const i = next++; out[i] = await tasks[i]().catch((error) => ({ error: error.message })); }
  }));
  return out;
}

async function main() {
  const file = path.join(__dirname, 'data', 'ellipse', 'train.csv');
  if (!fs.existsSync(file)) { console.error(`Missing ${file}. See the header of this file.`); process.exit(1); }
  const rows = parseCsv(fs.readFileSync(file, 'utf8')).filter((row) => row.full_text && Number(row.Overall) >= 1);
  const per = Number(arg('per', 12));
  const rand = prng(Number(arg('seed', 11)));
  // Stratify on the rounded human score so every level is represented, then shuffle within it.
  const buckets = new Map();
  rows.forEach((row) => {
    const key = Math.round(Number(row.Overall));
    const words = row.full_text.trim().split(/\s+/).length;
    if (words < 40 || words > 450) return;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(row);
  });
  const sample = [];
  [...buckets.entries()].sort((a, b) => a[0] - b[0]).forEach(([, list]) => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
    sample.push(...copy.slice(0, per));
  });
  console.error(`Scoring ${sample.length} essays (${[...buckets.keys()].sort().map((key) => `${key}:${Math.min(per, buckets.get(key).length)}`).join(' ')})…`);
  const EXAMS = {
    TOEFL: { mode: 'TOEFL', track: 'ibt', part: '3', targetScore: '5', lead: 'Write a post responding to the discussion prompt.' },
    TOEIC: { mode: 'TOEIC', track: 'writing', part: '3', targetScore: '5', lead: 'Do you agree or disagree with the following statement? Support your opinion with reasons and examples.' },
    IELTS: { mode: 'IELTS', track: 'academic', part: '2', targetScore: '7.0', lead: 'Write an essay responding to the prompt.' },
  };
  const exam = EXAMS[String(arg('exam', 'TOEFL')).toUpperCase()] || EXAMS.TOEFL;
  // Optional anchors: one human-rated exemplar per level 2 to 5, drawn from essays NOT in the sample,
  // so the anchored run is measured on the same held-out essays as the unanchored run.
  let anchors = '';
  if (arg('anchors', '0') === '1') {
    const used = new Set(sample.map((row) => row.text_id_kaggle));
    const words = (row) => row.full_text.trim().split(/\s+/).length;
    const spare = rows.filter((row) => !used.has(row.text_id_kaggle) && words(row) >= 150 && words(row) <= 350);
    anchors = [2, 3, 4, 5].map((level) => {
      const list = spare.filter((row) => Number(row.Overall) === level);
      return list.length ? list[Math.floor(rand() * list.length)] : null;
    }).filter(Boolean).map((row) => `Human score ${Number(row.Overall)} of 5: "${row.full_text.trim().split(/\s+/).slice(0, 180).join(' ')}"`).join('\n');
  }
  const raw = await pool(sample.map((row) => () => scoreEssay({
    mode: exam.mode, track: exam.track, part: exam.part, targetScore: exam.targetScore,
    question: `${exam.lead} Prompt given to the writer: ${String(row.prompt || '').slice(0, 600)}`,
    answer: row.full_text,
  }, { anchors })), Number(arg('concurrency', 5)));

  const pairs = sample.map((row, index) => ({ id: row.text_id_kaggle, human: Number(row.Overall), model: raw[index]?.score, words: row.num_words, ok: raw[index]?.ok !== false && raw[index]?.score != null })).filter((pair) => pair.ok);
  const human = pairs.map((pair) => pair.human);
  const model = pairs.map((pair) => pair.model);
  // The model scores 0 to 5. Human 1 to 5. Round both to integers and clamp model 0 to 1 for the kappa.
  const hInt = human.map((value) => Math.round(value));
  const mInt = model.map((value) => Math.max(1, Math.round(value)));
  // Offset is partly rubric difference, so also report error after the best linear map of model onto human.
  const meanOf = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const [mh, mm] = [meanOf(human), meanOf(model)];
  const slope = model.reduce((sum, value, index) => sum + (value - mm) * (human[index] - mh), 0) / (model.reduce((sum, value) => sum + (value - mm) ** 2, 0) || 1);
  const fitMae = meanOf(model.map((value, index) => Math.abs(mh + slope * (value - mm) - human[index])));
  const top = pairs.filter((pair) => pair.human >= 4.5).map((pair) => pair.model);
  const low = pairs.filter((pair) => pair.human <= 3).map((pair) => pair.model);
  const summary = {
    at: new Date().toISOString(),
    exam: String(arg('exam', 'TOEFL')).toUpperCase(),
    anchored: Boolean(anchors),
    n: pairs.length,
    fitMae: Number(fitMae.toFixed(3)),
    topSeparation: top.length && low.length ? Number((meanOf(top) - meanOf(low)).toFixed(2)) : null,
    failed: sample.length - pairs.length,
    spearman: Number(pearson(rank(human), rank(model)).toFixed(3)),
    pearson: Number(pearson(human, model).toFixed(3)),
    qwk: Number(qwk(hInt, mInt, 1, 5).toFixed(3)),
    exact: Number((hInt.filter((value, index) => value === mInt[index]).length / pairs.length).toFixed(3)),
    adjacent: Number((hInt.filter((value, index) => Math.abs(value - mInt[index]) <= 1).length / pairs.length).toFixed(3)),
    meanSigned: Number((model.reduce((sum, value, index) => sum + (value - human[index]), 0) / pairs.length).toFixed(2)),
    byHuman: Object.fromEntries([1, 2, 3, 4, 5].map((level) => {
      const set = pairs.filter((pair) => Math.round(pair.human) === level);
      return [level, set.length ? { n: set.length, meanModel: Number((set.reduce((sum, pair) => sum + pair.model, 0) / set.length).toFixed(2)) } : null];
    })),
    pairs,
  };
  const out = arg('out', path.join(__dirname, 'results', 'ellipse.json'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(summary, null, 2));
  const { pairs: _drop, ...print } = summary;
  console.log(JSON.stringify(print, null, 2));
  process.exit(0);
}

main();
