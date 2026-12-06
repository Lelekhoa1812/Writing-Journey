// Exam diagrams without executing model code.
// The question agent proposes a declarative chart spec. This module validates it strictly,
// renders it to SVG with a trusted renderer, derives the true facts from the numbers, and
// runs a fit check on the drawing. The same facts feed question wording, marking and the
// model answer, so the picture, the prompt and the grader cannot disagree.

const KINDS = ['line', 'bar', 'pie', 'table', 'process'];
const W = 640;
const H = 380;
const DASHES = ['', '7 4', '2 4', '9 3 2 3'];
const MARKS = ['circle', 'square', 'triangle', 'diamond'];

class SpecError extends Error {
  constructor(message) {
    super(message);
    this.code = 'bad_chart_spec';
  }
}

function text(value, max, label) {
  const out = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!out) throw new SpecError(`${label} is empty`);
  if (out.length > max) throw new SpecError(`${label} is longer than ${max} characters`);
  return out;
}

function numbers(values, label) {
  if (!Array.isArray(values)) throw new SpecError(`${label} must be a list of numbers`);
  return values.map((value) => {
    const number = typeof value === 'string' ? Number.parseFloat(value) : Number(value);
    if (!Number.isFinite(number) || number < 0 || number > 1e7) throw new SpecError(`${label} has a value outside 0 to 10,000,000`);
    return Math.round(number * 100) / 100;
  });
}

function validateSpec(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new SpecError('chart spec must be an object');
  const kind = String(input.kind || '').toLowerCase();
  if (!KINDS.includes(kind)) throw new SpecError(`kind must be one of ${KINDS.join(', ')}`);
  const spec = {
    kind,
    title: text(input.title, 120, 'title'),
    unit: input.unit ? text(input.unit, 24, 'unit') : '',
    xLabel: input.xLabel ? text(input.xLabel, 40, 'xLabel') : '',
    yLabel: input.yLabel ? text(input.yLabel, 40, 'yLabel') : '',
  };

  if (kind === 'process') {
    const steps = Array.isArray(input.steps) ? input.steps : [];
    if (steps.length < 4 || steps.length > 9) throw new SpecError('a process needs 4 to 9 steps');
    spec.steps = steps.map((step, index) => ({
      label: text(typeof step === 'string' ? step : step?.label, 36, `step ${index + 1} label`),
      detail: step?.detail ? text(step.detail, 70, `step ${index + 1} detail`) : '',
    }));
    return spec;
  }

  const categories = (Array.isArray(input.categories) ? input.categories : []).map((item, index) => text(item, 28, `category ${index + 1}`));
  if (new Set(categories).size !== categories.length) throw new SpecError('categories must be unique');
  const series = (Array.isArray(input.series) ? input.series : []).map((item, index) => ({
    name: text(item?.name, 32, `series ${index + 1} name`),
    values: numbers(item?.values, `series ${index + 1}`),
  }));
  if (!series.length) throw new SpecError('at least one series is required');
  series.forEach((item) => {
    if (item.values.length !== categories.length) throw new SpecError(`series "${item.name}" must have ${categories.length} values`);
  });
  spec.categories = categories;
  spec.series = series;

  if (kind === 'line' || kind === 'bar') {
    if (categories.length < 4 || categories.length > 10) throw new SpecError('line and bar charts need 4 to 10 categories');
    if (series.length > 4) throw new SpecError('line and bar charts allow at most 4 series');
    series.forEach((item) => {
      if (new Set(item.values).size < 2) throw new SpecError(`series "${item.name}" is flat and shows no feature`);
    });
    const all = series.flatMap((item) => item.values);
    const high = Math.max(...all);
    const low = Math.min(...all.filter((value) => value > 0));
    if (high <= 0) throw new SpecError('chart values are all zero');
    if (low > 0 && high / low > 200) throw new SpecError('values span too wide a range to read on one axis');
  }
  if (kind === 'pie') {
    if (series.length !== 1) throw new SpecError('a pie chart has exactly one series');
    if (categories.length < 3 || categories.length > 7) throw new SpecError('a pie chart needs 3 to 7 slices');
    if (series[0].values.some((value) => value <= 0)) throw new SpecError('pie slices must be above zero');
    const total = series[0].values.reduce((sum, value) => sum + value, 0);
    if (spec.unit === '%' && Math.abs(total - 100) > 1) throw new SpecError(`percentage slices sum to ${total}, not 100`);
  }
  if (kind === 'table') {
    if (categories.length < 3 || categories.length > 8) throw new SpecError('a table needs 3 to 8 rows');
    if (series.length < 2 || series.length > 5) throw new SpecError('a table needs 2 to 5 columns');
  }
  return spec;
}

// ── Facts ───────────────────────────────────────────────────────────────────

function fmt(value, unit) {
  const rounded = Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  const body = rounded.toLocaleString('en-AU');
  if (unit === '%') return `${body}%`;
  return unit ? `${body} ${unit}` : body;
}

function deriveFacts(spec) {
  const facts = [];
  if (spec.kind === 'process') {
    facts.push(`The process has ${spec.steps.length} stages: ${spec.steps.map((step) => step.label).join(', then ')}.`);
    return facts;
  }
  const { categories, series, unit } = spec;
  const last = categories.length - 1;
  if (spec.kind === 'pie') {
    const total = series[0].values.reduce((sum, value) => sum + value, 0);
    const ranked = categories.map((name, index) => ({ name, value: series[0].values[index] })).sort((a, b) => b.value - a.value);
    facts.push(`${ranked[0].name} is the largest share at ${fmt(ranked[0].value, unit)}.`);
    facts.push(`${ranked[ranked.length - 1].name} is the smallest share at ${fmt(ranked[ranked.length - 1].value, unit)}.`);
    facts.push(`The shares total ${fmt(total, unit)}.`);
    return facts;
  }
  if (spec.kind === 'table') {
    series.forEach((column) => {
      const top = column.values.indexOf(Math.max(...column.values));
      facts.push(`In ${column.name}, ${categories[top]} is highest at ${fmt(column.values[top], unit)}.`);
    });
    return facts.slice(0, 6);
  }
  series.forEach((item) => {
    const first = item.values[0];
    const end = item.values[last];
    const peak = item.values.indexOf(Math.max(...item.values));
    const trough = item.values.indexOf(Math.min(...item.values));
    const direction = end > first ? 'rose' : end < first ? 'fell' : 'stayed level';
    const change = first ? Math.round(Math.abs((end - first) / first) * 100) : null;
    facts.push(`${item.name} ${direction} from ${fmt(first, unit)} in ${categories[0]} to ${fmt(end, unit)} in ${categories[last]}${change != null && direction !== 'stayed level' ? ` (about ${change}%)` : ''}.`);
    if (peak !== 0 && peak !== last) facts.push(`${item.name} peaked at ${fmt(item.values[peak], unit)} in ${categories[peak]}.`);
    else if (trough !== 0 && trough !== last) facts.push(`${item.name} bottomed at ${fmt(item.values[trough], unit)} in ${categories[trough]}.`);
  });
  if (series.length > 1) {
    const lead = (index) => series.reduce((best, item) => (item.values[index] > best.values[index] ? item : best), series[0]).name;
    facts.push(`${lead(0)} was highest in ${categories[0]}, and ${lead(last)} was highest in ${categories[last]}.`);
    for (let index = 1; index <= last; index += 1) {
      if (lead(index) !== lead(index - 1)) {
        facts.push(`The leading series changed to ${lead(index)} in ${categories[index]}.`);
        break;
      }
    }
  }
  return facts.slice(0, 8);
}

// ── Rendering ───────────────────────────────────────────────────────────────

function esc(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function textWidth(value, size) {
  return String(value).length * size * 0.56;
}

function fit(value, size, room, ledger) {
  let out = String(value);
  if (textWidth(out, size) <= room) return out;
  const maxChars = Math.max(3, Math.floor(room / (size * 0.56)) - 1);
  ledger.truncated += 1;
  out = `${out.slice(0, maxChars).trimEnd()}…`;
  return out;
}

function niceScale(max, ticks = 5) {
  const raw = max / ticks;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((value) => value >= raw);
  return { step, top: step * Math.ceil(max / step) };
}

function marker(shape, x, y, size = 4.5) {
  if (shape === 'square') return `<rect x="${x - size}" y="${y - size}" width="${size * 2}" height="${size * 2}"/>`;
  if (shape === 'triangle') return `<path d="M${x},${y - size - 1} L${x + size + 1},${y + size} L${x - size - 1},${y + size} Z"/>`;
  if (shape === 'diamond') return `<path d="M${x},${y - size - 1} L${x + size + 1},${y} L${x},${y + size + 1} L${x - size - 1},${y} Z"/>`;
  return `<circle cx="${x}" cy="${y}" r="${size}"/>`;
}

function frame(spec, body, defs = '') {
  return `<svg class="wj-chart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spec.title)}" font-family="Inter, Segoe UI, sans-serif">
<defs>${defs}</defs>
<style>.wj-chart text{fill:currentColor;font-size:12px}.wj-chart .t{font-size:14px;font-weight:600}.wj-chart .m{font-size:11px;opacity:.72}.wj-chart .g{stroke:currentColor;stroke-opacity:.16;stroke-width:1}.wj-chart .a{stroke:currentColor;stroke-opacity:.7;stroke-width:1.2}</style>
${body}
</svg>`;
}

function title(spec, ledger) {
  return `<text class="t" x="${W / 2}" y="24" text-anchor="middle">${esc(fit(spec.title, 14, W - 40, ledger))}</text>`;
}

function legend(names, ledger, y = H - 16) {
  const widths = names.map((name) => 36 + textWidth(name, 12));
  const total = widths.reduce((sum, value) => sum + value, 0);
  let x = Math.max(12, (W - total) / 2);
  return names.map((name, index) => {
    const label = fit(name, 12, 170, ledger);
    const entry = `<g transform="translate(${x},${y})"><line x1="0" y1="-4" x2="22" y2="-4" stroke="currentColor" stroke-width="2.2" stroke-dasharray="${DASHES[index % 4]}"/><g fill="currentColor">${marker(MARKS[index % 4], 11, -4, 3.4)}</g><text x="28" y="0">${esc(label)}</text></g>`;
    x += widths[index];
    return entry;
  }).join('');
}

function renderAxes(spec, ledger, scale, box) {
  const { left, top, right, bottom } = box;
  const plotH = bottom - top;
  const parts = [];
  for (let tick = 0; tick <= scale.top + 1e-9; tick += scale.step) {
    const y = bottom - (tick / scale.top) * plotH;
    parts.push(`<line class="g" x1="${left}" y1="${y}" x2="${right}" y2="${y}"/><text class="m" x="${left - 8}" y="${y + 4}" text-anchor="end">${esc(Number(tick.toFixed(2)).toLocaleString('en-AU'))}</text>`);
  }
  parts.push(`<line class="a" x1="${left}" y1="${bottom}" x2="${right}" y2="${bottom}"/><line class="a" x1="${left}" y1="${top}" x2="${left}" y2="${bottom}"/>`);
  const yTitle = spec.yLabel && spec.unit && !spec.yLabel.toLowerCase().includes(spec.unit.toLowerCase())
    ? `${spec.yLabel} (${spec.unit})`
    : (spec.yLabel || spec.unit);
  if (yTitle) parts.push(`<text class="m" transform="translate(14,${(top + bottom) / 2}) rotate(-90)" text-anchor="middle">${esc(fit(yTitle, 11, plotH, ledger))}</text>`);
  if (spec.xLabel) parts.push(`<text class="m" x="${(left + right) / 2}" y="${bottom + 40}" text-anchor="middle">${esc(fit(spec.xLabel, 11, right - left, ledger))}</text>`);
  return parts.join('');
}

function renderLine(spec, ledger) {
  const box = { left: 62, top: 42, right: W - 22, bottom: H - 74 };
  const max = Math.max(...spec.series.flatMap((item) => item.values));
  const scale = niceScale(max);
  const n = spec.categories.length;
  const x = (index) => box.left + 14 + (index * (box.right - box.left - 28)) / (n - 1);
  const y = (value) => box.bottom - (value / scale.top) * (box.bottom - box.top);
  const slot = (box.right - box.left) / n;
  const labels = spec.categories.map((name, index) => `<text class="m" x="${x(index)}" y="${box.bottom + 16}" text-anchor="middle">${esc(fit(name, 11, slot, ledger))}</text>`).join('');
  const lines = spec.series.map((item, index) => {
    const points = item.values.map((value, i) => `${x(i).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
    const dots = item.values.map((value, i) => marker(MARKS[index % 4], Math.round(x(i) * 10) / 10, Math.round(y(value) * 10) / 10, 3.6)).join('');
    return `<polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-dasharray="${DASHES[index % 4]}"/><g fill="currentColor">${dots}</g>`;
  }).join('');
  return frame(spec, `${title(spec, ledger)}${renderAxes(spec, ledger, scale, box)}${labels}${lines}${legend(spec.series.map((item) => item.name), ledger)}`);
}

function renderBar(spec, ledger) {
  const box = { left: 62, top: 42, right: W - 22, bottom: H - 74 };
  const max = Math.max(...spec.series.flatMap((item) => item.values));
  const scale = niceScale(max);
  const n = spec.categories.length;
  const group = (box.right - box.left) / n;
  const bar = Math.min(34, (group * 0.78) / spec.series.length);
  const y = (value) => box.bottom - (value / scale.top) * (box.bottom - box.top);
  const defs = `<pattern id="wj-h1" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" stroke-width="2.2"/></pattern><pattern id="wj-h2" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.3" fill="currentColor"/></pattern><pattern id="wj-h3" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0H6M0 3H6" stroke="currentColor" stroke-width="1.2"/></pattern>`;
  const fills = ['currentColor', 'url(#wj-h1)', 'url(#wj-h2)', 'url(#wj-h3)'];
  const bars = spec.categories.map((name, index) => {
    const start = box.left + index * group + (group - bar * spec.series.length) / 2;
    const rects = spec.series.map((item, s) => {
      const top = y(item.values[index]);
      return `<rect x="${(start + s * bar).toFixed(1)}" y="${top.toFixed(1)}" width="${(bar - 2).toFixed(1)}" height="${(box.bottom - top).toFixed(1)}" fill="${fills[s]}" stroke="currentColor" stroke-width="1.2"/>`;
    }).join('');
    return `${rects}<text class="m" x="${box.left + index * group + group / 2}" y="${box.bottom + 16}" text-anchor="middle">${esc(fit(name, 11, group, ledger))}</text>`;
  }).join('');
  const names = spec.series.map((item, index) => `<g transform="translate(0,0)"><rect x="0" y="-11" width="14" height="11" fill="${fills[index]}" stroke="currentColor"/><text x="20" y="0">${esc(fit(item.name, 12, 170, ledger))}</text></g>`);
  const widths = spec.series.map((item) => 40 + textWidth(item.name, 12));
  let cursor = Math.max(12, (W - widths.reduce((s, v) => s + v, 0)) / 2);
  const key = names.map((entry, index) => {
    const out = `<g transform="translate(${cursor},${H - 16})">${entry}</g>`;
    cursor += widths[index];
    return out;
  }).join('');
  return frame(spec, `${title(spec, ledger)}${renderAxes(spec, ledger, scale, box)}${bars}${key}`, defs);
}

function renderPie(spec, ledger) {
  const values = spec.series[0].values;
  const total = values.reduce((sum, value) => sum + value, 0);
  const cx = W / 2;
  const cy = 206;
  const r = 112;
  const tones = [0.92, 0.66, 0.46, 0.32, 0.2, 0.12, 0.06];
  let angle = -Math.PI / 2;
  const slices = values.map((value, index) => {
    const sweep = (value / total) * Math.PI * 2;
    const a0 = angle;
    const a1 = angle + sweep;
    angle = a1;
    const large = sweep > Math.PI ? 1 : 0;
    const p = (a) => `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
    const mid = (a0 + a1) / 2;
    const lx = cx + (r + 18) * Math.cos(mid);
    const ly = cy + (r + 18) * Math.sin(mid);
    const anchor = Math.cos(mid) >= 0 ? 'start' : 'end';
    const label = `${fit(spec.categories[index], 11, 150, ledger)} ${fmt(value, spec.unit)}`;
    const path = values.length === 1 ? `<circle cx="${cx}" cy="${cy}" r="${r}"` : `<path d="M${cx},${cy} L${p(a0)} A${r},${r} 0 ${large} 1 ${p(a1)} Z"`;
    return `${path} fill="currentColor" fill-opacity="${tones[index]}" stroke="currentColor" stroke-width="1.4"/><text class="m" x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}">${esc(label)}</text>`;
  }).join('');
  return frame(spec, `${title(spec, ledger)}${slices}`);
}

function renderTable(spec, ledger) {
  const rows = spec.categories.length;
  const cols = spec.series.length;
  const left = 30;
  const top = 50;
  const firstW = 170;
  const colW = (W - left * 2 - firstW) / cols;
  const rowH = Math.min(36, (H - top - 30) / (rows + 1));
  const head = spec.series.map((item, c) => `<text class="t" style="font-size:12px" x="${left + firstW + c * colW + colW / 2}" y="${top + rowH * 0.64}" text-anchor="middle">${esc(fit(item.name, 12, colW - 8, ledger))}</text>`).join('');
  const body = spec.categories.map((name, r) => {
    const y = top + rowH * (r + 1);
    const cells = spec.series.map((item, c) => `<text x="${left + firstW + c * colW + colW / 2}" y="${y + rowH * 0.64}" text-anchor="middle">${esc(fmt(item.values[r], spec.unit))}</text>`).join('');
    return `<line class="g" x1="${left}" y1="${y}" x2="${W - left}" y2="${y}"/><text x="${left + 6}" y="${y + rowH * 0.64}">${esc(fit(name, 12, firstW - 12, ledger))}</text>${cells}`;
  }).join('');
  const rule = `<line class="a" x1="${left}" y1="${top}" x2="${W - left}" y2="${top}"/><line class="a" x1="${left}" y1="${top + rowH}" x2="${W - left}" y2="${top + rowH}"/><line class="a" x1="${left}" y1="${top + rowH * (rows + 1)}" x2="${W - left}" y2="${top + rowH * (rows + 1)}"/>`;
  return frame(spec, `${title(spec, ledger)}${rule}${head}${body}`);
}

function renderProcess(spec, ledger) {
  const perRow = spec.steps.length > 6 ? 4 : 3;
  const rows = Math.ceil(spec.steps.length / perRow);
  const gap = 34;
  const boxW = (W - 40 - gap * (perRow - 1)) / perRow;
  const boxH = 74;
  const rowGap = Math.min(54, (H - 60 - rows * boxH) / Math.max(1, rows - 1 || 1));
  const parts = spec.steps.map((step, index) => {
    const row = Math.floor(index / perRow);
    const col = index % perRow;
    const x = 20 + col * (boxW + gap);
    const y = 50 + row * (boxH + rowGap);
    const label = fit(step.label, 12, boxW - 14, ledger);
    const detail = step.detail ? fit(step.detail, 11, boxW - 14, ledger) : '';
    const arrow = index < spec.steps.length - 1
      ? (col < perRow - 1
        ? `<line class="a" x1="${x + boxW + 4}" y1="${y + boxH / 2}" x2="${x + boxW + gap - 6}" y2="${y + boxH / 2}" marker-end="url(#wj-arrow)"/>`
        : `<path class="a" fill="none" d="M${x + boxW / 2},${y + boxH + 3} V${y + boxH + rowGap / 2} H${20 + boxW / 2} V${y + boxH + rowGap - 4}" marker-end="url(#wj-arrow)"/>`)
      : '';
    return `<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" fill="none" stroke="currentColor" stroke-width="1.3"/><text class="m" x="${x + 8}" y="${y + 16}">${String(index + 1).padStart(2, '0')}</text><text class="t" style="font-size:12px" x="${x + 8}" y="${y + 38}">${esc(label)}</text>${detail ? `<text class="m" x="${x + 8}" y="${y + 58}">${esc(detail)}</text>` : ''}${arrow}`;
  }).join('');
  const defs = '<marker id="wj-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="currentColor"/></marker>';
  return frame(spec, `${title(spec, ledger)}${parts}`, defs);
}

const RENDERERS = { line: renderLine, bar: renderBar, pie: renderPie, table: renderTable, process: renderProcess };

function renderSvg(spec) {
  const ledger = { truncated: 0 };
  const svg = RENDERERS[spec.kind](spec, ledger);
  return { svg, ledger };
}

// Fit check: the drawing must be well formed, finite, and readable.
function fitCheck(spec, svg, ledger) {
  const problems = [];
  if (/NaN|Infinity|undefined/.test(svg)) problems.push('The drawing contains an invalid number.');
  const open = (svg.match(/<(g|text|svg|defs|pattern|marker|style)\b/g) || []).length;
  const close = (svg.match(/<\/(g|text|svg|defs|pattern|marker|style)>/g) || []).length;
  if (open !== close) problems.push('The drawing has unbalanced elements.');
  if (ledger.truncated > 2) problems.push(`${ledger.truncated} labels do not fit and were cut.`);
  if (svg.length > 60000) problems.push('The drawing is too large.');
  if (spec.kind === 'line' || spec.kind === 'bar') {
    const visible = spec.series.every((item) => Math.max(...item.values) > 0);
    if (!visible) problems.push('A series has no visible height.');
  }
  return { ok: problems.length === 0, problems };
}

// Full pipeline: validate, render, check, and describe.
function buildDiagram(input) {
  const spec = validateSpec(input);
  const { svg, ledger } = renderSvg(spec);
  const check = fitCheck(spec, svg, ledger);
  if (!check.ok) {
    const error = new SpecError(check.problems.join(' '));
    error.code = 'chart_fit_failed';
    throw error;
  }
  return { spec, svg, facts: deriveFacts(spec), check };
}

const SPEC_SHAPE = {
  kind: 'line | bar | pie | table | process',
  title: 'Chart title with subject, place and period',
  unit: 'e.g. %, millions, tonnes (optional)',
  xLabel: 'optional',
  yLabel: 'optional',
  categories: ['1995', '2000', '2005', '2010'],
  series: [{ name: 'Series name', values: [10, 20, 30, 40] }],
  steps: [{ label: 'Process stage (process only)', detail: 'short detail' }],
};

module.exports = {
  KINDS,
  SPEC_SHAPE,
  SpecError,
  buildDiagram,
  deriveFacts,
  fitCheck,
  renderSvg,
  validateSpec,
};
