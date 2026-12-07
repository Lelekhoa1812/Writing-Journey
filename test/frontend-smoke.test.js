const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'client', 'src');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');
const app = read('App.jsx');
const report = read('components', 'Report.jsx');
const dock = read('components', 'ChatDock.jsx');
const listen = read('components', 'Listen.jsx');
const build = read('components', 'BuildSentence.jsx');
const stimulus = read('components', 'Stimulus.jsx');
const api = read('lib', 'api.js');
const format = read('lib', 'format.js');
const css = read('index.css');

test('the desk reads its exams from the server catalog and exposes the core controls', () => {
  assert.match(api, /'\/catalog'/);
  ['theme-toggle', 'generate-question-btn', 'timer-toggle', 'evaluate-btn', 'answer-input'].forEach((id) => assert.match(app, new RegExp(`id="${id}"`)));
  assert.match(app, /role="tablist"/);
  assert.match(app, /Object\.keys\(catalog\)\.map/);
});

test('the report keeps its structured containers', () => {
  ['score-label', 'score-notice', 'criterion-bars', 'sentence-output', 'idea-output', 'cohesion-output', 'vocab-output', 'grammar-output', 'diagnosis-output', 'correction-output', 'model-answer-output', 'practice-output'].forEach((id) => {
    assert.match(report, new RegExp(`id="${id}"`));
  });
});

test('Build a Sentence sends tiles, never reads an answer key', () => {
  assert.match(app, /body\.answers = tilesToAnswers/);
  assert.doesNotMatch(build + app + stimulus, /\.answer\b[^=]*item|item\.answer|\.sentence\b/);
});

test('model text is escaped before it reaches innerHTML', () => {
  assert.match(format, /function escapeHTML/);
  assert.match(format, /function renderCorrectedDraft/);
  assert.match(report, /renderCorrectedDraft\(report\.correction\)/);
  assert.match(report, /renderSafeMarkdown\(report\.modelAnswer\)/);
  assert.match(dock, /escapeMessage\(message\.content\)/);
  const raw = [app, report, dock, listen, build, stimulus].join('\n').match(/dangerouslySetInnerHTML=\{\{ __html: ([^}]+) \}\}/g) || [];
  raw.forEach((use) => assert.match(use, /render|escape|visual\.svg/, `unescaped innerHTML: ${use}`));
});

test('the chat dock is draggable, keyboard movable, bounded and remembers its place', () => {
  assert.match(dock, /onPointerDown/);
  assert.match(dock, /setPointerCapture/);
  assert.match(dock, /ArrowLeft/);
  assert.match(dock, /function clamp/);
  assert.match(dock, /wj-dock-pos/);
  assert.match(dock, /Escape/);
  assert.match(dock, /sessionId/);
  assert.match(dock, /resetChat/);
});

test('speech is offered on prompts, results and chat, and plays one voice at a time', () => {
  assert.match(listen, /speak\(/);
  assert.match(listen, /function stopCurrent/);
  assert.match(stimulus, /<Listen/);
  assert.match(report, /<Listen/);
  assert.match(dock, /<Listen/);
});

test('the design keeps its tokens: square corners, hairlines, dot grid, reduced motion', () => {
  assert.match(css, /--line:/);
  assert.match(css, /radial-gradient\(rgb\(var\(--rgb\) \/ 0\.07\) 1px/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /data-theme='light'/);
  assert.doesNotMatch(css, /border-radius:\s*[1-9]/);
  assert.match(css, /@fontsource-variable\/inter/);
});

test('the side panel collapses to a labelled toggle that keeps its state in a wj- key', () => {
  assert.match(app, /safeGet\('wj-panel-collapsed', window\.matchMedia\?\.\('\(max-width: 767px\)'\)\.matches \? '1' : '0'\) === '1'/);
  assert.match(app, /safeSet\('wj-panel-collapsed', next \? '1' : '0'\)/);
  assert.doesNotMatch(app, /useEffect\(\(\) => \{ safeSet\('wj-panel-collapsed'/);
  assert.match(app, /id="panel-toggle"[\s\S]*aria-controls="rail-body"/);
  assert.match(app, /aria-expanded=\{!panelCollapsed\}/);
  assert.match(app, /'Expand panel' : 'Collapse panel'/);
  assert.match(app, /id="rail-body"[\s\S]*hidden=\{panelCollapsed\}/);
  assert.match(css, /\.desk\.panel-collapsed/);
});
