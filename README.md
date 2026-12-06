# Writing Journey

Writing Journey is a practice desk for the writing sections of four English exams: **IELTS** (Academic and General Training), **PTE** (Academic and Core), **TOEFL iBT** (2026 format) and **TOEIC Writing**. It generates exam-format prompts, marks a draft against the published criteria, returns a corrected draft and a practice plan, reads results aloud, and keeps a tutor chat that remembers you.

**APP** [Live Demo](https://writer-three-mocha.vercel.app)

## What it does

- **Exam-faithful prompts.** Each task is generated in its official wording and structure. IELTS Academic Task 1 ships a chart drawn by the server from validated data, with the facts computed by code. TOEFL Build a Sentence is a tile builder that code grades against a keyed sentence. TOEIC and PTE items follow the published formats.
- **Marking that matches each exam.** IELTS: four whole-band criteria, mean rounded to a half band. PTE: trait points that add up, with the Content and Form gates and the word-count rules. TOEFL and TOEIC: a single holistic rating on the published task scale. Scores are practice estimates. The desk never invents a conversion the exam owners do not publish (the TOEFL 1 to 6 band, the TOEIC 0 to 200 score, the PTE 10 to 90 score).
- **A panel of specialist agents.** Input analysis, examiner, diagnosis, correction, model answer, learning plan and synthesis run as separate agents with strict JSON contracts. Code measures word and sentence counts. Models never recount.
- **A tutor with bounded memory.** The chat keeps a sliding window of recent turns, folds older turns into a rolling summary, recalls past marks and remembered facts, and calls tools for rules, rubrics, word counts and draft checks. The side button drags anywhere and moves with the arrow keys.
- **Read aloud.** Fish Audio speech for prompts, results and chat replies.

The research behind the exam model is in `reports/TOEFL TOEIC IELTS PTE writing scoring.md`, with sources and notes in `research_notes/`.

## Configuration

Copy `.env.example` to `.env`.

| Variable | Purpose |
|---|---|
| `NVIDIA_NIM_API_KEY_1` to `_9` | Model access. The pool rotates keys and paces each at 30 requests a minute. |
| `FISH_AUDIO_API_KEY_1` to `_9` | Speech. The free `s3-pro-free` model is the default. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Chat window, summary and rate limits. |
| `NEON_POSTGRES_URL` | Learners, attempts, memories and generated questions. |

Every store falls back to in-process memory when its variables are absent, so the app and the tests run with no credentials. `GET /health` reports key counts and which stores are connected, and never prints a secret.

## Run it

```bash
npm install
npm run build   # builds the client into client/dist
npm start       # http://localhost:3000
npm test
```

For client work, run `npm start` and `npm --prefix client run dev`.

## Routes

| Route | Use |
|---|---|
| `GET /catalog` | Exams, tracks and tasks for the interface. |
| `POST /generate-question` | A validated, format-checked prompt. |
| `POST /evaluate` | A mark sheet. Build a Sentence sends `answers` and a `questionId`. |
| `POST /chat-assist` | One tutor turn. |
| `POST /chat-reset` | Clear one chat session. |
| `POST /tts` | MP3 speech for up to 1,500 characters. |
| `DELETE /memory` | Erase everything remembered about the caller. |

The learner id is an httpOnly cookie. Requests are rate limited per learner and per address. Answer keys for Build a Sentence never leave the server.

## Design

The interface is a monochrome desk: black or paper, hairline rules, square corners, a dot grid, Inter and JetBrains Mono. Scores sit on a measuring rule. Motion respects `prefers-reduced-motion`.
