# Writer

Writer is a practice desk for the writing sections of four English exams: **IELTS** (Academic and General Training), **PTE** (Academic and Core), **TOEFL iBT** (2026 format) and **TOEIC Writing**. It generates exam-format questions, marks an answer against each exam's published criteria, returns corrections, a model answer and a practice plan, reads results aloud, and keeps a tutor chat that remembers the learner.

Live demo: https://writer-three-mocha.vercel.app

![The Writer desk on desktop: the task setup panel on the left, the question generator and answer sheet on the right](docs/screenshots/desktop-home.png)

## Naming

The product is called Writer. Its storage and protocol identifiers keep the `wj` prefix (localStorage keys `wj-*`, Redis keys `wj:*`, Postgres tables `wj_*`, the `wj_lid` cookie and `WJ_*` variables), because renaming them would orphan existing learner data and configuration.

## What it does

- **Exam-faithful questions.** Each question follows the exam's wording and structure. IELTS Academic Task 1 charts are drawn by the server from validated data, and the figures are computed by code. TOEFL Build a Sentence is a tile builder. Topics are chosen in code and skip the 14 most recent themes for that list.
- **Marking that follows each exam.** IELTS scores four criteria as whole bands from 0 to 9 and rounds their mean to the nearest half band. PTE uses integer trait points that add up, with the Content and Form gates and the word-count rules. TOEFL and TOEIC give one holistic score on the published task scale. All scores are practice estimates. The desk does not convert to official reporting scales (TOEFL 1 to 6, TOEIC 0 to 200, PTE 10 to 90).
- **Specialist agents.** Input analysis, examiner, diagnosis, correction, model answer, learning plan and synthesis run as separate agents, each with a JSON contract. Code measures word and sentence counts; models do not count. Build a Sentence is marked by code against a keyed sentence, and an agent writes the explanations only.
- **Chart images.** An IELTS chart image can be attached to a submission. A vision model reads it.
- **A tutor with bounded memory.** See [Tutor and guard](#tutor-and-guard).
- **Read aloud.** Fish Audio speech for the question, the report overview and model answer, the stimulus, and chat replies.
- **PDF mark sheets.** A mark sheet exports to PDF in the browser.

## Exam coverage

Tasks are defined once in `services/examConfig.js`. The prompts, validators, scorer and interface all read that file.

| Exam | Track | Tasks | Scoring |
|---|---|---|---|
| IELTS | Academic | Task 1 visual report (chart), Task 2 essay (250 words) | Four criteria, 0 to 9 whole bands (TR, CC, LR, GR). Task band is their mean, rounded to the nearest half band. |
| IELTS | General Training | Task 1 letter (150 words), Task 2 essay (250 words) | As above |
| PTE | Academic | Summarize Written Text (one sentence, 5 words minimum), Write Essay (200 words minimum) | Gated trait points. Summary 0 to 9, essay 0 to 26. |
| PTE | Core | Summarize Written Text (25 words minimum), Write Email (50 words minimum) | Gated trait points |
| TOEFL iBT | iBT 2026 | Build a Sentence (10 items on the real test, 5 in the practice set), Write an Email, Write for an Academic Discussion (100 words minimum) | Build a Sentence: one point per correct sentence, marked by code. Email and Discussion: 0 to 5, holistic. |
| TOEIC | Writing | Questions 1 to 5 picture sentences, Questions 6 and 7 email replies, Question 8 opinion essay (300 words minimum) | Holistic: 0 to 3, 0 to 4 and 0 to 5 respectively |

## Architecture

- `index.js`: the Express server. Routes, learner cookie, input caps, rate limits, request deadlines, and it serves `client/dist`.
- `services/orchestrator.js`: the marking, question-generation and tutor entry points. It runs the agent pipelines.
- `services/nimClient.js`: the NVIDIA NIM key pool, model chains and the tool loop.
- `services/agent.js` and `services/guard.js`: tutor turns, tools, memory compaction, and grounding and claim checks.
- `services/examConfig.js`: the single registry of exams, tracks, tasks, traits and limits. `rubric.js`, `prompts.js`, `validators.js`, `score.js`, `questions.js`, `topics.js` and `diagram.js` read it.
- `services/tts.js`: Fish Audio speech with a key pool.
- `services/store.js`: Upstash Redis and Neon Postgres, with an in-process fallback.
- `services/azureClient.js`: holds `runJsonAgent`, the JSON agent runner the orchestrator uses. Its Azure client factory (`createAzureClient`) is not called by the app.
- `client/`: the React 19 interface, built with Vite 6 and styled with Tailwind CSS 4.
- `eval/`: the benchmark harness. It makes real model calls.
- `scripts/nim-probe.js`: checks that each NIM model answers and makes a tool call.
- `test/`: the Node test suites.
- `reports/` and `research_notes/`: the scoring research behind the exam model.

## Providers and models

**NVIDIA NIM** serves all text and vision calls through its OpenAI-compatible endpoint, `https://integrate.api.nvidia.com/v1`. Each key is paced at 30 requests a minute. A failed attempt moves on to another key or model. One call makes at most 7 attempts and stops within its time budget. Thinking is off. The model chains are in `services/nimClient.js`:

- Main chain (scoring, diagnosis, correction, model answer): `nvidia/nemotron-3-ultra-550b-a55b`, `nvidia/nemotron-3.5-super-vl-120b-a12b`, `poolside/laguna-xs-2.1`, `z-ai/glm-5.3-flash`
- Fast chain (input analysis, learning plan, synthesis, question writing, tutor): `poolside/laguna-xs-2.1`, `nvidia/nemotron-3-ultra-550b-a55b`, `z-ai/glm-5.3-flash`
- Vision chain (used when an image is attached): `nvidia/nemotron-3.5-super-vl-120b-a12b`, `nvidia/nemotron-3-ultra-550b-a55b`, `poolside/laguna-xs-2.1`

**Fish Audio** serves speech from `https://api.fish.audio/v1/tts`. The default model is `s3-pro-free`. Text is cleaned of markup, read up to 3,000 characters, and sent in chunks of about 420 characters.

## Storage

Each store falls back to in-process memory when its variables are not set. The app and the tests therefore run without credentials. In-process state is lost on restart and is not shared between instances.

**Upstash Redis** (REST) holds hot state:

| Key | Holds | Lifetime |
|---|---|---|
| `wj:s:{learnerId}:{sessionId}:turns` | The last 24 chat turns | 3 days |
| `wj:s:{learnerId}:{sessionId}:summary` | The rolling summary of older turns (at most 2,400 characters) | 3 days |
| `wj:rl:{bucket}:{window}` | Rate-limit counters | Window length plus 5 seconds |
| `wj:th:{list}` | The 14 most recent themes for each topic list | 9 days |
| `wj:q:{questionId}` | A copy of each generated question | 3 days |

**Neon Postgres** holds durable state in four tables, created on first use:

- `wj_learners`: learner id, creation time and last seen.
- `wj_attempts`: one row per marked attempt, with exam, task, score, traits, word count and priorities.
- `wj_memories`: facts the tutor was asked to remember. The 40 most recent are kept for each learner.
- `wj_questions`: generated questions, so a set can be marked later.

`DELETE /memory` removes the learner's Redis session keys, attempts, memories and learner row.

## Configuration

Copy `.env.example` to `.env` for local work. `.env` is git-ignored. Never commit keys. The table lists names only.

| Variable | Purpose |
|---|---|
| `NVIDIA_NIM_API_KEY_1` to `_9` | NIM keys for marking, questions and the tutor. At least one is needed. `NVIDIA_NIM_API_KEYS` (comma-separated) is also read and tried first. |
| `FISH_AUDIO_API_KEY_1` to `_9` | Speech keys. Without them `/tts` returns 503. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Sessions, summaries and rate limits. Both are needed to use Redis. |
| `NEON_POSTGRES_URL` | Learner history, memories and saved questions. `DATABASE_URL` is read as a fallback. |
| `NIM_TIMEOUT_MS` | Timeout for one model attempt. Default 90000. |
| `NIM_LLM_ROLE`, `NIM_SLM_ROLE` | Override the main and fast roles. Any value other than `llm` or `slm` is used as a model ID ahead of the chain. |
| `FISH_AUDIO_TTS_MODEL` | Speech model. Default `s3-pro-free`. A paid model runs only when this is set. |
| `WJ_SAMPLES` | Examiner samples per essay in the benchmark scorer. Default 1. Not used by the server. |
| `WJ_DEBUG` | When set, logs store errors. |
| `WJ_IMAGES` | Set to `0` to skip the picture step for TOEIC picture items. |
| `WJ_IMAGE_ALLOW_UNLICENSED` | Set to `1` to let an unfiltered DuckDuckGo result through when the filtered search finds nothing. Those results have an unknown licence. Default off. |
| `WJ_IMAGE_BUDGET_MS` | Time limit for finding one picture, in milliseconds. Default 30000. |
| `PEXELS_API_KEY` | Optional. Adds Pexels as a picture source (Pexels licence, free commercial use, no attribution required; the attribution line links to Pexels). Off when unset. |
| `PIXABAY_API_KEY_1` to `PIXABAY_API_KEY_9` | Optional. Pixabay keys (Pixabay Content License). Requests rotate round-robin across the keys present, and a key that answers 429 or reports an empty rate-limit window is left alone until its reset (default 100 requests per 60 seconds per key). |
| `PIXABAY_API_KEYS` | Optional. Comma-separated list of Pixabay keys, combined with the numbered slots above. |
| `PIXABAY_API_KEY` | Optional. A single Pixabay key. Off when no Pixabay key variable is set. Following Pixabay's API terms, searches are cached for 24 hours and a chosen picture is downloaded and kept in our own store (Redis, up to 650 KB), then served from `/image/:id`; it is never hotlinked. |
| `WJ_PIXABAY_FIRST` | Pixabay ranks ahead of Openverse and Wikimedia Commons when a Pixabay key is set (default). Set to `0` to restore the older order. |
| `PORT` | HTTP port. Default 3000. |
| `NODE_ENV` | `production` marks the learner cookie `Secure`. Vercel sets `VERCEL`, which does the same. |

`GET /health` reports key counts and which stores are connected. It never prints a secret.

## Run it locally

```bash
npm install
npm run build   # installs client dependencies and builds client/dist
npm start       # http://localhost:3000
```

For client work, keep `npm start` running and, in a second terminal, run `npm --prefix client run dev`. Vite serves the interface on http://localhost:5173 and proxies the API routes to port 3000. Without `client/dist`, `/` returns 503 with a reminder to build. The API still works.

## Routes

Rate limits are per learner. The same limit applies per address at three times the learner figure. A limited request gets 429 with `Retry-After`.

| Route | Rate limit | Deadline | Purpose |
|---|---|---|---|
| `GET /health` | None | None | Key counts and store status |
| `GET /catalog` | None (cached 5 minutes) | None | Exams, tracks and tasks |
| `POST /generate-question` | 40 an hour | 270 s | A validated, format-checked question. Needs `mode` and `part`. |
| `POST /evaluate` | 20 an hour | 270 s | A mark sheet. Takes `answer` (12,000 characters at most), `question` (6,000), `notes` (2,000) and `image` (4 MB at most). Build a Sentence takes `answers` and a `questionId`. |
| `POST /chat-assist` | 40 every 10 minutes | 270 s | One tutor turn. `message` is 2,000 characters at most. |
| `POST /chat-reset` | None | None | Clears one chat session |
| `POST /tts` | 40 every 10 minutes | 90 s | MP3 speech. Accepts up to 6,000 characters and reads the first 3,000. |
| `GET /image/:id` | 240 every 10 minutes per learner | None | A validated picture for a TOEIC picture item. Streams the image and never shows its upstream URL. |
| `DELETE /memory` | None | None | Erases everything remembered about the learner |

## Pictures for picture items

The TOEIC "Write a sentence based on a picture" task gets a real photograph (`services/images.js`). The question generator writes two or three caption-style search queries. Providers are tried in order: Openverse (commercial and modification licences), Wikimedia Commons (bitmap files) and DuckDuckGo image search. DuckDuckGo is unofficial. It has no documented API, its endpoints may change, it can rate limit or block, and its licence filter is not documented, so its results are marked as not verified per image.

Licences allowed: CC0, Public Domain Mark, CC BY and CC BY-SA. NC and ND licences are refused. Stock-photo domains (Shutterstock, Getty, Alamy, iStock, Dreamstime, Depositphotos, Adobe Stock, 123RF) are refused.

Each candidate is downloaded through a guarded fetch: https only, public addresses only (checked again at connect time), at most three redirects, 8 seconds, 4 MB, and JPEG, PNG or WebP only. Dimensions come from the file header, so no image library is needed. The long side must be at least 800 px and the aspect ratio between 1:1.2 portrait and 2.2:1 landscape. A vision model then checks that the picture fits the scene and both key words, has no watermark, logo, collage, screenshot, illustration or distressing content, and scores at least 4 of 5 for quality. At most six candidates are validated, two at a time.

The validated picture is stored server-side for 7 days (Redis, or an in-process map when Redis is absent). Its alt text comes from the validator. If nothing passes, the text description stays and the item's `verified.image` records the reason.

Live trial: `DOTENV_CONFIG_PATH=.env node -r dotenv/config eval/images.js`. It costs real calls and writes to `eval/results/`.

The learner id is an httpOnly cookie named `wj_lid`, valid for a year. The request body cannot choose it. Answer keys for Build a Sentence never leave the server.

## Tutor and guard

The tutor (`services/agent.js`) keeps up to 24 recent turns for each session in Redis. When the window reaches 14 turns, it folds all but the last 6 into a rolling summary of under 140 words. It can call seven tools: `get_exam_rules`, `lookup_rubric`, `count_words`, `check_draft`, `get_score_snapshot`, `recall_learner_history` and `remember_fact`. It stores at most two facts a turn, in the kinds `goal`, `weakness`, `strength`, `exam_date`, `preference` and `focus`.

`services/guard.js` checks each reply before it is sent. A number of 10 or more that appears in neither the transcript (which holds the published rules and the tool results) nor the reply's own sources is flagged, and the reply is rewritten. Known traps, such as a PTE 10 to 90 score or a TOEFL 1 to 6 score for a single task, are linted and repaired. A model-based check looks for contradictions with the stored facts.

## Tests

```bash
npm test
```

`npm test` runs the Node test suites in `test/` with `node --test`. The suites use mocked providers and an in-process server, and they need no credentials. The benchmarks in `eval/` are separate.

## Evaluation benchmarks

The scripts in `eval/` make real model calls, so they cost quota and they need keys in `.env`. They are never part of `npm test`. Results are written to `eval/results/`, which is git-ignored. The pass bars are kept in `GOAL.md`.

| Command | What it measures | Options (default) |
|---|---|---|
| `node eval/run.js` | Grader ordering across five degradation levels, padded and off-topic responses, and retest stability | `--cases`, `--retest` (2), `--concurrency` (4), `--out` (`eval/results/latest.json`) |
| `node eval/questions.js` | Question generation: how often the stock fallback is used, how alike items are, and which topic words dominate | `--k` (4), `--tasks` (for example `IELTS:academic:2`), `--concurrency` (4), `--out` (`eval/results/questions.json`) |
| `node eval/tutor.js` | Tutor golden Q&A: 22 cases. A case passes only if every repeat passes. | `--repeat` (2), `--cases`, `--concurrency` (3), `--out` (`eval/results/tutor.json`) |
| `node eval/ellipse.js` | Agreement with human scores from the ELLIPSE corpus | `--exam` `TOEFL`, `TOEIC` or `IELTS` (TOEFL), `--per` (12), `--seed` (11), `--concurrency` (5), `--anchors` `0` or `1` (0), `--out` (`eval/results/ellipse.json`) |

`eval/ellipse.js` needs `eval/data/ellipse/train.csv`, which is git-ignored and not in the repository. The dataset is ELLIPSE (Crossley et al., 2023, CC BY 4.0). `--anchors 1` adds one human-rated example for each score from 2 to 5 to the examiner prompt.

`node scripts/nim-probe.js` is a smaller check. It makes one live call to each model in the chains and one tool-call check, and it exits non-zero if any fails.

## Deploy

The app is set up for Vercel.

- `vercel.json` builds `index.js` with `@vercel/node`, includes `client/dist/**` in the bundle, and sends every route to `index.js`.
- Run `npm run build` before deploying so that `client/dist` exists. `vercel.json` sets no build command, so check the build command in the Vercel project settings.
- Add the variables from [Configuration](#configuration) in the Vercel project settings, for the environments you use. Do not put secrets in `vercel.json` or the repository.
- Node 22.x is required (`engines` in `package.json`).
- `/evaluate`, `/generate-question` and `/chat-assist` wait up to 270 seconds. `vercel.json` sets `maxDuration` to 300 seconds for the API function, so the plan must allow at least that.
- `.vercel/` holds the local project link and is git-ignored.

## Design

The interface is a monochrome desk: black or paper, hairline rules, square corners and a dot grid. Inter and JetBrains Mono are bundled with `@fontsource`. Scores sit on a measuring rule. Motion respects `prefers-reduced-motion`.

## Known limits

- PTE Summarize Spoken Text and Write from Dictation are not in the exam registry.
- The desk does not produce the TOEFL 1 to 6 score, the TOEIC 0 to 200 score or the PTE 10 to 90 score, by design.
- The IELTS Writing module estimate (`combineIeltsWriting` in `services/score.js`) is tested but not part of any live output.
- Without Redis and Postgres, state is per instance and is lost on restart.
