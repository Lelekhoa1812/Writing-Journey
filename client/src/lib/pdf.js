// Builds the report as a real PDF with jsPDF. Text stays live text (selectable, searchable, sharp at any zoom)
// and the Inter subset is embedded, so Vietnamese diacritics draw correctly. The libraries and fonts load only
// when someone asks for a PDF. There is no screenshot step, so there are no canvas size limits.
import { PDF_COPY } from './pdfCopy.js';
import { buildPdfDocument } from './pdfDocument.js';
import { barFraction, splitLines, wrapText } from './pdfText.js';

const PAGE = { width: 595.28, height: 841.89, margin: 46 };
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
const BOTTOM = PAGE.height - 74; // the footer sits below this line
const FONT_FILES = { normal: '/fonts/inter-regular-subset.ttf', bold: '/fonts/inter-bold-subset.ttf' };
const FAMILY = 'Inter';
const INK = [22, 24, 21];
const MUTED = [84, 88, 82];
const RULE = [190, 194, 186];
const TRACK = [226, 228, 222];

const SIZE = { title: 20, score: 36, section: 13, subhead: 10.5, body: 9.5, small: 8.5, caption: 8, footer: 8 };
const LEADING = { body: 13.2, small: 11.6 };

export class PdfBuildError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'PdfBuildError';
    this.cause = cause;
  }
}

// Used only when the embedded font cannot load. Strips accents and folds punctuation to ASCII.
export function toAscii(value) {
  return String(value ?? '')
    .replace(/[đ]/g, 'd').replace(/[Đ]/g, 'D')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-').replace(/…/g, '...').replace(/•/g, '-')
    .replace(/[✓]/g, 'v').replace(/[≤]/g, '<=').replace(/[≥]/g, '>=')
    .replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g, '?');
}

function bytesToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

async function loadFonts() {
  const fetched = await Promise.all(Object.entries(FONT_FILES).map(async ([style, url]) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`font ${style} returned ${response.status}`);
    return [style, bytesToBase64(await response.arrayBuffer())];
  }));
  return Object.fromEntries(fetched);
}

// The page renderer. It walks the blocks, starts a new page when a block will not fit, and draws
// the footer on every page once the page count is known.
function createRenderer(doc, { fallback }) {
  const fit = (value) => (fallback ? toAscii(value) : value);
  const state = { y: PAGE.margin, pages: 1 };
  const measure = (value, size = SIZE.body, style = 'normal') => {
    doc.setFont(FAMILY, style);
    doc.setFontSize(size);
    return doc.getTextWidth(fit(value));
  };
  const newPage = () => { doc.addPage(); state.pages += 1; state.y = PAGE.margin; };
  const ensure = (height) => { if (state.y + height > BOTTOM) newPage(); };
  const color = (rgb) => doc.setTextColor(...rgb);
  const write = (value, x, baseline, size, style, rgb) => {
    doc.setFont(FAMILY, style);
    doc.setFontSize(size);
    color(rgb);
    doc.text(fit(value), x, baseline);
  };

  // Paragraph with widow and orphan control. Lines flow across pages without leaving one line alone.
  function paragraph(value, { x = PAGE.margin, width = CONTENT_WIDTH, size = SIZE.body, leading = LEADING.body, style = 'normal', rgb = INK } = {}) {
    const lines = wrapText(value, width, (line) => measure(line, size, style));
    const drawLines = (chunk) => {
      chunk.forEach((line, index) => write(line, x, state.y + size + index * leading, size, style, rgb));
      state.y += chunk.length * leading;
    };
    let rest = lines;
    while (rest.length) {
      const room = Math.floor((BOTTOM - state.y) / leading);
      if (rest.length <= room) { drawLines(rest); break; }
      if (room < 2) { newPage(); continue; }
      const { head, tail } = splitLines(rest, room);
      drawLines(head);
      rest = tail;
      newPage();
    }
    state.y += 5;
  }

  // A caption is kept with the first two lines of the text under it, so a label never sits alone at a page foot.
  function caption(value) {
    ensure(13 + 2 * LEADING.body);
    write(value.toUpperCase(), PAGE.margin, state.y + SIZE.caption, SIZE.caption, 'bold', MUTED);
    state.y += 13;
  }

  function subhead(value) {
    ensure(34);
    const lines = wrapText(value, CONTENT_WIDTH, (line) => measure(line, SIZE.subhead, 'bold'));
    lines.forEach((line, index) => write(line, PAGE.margin, state.y + SIZE.subhead + index * 14, SIZE.subhead, 'bold', INK));
    state.y += lines.length * 14 + 3;
  }

  function section(title) {
    ensure(70);
    state.y += 8;
    write(title, PAGE.margin, state.y + SIZE.section, SIZE.section, 'bold', INK);
    state.y += SIZE.section + 5;
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.6);
    doc.line(PAGE.margin, state.y, PAGE.margin + CONTENT_WIDTH, state.y);
    state.y += 9;
  }

  function header(block) {
    write(block.product, PAGE.margin, state.y + 18, 18, 'bold', INK);
    write(block.kicker, PAGE.margin + CONTENT_WIDTH - measure(block.kicker, SIZE.small), state.y + 12, SIZE.small, 'normal', MUTED);
    state.y += 28;
    const title = block.title || '';
    if (title) { write(title, PAGE.margin, state.y + SIZE.title, SIZE.title, 'bold', INK); state.y += 30; }
    const cols = Math.max(1, block.meta.length);
    const colWidth = CONTENT_WIDTH / cols;
    block.meta.forEach(([label, value], index) => {
      const x = PAGE.margin + index * colWidth;
      write(label.toUpperCase(), x, state.y + SIZE.caption, SIZE.caption, 'bold', MUTED);
      const lines = wrapText(value, colWidth - 10, (line) => measure(line, SIZE.body, 'normal'));
      lines.slice(0, 2).forEach((line, lineIndex) => write(line, x, state.y + 24 + lineIndex * 12, SIZE.body, 'normal', INK));
    });
    state.y += 46;
    doc.setDrawColor(...INK);
    doc.setLineWidth(1);
    doc.line(PAGE.margin, state.y, PAGE.margin + CONTENT_WIDTH, state.y);
    state.y += 14;
  }

  function score(block) {
    ensure(120);
    write(block.label.toUpperCase(), PAGE.margin, state.y + SIZE.caption, SIZE.caption, 'bold', MUTED);
    state.y += 14;
    write(String(block.score), PAGE.margin, state.y + SIZE.score, SIZE.score, 'bold', INK);
    const big = measure(String(block.score), SIZE.score, 'bold');
    write(`/ ${block.max}`, PAGE.margin + big + 6, state.y + SIZE.score, SIZE.subhead, 'normal', MUTED);
    state.y += SIZE.score + 8;
    paragraph(block.notice, { size: SIZE.small, leading: LEADING.small, rgb: MUTED });
  }

  function table(block) {
    const colWidths = [CONTENT_WIDTH * 0.46, CONTENT_WIDTH * 0.16, CONTENT_WIDTH * 0.38];
    const xs = [PAGE.margin, PAGE.margin + colWidths[0], PAGE.margin + colWidths[0] + colWidths[1]];
    ensure(24 + 14 * 2);
    state.y += 6;
    block.columns.forEach((name, index) => write(name.toUpperCase(), xs[index], state.y + SIZE.caption, SIZE.caption, 'bold', MUTED));
    state.y += 12;
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.5);
    doc.line(PAGE.margin, state.y, PAGE.margin + CONTENT_WIDTH, state.y);
    state.y += 4;
    for (const row of block.rows) {
      const nameLines = wrapText(row.cells[0], colWidths[0] - 12, (line) => measure(line, SIZE.body, 'normal'));
      const height = Math.max(nameLines.length * LEADING.body, 14) + 8;
      ensure(height);
      nameLines.forEach((line, index) => write(line, xs[0], state.y + SIZE.body + index * LEADING.body, SIZE.body, 'normal', INK));
      write(row.cells[1], xs[1], state.y + SIZE.body, SIZE.body, 'bold', INK);
      const barX = xs[2];
      const barWidth = colWidths[2] - 12;
      doc.setFillColor(...TRACK);
      doc.rect(barX, state.y + 3, barWidth, 6, 'F');
      doc.setFillColor(...INK);
      doc.rect(barX, state.y + 3, barWidth * barFraction(row.score, row.max), 6, 'F');
      state.y += height;
      doc.setDrawColor(...TRACK);
      doc.setLineWidth(0.4);
      doc.line(PAGE.margin, state.y - 4, PAGE.margin + CONTENT_WIDTH, state.y - 4);
    }
    state.y += 8;
  }

  function indented(value, { marker = '', size = SIZE.body, rgb = INK, style = 'normal' } = {}) {
    const x = PAGE.margin + 16;
    const width = CONTENT_WIDTH - 16;
    if (marker) write(marker, PAGE.margin, state.y + size, size, 'bold', MUTED);
    paragraph(value, { x, width, size, leading: LEADING.body, rgb, style });
  }

  function pair(block) {
    caption(PDF_COPY.labels.was);
    paragraph(block.was || '-', { rgb: MUTED });
    caption(PDF_COPY.labels.now);
    paragraph(block.now || '-', { style: 'bold' });
  }

  function draw(block) {
    switch (block.type) {
      case 'header': return header(block);
      case 'score': return score(block);
      case 'table': return table(block);
      case 'section': return section(block.text);
      case 'subhead': return subhead(block.text);
      case 'caption': return caption(block.text);
      case 'labelled':
        if (block.label) caption(block.label);
        return paragraph(block.text);
      case 'paragraph': return paragraph(block.text, block.style === 'muted' ? { rgb: MUTED, size: SIZE.small, leading: LEADING.small } : {});
      case 'quote': return indented(block.text, { rgb: MUTED, size: SIZE.body });
      case 'numbered': return indented(block.text, { marker: `${block.index}.` });
      case 'bullet': return indented(block.text, { marker: '•' });
      case 'pair': return pair(block);
      case 'note': return paragraph(block.text, { rgb: MUTED, size: SIZE.small, leading: LEADING.small });
      default: return undefined;
    }
  }

  function footer(total, notice) {
    for (let page = 1; page <= total; page += 1) {
      doc.setPage(page);
      doc.setDrawColor(...RULE);
      doc.setLineWidth(0.5);
      doc.line(PAGE.margin, PAGE.height - 58, PAGE.margin + CONTENT_WIDTH, PAGE.height - 58);
      write(notice, PAGE.margin, PAGE.height - 44, SIZE.footer, 'normal', MUTED);
      const label = `${PDF_COPY.labels.footerPage} ${page} ${PDF_COPY.labels.footerOf} ${total}`;
      write(label, PAGE.margin + CONTENT_WIDTH - measure(label, SIZE.footer), PAGE.height - 44, SIZE.footer, 'normal', MUTED);
    }
  }

  return { draw, footer, state };
}

// Builds the jsPDF document. Exported so the rendering can be checked without a download.
export async function buildReportPdf(report, meta = {}) {
  const { jsPDF } = await import('jspdf');
  let fonts = null;
  try {
    fonts = await loadFonts();
  } catch {
    fonts = null;
  }
  const fallback = !fonts;
  const { blocks, replaced } = buildPdfDocument(report, meta);
  if (replaced) blocks.push({ type: 'note', text: PDF_COPY.labels.replacedNote });
  if (fallback) blocks.unshift({ type: 'note', text: PDF_COPY.labels.fallbackNote });

  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  if (fonts) {
    doc.addFileToVFS('Inter-Regular.ttf', fonts.normal);
    doc.addFont('Inter-Regular.ttf', FAMILY, 'normal');
    doc.addFileToVFS('Inter-Bold.ttf', fonts.bold);
    doc.addFont('Inter-Bold.ttf', FAMILY, 'bold');
  } else {
    // Built-in Helvetica stands in for the family, so the same layout code runs without the font file.
    const setFont = doc.setFont.bind(doc);
    doc.setFont = (family, style) => setFont(family === FAMILY ? 'helvetica' : family, style === 'bold' ? 'bold' : 'normal');
  }
  doc.setProperties({ title: `${PDF_COPY.product} report`, creator: PDF_COPY.product });

  const renderer = createRenderer(doc, { fallback });
  blocks.forEach((block) => renderer.draw(block));
  renderer.footer(renderer.state.pages, fallback ? toAscii(PDF_COPY.notice) : PDF_COPY.notice);
  return { doc, fallback, pages: renderer.state.pages, replaced };
}

// Creates and downloads the report. Throws PdfBuildError with the real cause, so the caller can show it.
export async function exportPdf(report, { name = 'writer-report', answer = '', timeLimit = '', date = '' } = {}) {
  let built;
  try {
    built = await buildReportPdf(report, { answer, timeLimit, date });
  } catch (error) {
    throw new PdfBuildError(`The PDF could not be built: ${error?.message || 'unknown error'}.`, error);
  }
  try {
    built.doc.save(`${name}.pdf`);
  } catch (error) {
    throw new PdfBuildError('The PDF was built but could not be downloaded. Check your browser download settings and try again.', error);
  }
  return { fallback: built.fallback, pages: built.pages, replaced: built.replaced };
}
