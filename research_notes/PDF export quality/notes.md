# PDF export quality: research notes

Scope: what the two reference skills do, what Writer can reuse, and what does not fit a Vercel serverless deployment.
Sources read: Claude's `pdf` skill (SKILL.md, the scripts folder listed, not every script) and the user's `pdf-design` skill (SKILL.md, `build/render.py` lines 1-90). `references/` and `templates/` were not opened.

## Claude's pdf skill

- It is a toolbox, not a design system. It covers pypdf, pdfplumber, reportlab, qpdf, pdftk, OCR, watermarks and forms.
- Creation is reportlab (Canvas for fixed layouts, Platypus for flowing documents with `Paragraph`, `Spacer` and `PageBreak`).
- Useful rule: never put Unicode sub- or superscript characters in a built-in font. They render as boxes. The skill uses markup (`<sub>`, `<super>`) instead. The same reasoning applies to our PDF: a font must cover every code point we draw.
- Reuse: the glyph-coverage lesson and the advice to use a real font. Not reusable: reportlab itself (Python, not in the Node bundle).
- Fit on Vercel: poor for this app. The export is in the browser, and a Python runtime would add a second service.

## The pdf-design skill (user's own)

What it does, and why:

1. Answer-first titles. Each page states a finding. Reason: readers stop after titles.
2. One focal element per page and a weight rhythm (one dark block, light panels, white space).
3. Numbers set large with an evidence tag and a source line. Scorecards say "evidence verified, score is judgement". This matches Writer's honesty rule (practice estimate, no official score).
4. Type: 8 pt is the floor for every run, including tags, table headers and footers. Body 8.8 to 9.4 pt at line height 1.5.
5. Colour carries meaning, and every meaning is also in words (greyscale-safe).
6. Fixed-size A4 page sections with a running header and footer; footer on every page with "Page x of y".
7. Embedded fonts only. Checked with PyMuPDF `get_fonts()`.
8. Automated checks after each render (`build/render.py`): SVG viewBox width no wider than the content width, page count and A4 size, every font embedded and no fallback family, no text under 8 pt, lowest body text above the footer zone, nothing past the side margins (text, shapes and a raster scan of the margin strips).
9. The render path is headless Chrome printing HTML (`--print-to-pdf`), with PyMuPDF for checks. This is a desktop tool chain.

What Writer can reuse:
- The 8 pt floor, page-number and footer rules, and "one focal element per page" for layout.
- The automated checks as a model. Writer's tests check the text-sanitising and layout logic, and the sample PDFs were rasterised and inspected (see the report).
- The "evidence verified, score is judgement" wording, adapted to "practice estimate" (Writer's existing notice).

What does not fit:
- Headless Chrome printing (approach b or c) needs a Chromium binary. `@sparticuz/chromium` plus `puppeteer-core` is about 50 MB and cold-starts slowly in a serverless function, so it is a poor fit for a one-click export on the default 300 s function budget, and it adds a runtime dependency. Not chosen.
- PyMuPDF and the Python checks are not available on Vercel for this app. Their checks were rebuilt as Node unit tests plus a manual raster inspection.

## Architecture comparison (measured where possible)

| Option | Result | Verdict |
|---|---|---|
| Current: html2canvas screenshot, then JPEG slices into jsPDF | Raster pages. Measured in Chrome: 8-page long test, 4.77 MB output, 1.2 s. Canvas limits: in desktop Chrome a canvas 1,568 px wide and 70,000 px tall returned no image (`data:,`), while 40,000 px worked, so a very tall screenshot can hit the limit. Errors are swallowed in the catch block. | Replace |
| (a) jsPDF with an embedded Unicode TTF subset, vector text | Subset of Inter (OFL) covering Latin, Latin Extended-A/B and Latin Extended Additional (Vietnamese): 92.5 KB regular, 92.9 KB bold, loaded only on export. Output: 25 KB to 37 KB for the sample reports, 1 to 7 pages, 9 to 33 ms in Node. Text stays selectable. No canvas, so no canvas limits. | **Chosen** |
| (b) print-optimised HTML and browser print | Full typography and Unicode, but the learner gets a print dialog, not a `.pdf` download. Fails the product requirement, so only used as the fallback path. | Fallback text only |
| (c) server-side Chromium on Vercel | Adds about 50 MB of function size, cold starts and a 300 s cap. Not needed for a single-column report. | Rejected |
| (d) pdf-lib or pdfkit server-side with embedded fonts | Works and would avoid the browser, but the report needs the learner's text and the client already has it, so it would send answers to the server again, and it adds a function. | Rejected for now |

## Font decision

- Inter subset built with fonttools (`pyftsubset`) and the unicode ranges listed in `client/src/lib/pdfText.js` (`FONT_COVERAGE`). Verified: every Vietnamese vowel and tone mark (ắ ằ ẳ ẵ ặ, ế, ố, ư and the rest), Đ and đ, curly quotes, em dash, ellipsis, euro, check mark, the approximately-equal signs and the arrows used by the sample reports.
- Licence: SIL Open Font License 1.1, copied to `client/public/fonts/INTER-OFL.txt`.
- Not used: the fontsource packages already in the client are WOFF2 only, and jsPDF needs TTF. The expo-google-fonts Inter TTF package was the source.

## Open points

- Chrome's canvas limits still matter for any future raster element. The new export draws no raster.
- A Vercel deployment needs no env var or setting change. The client build copies `client/public/fonts` into `client/dist/fonts`. The committed `client/dist` must be rebuilt by the lead.
