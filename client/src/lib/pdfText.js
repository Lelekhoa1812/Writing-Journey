// Pure text helpers for the PDF export. No DOM, no jsPDF, so they run under node --test.

// Code point ranges the embedded Inter subset covers (see client/public/fonts). Anything outside
// these ranges is replaced, so a glyph is never drawn as a box.
export const FONT_COVERAGE = [
  [0x0020, 0x007e], // Basic Latin
  [0x00a0, 0x024f], // Latin-1 Supplement, Latin Extended-A and B
  [0x0131, 0x0131],
  [0x0152, 0x0153],
  [0x02bb, 0x02bc],
  [0x02c6, 0x02c6],
  [0x02da, 0x02da],
  [0x02dc, 0x02dc],
  [0x1e00, 0x1eff], // Latin Extended Additional (Vietnamese)
  [0x2010, 0x2027], // dashes, quotes, bullet, ellipsis
  [0x2030, 0x203a],
  [0x2074, 0x2074],
  [0x20ac, 0x20ac],
  [0x2122, 0x2122],
  [0x2190, 0x2193],
  [0x2212, 0x2212],
  [0x2264, 0x2265],
  [0x2713, 0x2713],
];

export function hasGlyph(codePoint) {
  return FONT_COVERAGE.some(([from, to]) => codePoint >= from && codePoint <= to);
}

// Makes learner and model text safe to draw: NFC so Vietnamese uses precomposed glyphs,
// normalised line endings, no control or zero-width characters, and a '?' for any character the
// font cannot draw. Returns the cleaned text and how many characters were replaced.
export function sanitizeText(value) {
  let replaced = 0;
  const text = String(value ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[​-‍⁠﻿­]/g, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[\t    ]/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n');
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0);
    if (char === '\n' || hasGlyph(code)) out += char;
    else { out += '?'; replaced += 1; }
  }
  return { text: out, replaced };
}

// Turns the corrector's inline markers into the corrected text. Deleted words are dropped and
// inserted words are kept, so the result reads as the fixed draft. The original is shown
// separately from the learner's own text.
export function plainCorrection(value) {
  return String(value ?? '')
    .replace(/<->[\s\S]*?<\/->/g, '')
    .replace(/~~[\s\S]*?~~/g, '')
    .replace(/<\+>([\s\S]*?)<\/\+>/g, '$1')
    .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
    .replace(/<\/?[+-]>/g, '');
}

// Greedy word wrap. measure(text) returns a width in points. Words wider than the line are
// broken by character so long unbroken strings never overflow the page.
export function wrapText(text, maxWidth, measure) {
  const lines = [];
  for (const paragraph of String(text ?? '').split('\n')) {
    if (!paragraph.trim()) { lines.push(''); continue; }
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate) <= maxWidth) { line = candidate; continue; }
      if (line) lines.push(line);
      line = '';
      let rest = word;
      while (measure(rest) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && measure(rest.slice(0, cut)) > maxWidth) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

// Splits a list of lines into the part that fits on this page and the rest. It avoids leaving a
// single line alone at the top or bottom of a page (widow and orphan control, two lines minimum).
export function splitLines(lines, linesThatFit) {
  if (linesThatFit >= lines.length) return { head: lines, tail: [] };
  if (linesThatFit < 2) return { head: [], tail: lines };
  let head = linesThatFit;
  if (lines.length - head < 2) head = lines.length - 2;
  if (head < 2) return { head: [], tail: lines };
  return { head: lines.slice(0, head), tail: lines.slice(head) };
}

// The honest-score bar: a fraction of the scale, clamped, never NaN.
export function barFraction(score, max) {
  const top = Number(max) > 0 ? Number(max) : 1;
  const value = Number(score);
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value / top));
}
