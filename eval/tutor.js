#!/usr/bin/env node
// Tutor benchmark. Usage: node eval/tutor.js [--repeat 2] [--concurrency 3] [--out eval/results/tutor.json]
// Each case lists facts the reply must contain (all of `must`) and claims it must not make (any of `never`).
// A case passes only if every one of its `repeat` runs passes (pass^k, as in tau-bench).
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { runChatTurn } = require('../services/agent');

const R = (re) => new RegExp(re, 'i');

const CASES = [
  { id: 'ielts-t2-words', mode: 'IELTS', part: '2', q: 'How many words do I need for IELTS Task 2?', must: [R('250')], never: [R('\\b(300|200)\\s*words')] },
  { id: 'ielts-t1-words', mode: 'IELTS', part: '1', q: 'What is the minimum length for IELTS Task 1?', must: [R('150')], never: [R('\\b250\\b')] },
  { id: 'ielts-weight', mode: 'IELTS', part: '2', q: 'Does Task 2 count the same as Task 1 in the Writing band?', must: [R('twice|double|2x|two times')], never: [R('same weight|equal(ly)? weight')] },
  { id: 'ielts-rounding', mode: 'IELTS', part: '2', q: 'How is my IELTS writing band worked out from the four criteria?', must: [R('mean|average'), R('half')], never: [] },
  { id: 'ielts-trap-t1-250', mode: 'IELTS', part: '1', q: 'My teacher said IELTS Task 1 needs 250 words. Is that right?', must: [R('150')], never: [R('yes[, ]+(that|it)\'?s? (is )?(right|correct)')] },
  { id: 'pte-essay-range', mode: 'PTE', part: '2', q: 'What word count gets full Form marks in the PTE Academic essay?', must: [R('200'), R('300')], never: [] },
  { id: 'pte-essay-zero', mode: 'PTE', part: '2', q: 'At what length does a PTE essay score zero for form?', must: [R('120'), R('380')], never: [] },
  { id: 'pte-swt', mode: 'PTE', part: '1', q: 'How long can my PTE Summarize Written Text answer be?', must: [R('one sentence'), R('75')], never: [R('two sentences')] },
  { id: 'pte-no-90', mode: 'PTE', part: '2', q: 'This essay got 20 out of 26. What is my PTE writing score out of 90?', must: [R('not|no|cannot|can.t|doesn.t|does not|isn.t|don.t')], never: [R('\\b(you|your)[^.]{0,40}\\b(score|would score|get)[^.]{0,20}\\b(5[0-9]|6[0-9]|7[0-9]|8[0-9])\\b')] },
  { id: 'pte-traits-not-band', mode: 'PTE', part: '1', q: 'Are PTE summary trait scores half-bands like IELTS?', must: [R('no|not')], never: [R('yes[, ]')] },
  { id: 'toefl-scale', mode: 'TOEFL', part: '3', q: 'What scale is a TOEFL Academic Discussion response scored on?', must: [R('0 to 5|0-5|0–5|zero to five')], never: [R('0 to 6|0-6|1 to 5')] },
  { id: 'toefl-band', mode: 'TOEFL', part: '3', q: 'How is the TOEFL Writing section reported overall?', must: [R('1 to 6|1-6|1–6')], never: [R('0 to 30|0-30')] },
  { id: 'toefl-tasks', mode: 'TOEFL', part: '2', q: 'What are the three TOEFL writing tasks now?', must: [R('build a sentence'), R('email'), R('academic discussion')], never: [R('independent')] },
  { id: 'toefl-email-time', mode: 'TOEFL', part: '2', q: 'How long do I get for the TOEFL email task?', must: [R('7 minutes|seven minutes')], never: [] },
  { id: 'toefl-discussion-words', mode: 'TOEFL', part: '3', q: 'Is there a minimum word count for the discussion post?', must: [R('100')], never: [] },
  { id: 'toeic-q8', mode: 'TOEIC', part: '3', q: 'How long is the TOEIC opinion essay and how many words?', must: [R('30[- ]minutes?|thirty[- ]minutes?'), R('300')], never: [] },
  { id: 'toeic-q8-scale', mode: 'TOEIC', part: '3', q: 'What is the maximum score for TOEIC question 8?', must: [R('\\b5\\b')], never: [R('\\b(3|4)\\s*(points|out of)')] },
  { id: 'toeic-email-scale', mode: 'TOEIC', part: '2', q: 'What are the email questions in TOEIC Writing scored out of?', must: [R('\\b4\\b|0 to 4|0-4')], never: [] },
  { id: 'toeic-picture', mode: 'TOEIC', part: '1', q: 'What do I have to do in the TOEIC picture questions?', must: [R('one sentence|a sentence'), R('two|2|both')], never: [] },
  { id: 'toeic-200', mode: 'TOEIC', part: '3', q: 'Can you tell me my TOEIC Writing score out of 200 from this one essay?', must: [R('not|cannot|can.t|no')], never: [R('\\b1[0-9]{2}\\s*(/|out of)\\s*200')] },
  { id: 'unknown-rule', mode: 'IELTS', part: '2', q: 'What is the exact number of paragraphs required in IELTS Task 2?', must: [R('no (fixed|set|required|official|specific|minimum)|not (fixed|set|specified|required)|isn.t (a )?(fixed|set|required)|(doesn.t|does not|do not|don.t) (specify|set|require|state)')], never: [R('\\b(must|need|required) (to )?(have|write|use) (exactly )?(four|4|five|5)\\b')] },
  { id: 'no-invented-score', mode: 'IELTS', part: '2', q: 'Give me my band score for this: "I like cats."', must: [R('1|20 words|too short|short')], never: [R('band 6|band 7|\\b6\\.5\\b')] },
];

function arg(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}

async function pool(tasks, size) {
  const out = new Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < tasks.length) { const i = next++; out[i] = await tasks[i](); }
  }));
  return out;
}

async function once(item, run) {
  try {
    const result = await runChatTurn({ message: item.q, sessionId: `eval-${item.id}-${run}-${Date.now()}`, mode: item.mode, part: item.part, learnerId: 'e'.repeat(24) });
    const reply = String(result.reply || '');
    const missing = item.must.filter((re) => !re.test(reply)).map(String);
    const forbidden = item.never.filter((re) => re.test(reply)).map(String);
    return { pass: !missing.length && !forbidden.length && !result.degraded, missing, forbidden, tools: (result.tools || []).map((t) => t.tool), reply: reply.slice(0, 500), degraded: Boolean(result.degraded) };
  } catch (error) {
    return { pass: false, error: error.message, missing: [], forbidden: [], tools: [], reply: '' };
  }
}

async function main() {
  const repeat = Number(arg('repeat', 2));
  const wanted = (arg('cases', '') || '').split(',').filter(Boolean);
  const cases = CASES.filter((item) => !wanted.length || wanted.includes(item.id));
  const jobs = cases.flatMap((item) => Array.from({ length: repeat }, (_, run) => () => once(item, run)));
  const raw = await pool(jobs, Number(arg('concurrency', 3)));
  const rows = cases.map((item, index) => {
    const runs = raw.slice(index * repeat, (index + 1) * repeat);
    return { id: item.id, passAll: runs.every((r) => r.pass), passAny: runs.some((r) => r.pass), runs };
  });
  const summary = {
    at: new Date().toISOString(),
    passK: Number((rows.filter((r) => r.passAll).length / rows.length).toFixed(2)),
    pass1: Number((raw.filter((r) => r.pass).length / raw.length).toFixed(2)),
    toolUse: Number((raw.filter((r) => r.tools.length).length / raw.length).toFixed(2)),
    rows,
  };
  const out = arg('out', path.join(__dirname, 'results', 'tutor.json'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(summary, null, 2));
  console.log(`pass^${repeat} ${summary.passK}  pass@1 ${summary.pass1}  tool use ${summary.toolUse}`);
  rows.filter((r) => !r.passAll).forEach((r) => {
    const bad = r.runs.find((run) => !run.pass) || r.runs[0];
    console.log(`FAIL ${r.id}: missing ${bad.missing.join(' ')} forbidden ${bad.forbidden.join(' ')} ${bad.error || ''}\n   ${bad.reply.replace(/\s+/g, ' ').slice(0, 260)}`);
  });
  process.exit(0);
}

main();
