#!/usr/bin/env node
// Question benchmark. Usage: node eval/questions.js [--k 4] [--tasks IELTS:academic:2,PTE:academic:1] [--concurrency 4]
// Generates k items per task with no memory of earlier ones, then measures how often the model
// failed (stock fallback), how alike the items are (3-gram Jaccard), and which topic words dominate.
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { generateQuestion } = require('../services/orchestrator');
const { publicCatalog } = require('../services/examConfig');

function arg(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}

function grams(text, n = 3) {
  const words = String(text).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
  const out = new Set();
  for (let i = 0; i + n <= words.length; i += 1) out.add(words.slice(i, i + n).join(' '));
  return out;
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let both = 0;
  a.forEach((item) => { if (b.has(item)) both += 1; });
  return both / (a.size + b.size - both);
}

const STOP = new Set('the a an and or of to in on for with that this is are be as by it at from which what why how do you your some people many other discuss both views give opinion should write words about one two three your their they have has can will more most than into not but if its who whom whose'.split(' '));

function topicWords(texts) {
  const counts = new Map();
  texts.forEach((text) => {
    new Set(String(text).toLowerCase().replace(/[^a-z ]+/g, ' ').split(/\s+/).filter((word) => word.length > 4 && !STOP.has(word))).forEach((word) => counts.set(word, (counts.get(word) || 0) + 1));
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([word, count]) => `${word}:${count}`);
}

async function pool(tasks, size) {
  const out = new Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < tasks.length) { const i = next++; out[i] = await tasks[i](); }
  }));
  return out;
}

async function main() {
  const k = Number(arg('k', 4));
  const catalog = publicCatalog();
  let tasks = Object.entries(catalog).flatMap(([mode, exam]) => Object.values(exam.tracks).flatMap((track) => Object.values(track.tasks).map((task) => ({ mode, track: track.id, part: task.id, key: `${mode}:${track.id}:${task.id}` }))));
  const wanted = (arg('tasks', '') || '').split(',').filter(Boolean);
  if (wanted.length) tasks = tasks.filter((task) => wanted.includes(task.key));
  const jobs = tasks.flatMap((task) => Array.from({ length: k }, () => async () => {
    const started = Date.now();
    try {
      const item = await generateQuestion({ mode: task.mode, track: task.track, part: task.part });
      return { ok: true, fallback: Boolean(item.verified?.fallback), unchecked: Boolean(item.verified?.unchecked), text: [item.question, item.sourceText].filter(Boolean).join(' '), question: item.question, ms: Date.now() - started };
    } catch (error) {
      return { ok: false, error: error.message, ms: Date.now() - started };
    }
  }));
  console.error(`Generating ${jobs.length} items…`);
  const raw = await pool(jobs, Number(arg('concurrency', 4)));
  const rows = tasks.map((task, index) => {
    const items = raw.slice(index * k, (index + 1) * k);
    const good = items.filter((item) => item.ok && !item.fallback);
    const sets = good.map((item) => grams(item.text));
    const sims = [];
    for (let i = 0; i < sets.length; i += 1) for (let j = i + 1; j < sets.length; j += 1) sims.push(jaccard(sets[i], sets[j]));
    return {
      task: task.key,
      generated: items.length,
      failed: items.filter((item) => !item.ok).length,
      fallbackRate: Number((items.filter((item) => item.ok && item.fallback).length / items.length).toFixed(2)),
      uncheckedRate: Number((items.filter((item) => item.unchecked).length / items.length).toFixed(2)),
      maxSimilarity: Number((Math.max(0, ...sims)).toFixed(2)),
      meanSimilarity: Number((sims.reduce((sum, value) => sum + value, 0) / (sims.length || 1)).toFixed(2)),
      topTopics: topicWords(good.map((item) => item.question || item.text)),
      meanSeconds: Math.round(items.reduce((sum, item) => sum + item.ms, 0) / items.length / 1000),
      samples: good.slice(0, k).map((item) => String(item.question || '').replace(/\s+/g, ' ').slice(0, 140)),
    };
  });
  const summary = {
    at: new Date().toISOString(),
    totals: {
      items: jobs.length,
      failed: rows.reduce((sum, row) => sum + row.failed, 0),
      meanFallbackRate: Number((rows.reduce((sum, row) => sum + row.fallbackRate, 0) / rows.length).toFixed(2)),
      meanSimilarity: Number((rows.reduce((sum, row) => sum + row.meanSimilarity, 0) / rows.length).toFixed(2)),
      tasksWithNearDuplicates: rows.filter((row) => row.maxSimilarity >= 0.35).length,
    },
    rows,
  };
  const out = arg('out', path.join(__dirname, 'results', 'questions.json'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary.totals, null, 2));
  rows.forEach((row) => console.log(row.task.padEnd(24), 'fb', row.fallbackRate, 'fail', row.failed, 'sim', row.meanSimilarity, 'max', row.maxSimilarity, 's', row.meanSeconds, '|', row.topTopics.join(' ')));
  process.exit(0);
}

main();
