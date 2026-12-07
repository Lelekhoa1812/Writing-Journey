# Mission: LLM quality of the desk

Make grading, question generation and the tutor measurably better, then keep them there.
Every change ships only when a benchmark shows it is better, or no worse, than the last baseline.

Loop: Investigate, Design, Implement, Execute, Test, Evaluate, Audit, Repair, Refine, Revalidate.

## How quality is measured

| Slice | Benchmark | Command | Pass bar |
|---|---|---|---|
| Grader | Ordinal ladder: 5 degradation levels, padded, off-topic, retest per task | `node eval/run.js` | 0 monotone violations, padding never rewarded, off-topic gap >= 0.2 of scale, retest SD <= 0.05 |
| Questions | Fit checks, diversity, answer-key hygiene | `node eval/questions.js` (to build) | 0 defects per 20 items, duplicate rate < 5% |
| Tutor | Golden rule Q&A and tool-call accuracy | `node eval/tutor.js` (to build) | 100% on published limits, >= 90% tool selection, 0 invented numbers |
| Unit | Code paths | `npm test` | all green |

`eval/` costs real model calls and is never part of `npm test`. Results go to `eval/results/` (ignored by git).
Truth in the grader benchmark is ordinal. No official score is claimed.

## Backlog

### Grader
- [x] Baseline all 8 tasks (ladder, padding, off-topic, retest). Result: 0 violations, spearman 0.98, padding and off-topic punished, retest SD 0.
- [x] Quote-first examiner prompt with the full IELTS ladder (tried as v2). REJECTED: 1 monotone violation, padding no longer penalised, retest SD 0.01. The existing shape stays.
- [x] Show the full IELTS band ladder. Rejected with v2 above.
- [x] Multi-sample median (3 samples, temp 0.5) tried on ELLIPSE: Spearman 0.77 to 0.795, within run-to-run noise at 3x the calls. Not adopted (`WJ_SAMPLES` stays opt-in).
- [x] Absolute calibration against ELLIPSE (CC BY 4.0, `node eval/ellipse.js`). Baseline: Spearman 0.74 to 0.77, QWK 0.33 to 0.40, grader about 1.1 lower than humans, top end compressed (human 4 and 5 both score about 2 to 2.6). Rubric differs from ELLIPSE's, so ranking is the transferable signal.
- [x] ELLIPSE by exam (`node eval/ellipse.js --exam TOEFL|TOEIC|IELTS`, 54 essays each, stratified). TOEFL baseline Spearman 0.74 to 0.77. TOEIC Spearman 0.77, QWK 0.29, grader 1.31 low, top separation 1.15. IELTS Spearman 0.84, QWK 0.54, but its band scale is 0 to 9, not 1 to 5, so its offset, fit and per-level numbers are not comparable and are not claimed.
- [x] Calibration anchors per band (few-shot), tested as an opt-in benchmark flag (`node eval/ellipse.js --exam <EXAM> --anchors 1`). One human-rated exemplar per level 2 to 5, from essays outside the 54-essay sample. Result, same sample, unanchored vs anchored:
  - TOEFL: Spearman 0.79 to 0.77, QWK 0.40 to 0.44, meanSigned -1.11 to -0.94, fitMae 0.56 to 0.60, top separation 1.45 to 1.37. Mixed; no clear gain.
  - TOEIC: Spearman 0.77 to 0.81, QWK 0.29 to 0.37, meanSigned -1.31 to -1.17, fitMae 0.52 to 0.50, top separation 1.15 to 1.35. Better on most measures, but n=54 and the exemplars come from the same corpus, so this is suggestive only.
  - Larger held-out check (TOEIC, 126 essays, seed 23, same essays both arms): unanchored Spearman 0.812, QWK 0.301, meanSigned -1.35, fitMae 0.45, top separation 1.24; anchored Spearman 0.828, QWK 0.349, meanSigned -1.21, fitMae 0.454, top separation 1.35. Gains are inside run-to-run noise and fitMae is not better, so the bar is not met.
  - Decision: not wired into production. The offset of about 1 point remains, so the gap is not a prompt-anchoring problem alone. Next step is a larger held-out sample before any change ships.
- [x] Evidence fidelity: raw verbatim rate 0.37, now 0.99 after one prompt line. The validator also snaps near misses to the real sentence and drops invented quotes.
- [ ] Reduce evaluation latency. Measured live on three runs (IELTS Task 2, TOEFL, TOEIC): 16 to 39 s wall time. The 90 s figure is out of date. Critical path: input analysis, then the Correction Coach (10 to 32 s), then Diagnosis (9 to 27 s). Score streaming is built (`/evaluate?stream=1`, shipped in ba35b5f). One production run (IELTS Task 2, 48 s total): the score arrived at 42 s and the full report at 48 s. The earlier estimate of a 5 to 9 s first result was wrong: the score waits for input analysis and the examiner, so streaming saves only the wait for the slowest sibling step. Cutting time-to-score needs the examiner to start sooner, which is not done.
  - Measured after the atomic claim (4 live runs: IELTS ×3, PTE ×1): time to first score 13 to 22 s; input analysis 2 to 4 s; examiner 10 to 18 s; Correction Coach 37 to 53 s (the step that sets the full report, 45 to 75 s). Analysis is 10 to 20% of time-to-score. Starting the examiner in parallel would save about 2 to 4 s, and the examiner reads the analysis (`Known analysis`, `visualFacts`) for chart and photo tasks, so it has a quality cost. Not shipped. The user chose to keep the current order (analysis, then examiner), so the examiner keeps its analysis context.

### Questions
- [x] Anti-repeat: code-picked theme from a taxonomy (`services/topics.js`) skipping a 14-theme recent ring. Mean similarity 0.33 to 0.15, identical IELTS charts 4 of 4 to none. Live check of 8 parallel IELTS Task 2 items found 2 with the same opening (Jaccard 0.73), because the ring was read before any request wrote to it. Fixed: the theme is reserved before the model call, and essay openings are rejected when they overlap a recent one (lexical, no embeddings). Sequential requests: 4 of 4 distinct, no fallback. Residual: a burst of simultaneous requests from one learner can still collide. Closed by the atomic claim (below).
- [x] Atomic topic claim: each theme is claimed with a 60-second Redis `SET NX` (memory fallback when Redis is off, Redis errors count as "allowed"). A request that loses the claim picks again from the rest, up to ten rounds. Tests: 2 new, including six parallel reservations that must get six topics (the test pins the random pick, so it fails without the claim). Production (`memory.redis: true`): two batches of 8 parallel IELTS Task 2 generations, 8 of 8 distinct topics in each, against the earlier 2 duplicate openings in 8.
- [ ] Deterministic checks: readability and CEFR word-list band per task, chart plausibility, overview exists.
- [ ] Vision or PNG fit check for rendered charts.
- [ ] TOEIC Q1-5 picture: render a scene rather than describe one.
- [x] Question benchmark script (`node eval/questions.js`). Baseline: fallback 9%, TOEIC Q8 100% fallback, IELTS Task 1 identical 4 of 4.

### Tutor and agent
- [x] Golden rule Q&A set (`node eval/tutor.js`, 22 cases, pass^k). Baseline pass^2 0.73.
- [x] Numeric grounding guard, reference-guided claim check and known-trap lint (`services/guard.js`).
- [x] PTE traits no longer called half-bands. Tutor invented 73 out of 90 at baseline; now refused.
- [ ] Memory: keep verbatim learner facts, not only rolling summaries (summaries drop qualifiers; KV-LTM preprint).
- [ ] Bi-temporal memory: valid-from and superseded-by, so stale advice is retired.
- [ ] Optional pgvector recall on Neon with a 1024-dim NIM embedding. Verify the model is current first.

### Product defects carried over
- [x] Generating, marking and error state are keyed per task.
- [x] Read-aloud limit raised to 3000 characters (chunked, 60 s budget).
- [x] Rate limiter counts in process when Redis errors; stale windows pruned; in-memory attempts, memories and questions capped.
- [x] Questions are also cached in Redis, so a Build set stays markable while Postgres is down.
- [x] README screenshots replaced for the new UI (`docs/screenshots/desktop-home.png`). Phone layout checked at 375 px in the built-in browser: no overflow; the task strip scrolls sideways by design.

### Product round 2 (user requests, shipped)
Each item ran in its own worktree branch; the lead merged, rebuilt `client/dist`, tested, pushed and deployed.
- [x] Task names fit on one line on every screen and width (title spans the row, time label on row 2).
- [x] Logo reshaped as a pen nib with an amber dot; favicon set at 16, 32 and 180 px.
- [x] Copy changes: Planner note, Scored by a specialist agent against official grading standards, Question Generator, Prompt my own question, Generate a question, My Answer.
- [x] Rebrand Writing Journey to Writer project-wide. `wj` storage identifiers (localStorage, Redis, Postgres, cookie) keep their prefix so learner data is not orphaned.
- [x] Picture tasks get a real, validated, licensed photo (Pixabay with a 9-key pool, Openverse, Wikimedia Commons; DuckDuckGo only when licence-filtered). SSRF-safe fetch, vision validation, text fallback. Pixabay bytes are stored on our side (terms forbid hotlinking), searches cached 24 h.
- [x] Collapsible left panel, persisted (`wj-panel-collapsed`, Ctrl/Cmd+\\).
- [x] PDF export rebuilt client-side (jsPDF, embedded Inter). Root cause of the original error was not proven; real-user verification still open.

#### Picture tuning (this round)
- Picture-first redesign: the validator accepts any clear, safe, real everyday photo and derives the scene and the two key words from it; the item text is rebuilt from that. Live hit rate 95% (19 of 20 scenes, four runs), against 55 to 70% when the picture had to match a generated scene. Hit rate is noisy: the same configuration measured 55 to 85% across runs, so differences under about 15 points are not evidence.
- Rejected: a two-check validator (scene match, then key-word fit). Hit rate fell to 40 to 45% and its precision labels were made by the same model family.
- Quality sample, 12 live items viewed by eye: 12 of 12 pictures match their description and key words. Weak spots: 4 of 12 are very dark or black and white (bicycle shop, bus shelter at night, subway platform, chestnut seller). One photo appeared twice in a burst of 12 parallel requests; fixed with a recent-picture ring (`avoid`, last 14 pictures).
- Shipped: dark and monochrome photos are hard rejections (`HARD_FLAGS`). Benchmark on the 12 saved photos (`node -r dotenv/config eval/picture_quality.js <dir>`): dark or monochrome photos rejected 4 of 4 in both runs; bright photos rejected 2 then 1 of 8 (one whiteboard with readable formulas, blocked by the existing text rule). Production after deploy: 12 of 12 found, 10 from Pixabay.
- Open (none on the picture side). Pixabay keys 1 to 6 are on Vercel production and each returns 200 from Pixabay. Keys 7 to 9 are blank in the local `.env`, so they are not on Vercel yet. After the redeploy, production serves Pixabay pictures alongside Openverse and Wikimedia (live check: 5 of 12 parallel requests from Pixabay, 12 of 12 found, 12 distinct photos).

## Evidence base

Notes live in `research_notes/LLM grading and tutoring quality/`. Items marked [UNVERIFIED] there must be confirmed against a primary source before they drive a decision.

### Live quality pass (this round, production)
- [x] IELTS off-topic attempt scored 0.0 on every criterion. IELTS band 0 means no attempt, so the examiner now floors attempted criteria at 1 (rubric line plus normaliser; test in `exams.test.js`). Re-marked on production: 1 on all four.
- [x] PTE overview restated marks wrongly in 2 of 4 runs ("6.0 in Form" with Form 2 of 2; "all at or above 7.0"). The synthesis agent now receives the marks as "score of max" and may quote only those. Four re-runs: the marks are correct in all four.
- [x] Live check of all four exams on production, with each exam's own default target (IELTS 7.0, PTE 65, TOEFL 5.0, TOEIC 150): scores IELTS 7/9, PTE 26/26 trait points, TOEFL 4/5, TOEIC 3/5. Overviews agree with the marks. Marking took 38 to 67 s. A first pass had sent 7.0 for every exam, which is a harness error, not a product defect.
- [x] Browser audit: 375 px has no horizontal overflow and no tap target under 32 px; light and dark themes pass WCAG AA for the sampled text. Open: the smallest UI text is 11 px, and on a phone the task setup fills the first screen above the question generator.
- [x] Streamed marking verified on production: score at 10 to 42 s, full report at 40 to 48 s; the partial screen hides Overview and disables PDF until the report is complete. A failing stream ends with an error event (test in `api.test.js`).
- [x] Grader offset: kept at no shift (decided again with the user). Anchors stay opt-in.
- [ ] Pixabay keys 7 to 9: still blank; the user chose to leave them for later. Keys 1 to 6 are live.

## Log

- ELLIPSE downloaded (train split, 9.9 MB, CC BY 4.0 per the repository README) into `eval/data/` (git-ignored). Two identical baseline runs differed by 0.03 Spearman, so differences under about 0.05 are noise at n=58.

- Questions: TOEIC Q8 always fell back because the validator demanded a trailing question mark; real prompts end in a directive. Fixed. TOEFL Build rejected the whole set for one bad tile; now keeps valid items and fills gaps from stock. TOEFL discussion cuts a professor post at its question. TOEIC email gets the standard ETS directions when the model omits them. At moderate load fallback is 0 of 30.
- ELLIPSE by exam: the same 54 stratified essays scored under TOEFL, TOEIC and IELTS prompts. Only TOEFL and TOEIC are on a 0 to 5 scale, so only those offsets are read as calibration. IELTS returns bands (0 to 9); its ranking is informative (Spearman 0.84) but its absolute numbers are not. Next step is an anchored scale mapping per exam, decided before any further tuning.
- Burst load: six parallel generations exhausted the key pool and the last tasks fell back to stock items. Graceful, but a queue or a retry after cooldown would serve better.

- Benchmark harness built (`eval/`), `scoreEssay` exported for score-only runs.
- Harness bug found and fixed: job offsets were computed before jobs were queued, so every case read case 1's results. Identical rows across cases is the tell.
- Degrader rebuilt to inject a fixed count of errors per 100 words, so one-sentence items are damaged at every level.
- Tutor: baseline pass^2 0.73 (invented a PTE 10 to 90 score, called the TOEFL section 0 to 5). Rules tool now returns reporting rules and PTE form gates. The slm fact-checker is flaky in the loop, so the highest-risk confusions are caught by a deterministic lint first.
- Datasets for absolute calibration: no clean option. ELLIPSE is the best fit but its licence is unverified; the HuggingFace IELTS sets may carry LLM-generated labels; Write & Improve and BEA-2019 bar commercial use. Needs a decision before anything is downloaded.

- Live quality pass: the off-topic 0.0 score, the PTE overview mismatch and the topic repeat were all found by running the production site, not by the test suite. The suite passed at each step. Keep running live checks after any change to grading prompts.
