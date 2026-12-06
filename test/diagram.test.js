const test = require('node:test');
const assert = require('node:assert/strict');
const { SpecError, buildDiagram, validateSpec } = require('../services/diagram');

const LINE = {
  kind: 'line', title: 'Energy use in Country X, 1990 to 2010', unit: 'million tonnes',
  categories: ['1990', '1995', '2000', '2005', '2010'],
  series: [{ name: 'Coal', values: [40, 45, 50, 48, 42] }, { name: 'Gas', values: [10, 15, 22, 30, 41] }],
};

test('a valid line spec renders SVG, facts and a passing fit check', () => {
  const built = buildDiagram(LINE);
  assert.match(built.svg, /^<svg[\s\S]*<\/svg>$/);
  assert.ok(built.facts.length >= 3);
  assert.equal(built.check.ok, true);
  assert.ok(built.facts.some((fact) => /Gas/.test(fact)));
});

test('facts are computed by code from the data', () => {
  const facts = buildDiagram(LINE).facts.join(' ');
  assert.match(facts, /50/);
  assert.match(facts, /41/);
});

test('bar, pie, table and process specs all render', () => {
  const bar = buildDiagram({ kind: 'bar', title: 'Visitors by month', unit: 'thousands', categories: ['Jan', 'Feb', 'Mar', 'Apr'], series: [{ name: 'Visitors', values: [12, 18, 25, 20] }] });
  assert.match(bar.svg, /<rect/);
  const pie = buildDiagram({ kind: 'pie', title: 'Household spending', unit: '%', categories: ['Housing', 'Food', 'Transport'], series: [{ name: 'Share', values: [50, 30, 20] }] });
  assert.match(pie.svg, /<path|<circle/);
  const table = buildDiagram({ kind: 'table', title: 'Commute times', unit: 'minutes', categories: ['Bus', 'Car', 'Train'], series: [{ name: '2000', values: [30, 20, 40] }, { name: '2020', values: [25, 28, 35] }] });
  assert.match(table.svg, /<svg/);
  const process = buildDiagram({ kind: 'process', title: 'How paper is recycled', steps: [{ label: 'Collect' }, { label: 'Sort' }, { label: 'Pulp' }, { label: 'Press' }] });
  assert.match(process.svg, /Collect/);
});

test('invalid specs are rejected with a SpecError', () => {
  assert.throws(() => validateSpec({ kind: 'bar' }), SpecError);
  assert.throws(() => validateSpec({ ...LINE, kind: 'radar' }), SpecError);
  assert.throws(() => validateSpec({ ...LINE, series: [{ name: 'Coal', values: [1, 2] }] }), SpecError);
  assert.throws(() => validateSpec({ ...LINE, series: [{ name: 'Coal', values: [1, 'x', 3, 4, 5] }] }), SpecError);
  assert.throws(() => validateSpec({ kind: 'pie', title: 'x', categories: ['a', 'b'], series: [{ name: 's', values: [10, -5] }] }), SpecError);
});

test('model text cannot inject markup into the SVG', () => {
  const built = buildDiagram({ ...LINE, title: 'Bad <script>alert(1)</script> "title"', series: [{ name: '<img onerror=x>', values: [1, 2, 3, 4, 5] }] });
  assert.doesNotMatch(built.svg, /<script|<img/i);
});
