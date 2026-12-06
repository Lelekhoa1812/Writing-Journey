const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const clientLib = path.join(__dirname, '..', 'client', 'src', 'lib');
const fontDir = path.join(__dirname, '..', 'client', 'public', 'fonts');

const load = (file) => import(path.join(clientLib, file));
const measureByChars = (width) => (line) => line.length * width;

test('sanitizeText keeps Vietnamese precomposed and normalises decomposed input', async () => {
  const { sanitizeText } = await load('pdfText.js');
  const decomposed = 'Tiếng Việt';
  const { text, replaced } = sanitizeText(decomposed);
  assert.equal(text, 'Tiếng Việt');
  assert.equal(replaced, 0);
  assert.equal(sanitizeText('ắ ằ ẳ ẵ ặ “quotes” — dash ✓ ≥ ±').text, 'ắ ằ ẳ ẵ ặ “quotes” — dash ✓ ≥ ±');
});

test('sanitizeText replaces characters outside the embedded font and counts them', async () => {
  const { sanitizeText } = await load('pdfText.js');
  const result = sanitizeText('Good ✨ emoji 😀 and 中');
  assert.equal(result.text, 'Good ? emoji ? and ?');
  assert.equal(result.replaced, 3);
});

test('sanitizeText removes control and zero-width characters and normalises line endings', async () => {
  const { sanitizeText } = await load('pdfText.js');
  const result = sanitizeText('a​b\u0007c\r\nd\r\r\n\n\n\ne\tf');
  assert.equal(result.text, 'abc\nd\n\ne f');
});

test('sanitizeText tolerates empty and missing values', async () => {
  const { sanitizeText } = await load('pdfText.js');
  assert.deepEqual(sanitizeText(undefined), { text: '', replaced: 0 });
  assert.deepEqual(sanitizeText(null), { text: '', replaced: 0 });
});

test('plainCorrection drops deletions and keeps insertions', async () => {
  const { plainCorrection } = await load('pdfText.js');
  assert.equal(plainCorrection('I <->went</-> <+>have gone</+> home.'), 'I  have gone home.');
  assert.equal(plainCorrection('~~old~~ **new** text'), ' new text');
});

test('wrapText keeps every line within the width and breaks long words', async () => {
  const { wrapText } = await load('pdfText.js');
  const measure = measureByChars(5);
  const lines = wrapText('one two three extraordinarilylongword end', 60, measure);
  for (const line of lines) assert.ok(measure(line) <= 60, `line too wide: ${line}`);
  assert.ok(lines.join(' ').includes('extraordinarilylongword'.slice(0, 5)));
  assert.equal(lines.join('').replace(/\s/g, ''), 'onetwothreeextraordinarilylongwordend');
});

test('wrapText preserves paragraph breaks', async () => {
  const { wrapText } = await load('pdfText.js');
  assert.deepEqual(wrapText('first\n\nsecond', 1000, measureByChars(5)), ['first', '', 'second']);
});

test('splitLines applies widow and orphan control', async () => {
  const { splitLines } = await load('pdfText.js');
  const lines = Array.from({ length: 10 }, (_, i) => `l${i}`);
  assert.equal(splitLines(lines, 4).head.length, 4);
  assert.equal(splitLines(lines, 9).tail.length, 2, 'never leave a single line on the next page');
  assert.deepEqual(splitLines(lines, 1), { head: [], tail: lines }, 'never strand a single line at the bottom');
  assert.deepEqual(splitLines(lines, 20), { head: lines, tail: [] });
});

test('barFraction clamps and handles bad input', async () => {
  const { barFraction } = await load('pdfText.js');
  assert.equal(barFraction(6.5, 9), 6.5 / 9);
  assert.equal(barFraction(12, 9), 1);
  assert.equal(barFraction(-1, 9), 0);
  assert.equal(barFraction('x', 9), 0);
  assert.equal(barFraction(3, 0), 1);
});

test('buildPdfDocument uses the Writer name, the sections in order and the learner text intact', async () => {
  const { buildPdfDocument } = await load('pdfDocument.js');
  const report = {
    mode: 'IELTS', taskLabel: 'Task 2', wordCount: 3, score: 6.5, scoreScale: { max: 9, precision: 1 },
    scoreNotice: 'Practice estimate.',
    traits: [{ key: 'TR', label: 'Task response', max: 9 }],
    criteria: { TR: { score: 6.5, reason: 'Clear position.', evidence: ['"Tiếng Việt ắ"'], nextStep: 'Add examples.' } },
    overview: 'Overview text.', topPriorities: ['Examples'], correction: 'I <-went</-> <+have gone</+>.',
    modelAnswer: 'Model.', practicePlan: [{ focus: 'Examples', drill: 'Write one.', successSignal: 'Done.' }],
  };
  report.correction = 'I <->went</-> <+>have gone</+>.';
  const { blocks, replaced } = buildPdfDocument(report, { answer: 'Học sinh viết “tốt”.', timeLimit: '40 minutes', date: '6 December 2026' });
  assert.equal(replaced, 0);
  assert.equal(blocks[0].type, 'header');
  assert.equal(blocks[0].product, 'Writer');
  assert.ok(blocks[0].meta.some(([label, value]) => label === 'Time limit' && value === '40 minutes'));
  const titles = blocks.filter((b) => b.type === 'section').map((b) => b.text);
  assert.deepEqual(titles, ['Examiner reasons', 'Overview', 'Corrected answer', 'Model answer', 'Practice plan', 'Your answer, as submitted']);
  const quote = blocks.find((b) => b.type === 'quote');
  assert.equal(quote.text, '“Tiếng Việt ắ”');
  const answer = blocks.find((b) => b.type === 'paragraph' && b.text.includes('Học sinh'));
  assert.equal(answer.text, 'Học sinh viết “tốt”.');
  assert.ok(blocks.some((b) => b.type === 'paragraph' && b.text === 'I have gone.'), 'corrected draft has no deleted words');
  const score = blocks.find((b) => b.type === 'score');
  assert.equal(score.score, '6.5');
  const table = blocks.find((b) => b.type === 'table');
  assert.deepEqual(table.rows[0].cells, ['Task response', '6.5 / 9']);
});

test('buildPdfDocument accepts an empty report without throwing', async () => {
  const { buildPdfDocument } = await load('pdfDocument.js');
  const { blocks } = buildPdfDocument({});
  assert.equal(blocks[0].type, 'header');
  assert.equal(blocks.some((b) => b.type === 'section' && b.text === 'Overview'), false);
});

test('buildReportPdf embeds the Inter subset when the font files load', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const file = path.join(fontDir, path.basename(String(url)));
    if (!fs.existsSync(file)) return new Response('missing', { status: 404 });
    return new Response(fs.readFileSync(file), { status: 200 });
  };
  try {
    const { buildReportPdf } = await load('pdf.js');
    const { doc, fallback, pages } = await buildReportPdf({
      mode: 'IELTS', taskLabel: 'Task 2', score: 6, scoreScale: { max: 9 },
      criteria: { TR: { score: 6, max: 9, label: 'Task response', reason: 'Tiếng Việt ắ ằ ẳ ẵ ặ “quotes”.', evidence: [], nextStep: '' } },
      traits: [{ key: 'TR', label: 'Task response', max: 9 }],
    }, { answer: 'Chữ có dấu.' });
    assert.equal(fallback, false);
    assert.ok(pages >= 1);
    const bytes = Buffer.from(doc.output('arraybuffer'));
    assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.ok(bytes.includes(Buffer.from('/FontFile2')), 'TrueType font is embedded');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('buildReportPdf falls back to a basic font with a clear note when the font cannot load', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('missing', { status: 404 });
  try {
    const { buildReportPdf, toAscii } = await load('pdf.js');
    const { doc, fallback } = await buildReportPdf({ mode: 'PTE', taskLabel: 'Essay', score: 60, scoreScale: { max: 90 } }, { answer: 'Tiếng Việt' });
    assert.equal(fallback, true);
    const bytes = Buffer.from(doc.output('arraybuffer'));
    assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.equal(toAscii('Tiếng Việt “x” — đ ✓'), 'Tieng Viet "x" - d v');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('exportPdf surfaces a specific error when the document cannot be built', async () => {
  const { exportPdf, PdfBuildError } = await load('pdf.js');
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('offline'); };
  try {
    const bad = { get traits() { throw new Error('boom in traits'); } };
    await assert.rejects(exportPdf(bad, {}), (error) => error instanceof PdfBuildError && /boom in traits/.test(error.message));
  } finally {
    globalThis.fetch = realFetch;
  }
});
