# Long-horizon agent architecture for a serverless tutoring agent with durable memory

Scope: memory, reconciliation/expiry, planning and loop budgets, pgvector on Neon, NVIDIA NIM embeddings, and evaluation of learner-progress memory. Sources were gathered in one research pass (about 17 tool calls). Anything not backed by a fetched or search-returned source is marked **unverified** or listed under Gaps.

## Memory patterns: what the evidence supports

### Takeaway
Rolling summaries are workable for dialogue but lose qualifiers and constraints over repeated compression, so the evidence favours keeping verbatim or extracted fact records alongside any summary. The benchmarks (LoCoMo, LongMemEval) are mostly end-to-end accuracy tests, and vendor-reported numbers are not independently replicated.

### Cited Findings
- LongMemEval has 500 curated questions over scalable chat histories, testing information extraction, multi-session reasoning, temporal reasoning, knowledge updates and abstention. It reports commercial assistants and long-context LLMs losing about 30% accuracy on sustained-memory tasks — [LongMemEval arXiv 2410.10813](https://arxiv.org/html/2410.10813v2); [ICLR 2025 poster](https://iclr.cc/virtual/2025/poster/28290).
- In LongMemEval, ChatGPT's accuracy was 0.5773 against 0.9184 for offline reading with GPT-4o (about 37% lower), and ChatGPT "tended to overwrite crucial information as the chat continues" — [LongMemEval arXiv 2410.10813](https://arxiv.org/html/2410.10813v2). The paper's intro gives a 30–60% drop range, while its Figure 3b shows up to 66.3%, so the exact range is inconsistent within the paper.
- LongMemEval's optimisations are: storing rounds rather than whole sessions; fact-augmented keys (K = V + fact), which raise round-level recall@5 from 0.582 to 0.644; and time-aware query expansion. Reading-stage changes (Chain-of-Note + JSON) matter by up to 10 absolute points — [LongMemEval arXiv 2410.10813](https://arxiv.org/html/2410.10813v2).
- LoCoMo: 2024 ACL paper on very long-term dialogue (personas and temporal event graphs, human-checked). Long-context LLMs and RAG help but still lag humans substantially — [Maharana et al., arXiv 2402.17753](https://arxiv.org/abs/2402.17753v1); [ACL Anthology 2024.acl-long.747](https://aclanthology.org/2024.acl-long.747). Dataset size differs between arXiv v1 (50 dialogues, about 9K tokens) and the ACL version (about 16K tokens); check which version a citation uses.
- MemGPT treats the LLM as an OS: tiered memory, with the model using function calls to read and write external stores and to edit its own context — [MemGPT arXiv 2310.08560](https://arxiv.org/abs/2310.08560v1); [project page](https://sky.cs.berkeley.edu/project/memgpt/).
- Letta sleep-time agents share a primary agent's memory and rewrite its memory blocks asynchronously. The official docs describe the feature as experimental and possibly unstable — [Letta sleep-time docs](https://docs.letta.com/guides/agents/architectures/sleeptime/index.md). Memory blocks are persisted individually and can be shared between agents — [Letta memory blocks blog](https://www.letta.com/blog/memory-blocks).
- Mem0 (extract, consolidate, retrieve; graph variant Mem0g) reports 26% relative LLM-as-judge improvement over OpenAI on LoCoMo, 91% lower p95 latency and more than 90% token savings versus full-context. These are self-reported by the authors — [Mem0 arXiv 2504.19413](https://arxiv.org/abs/2504.19413); [ar5iv HTML](https://ar5iv.labs.arxiv.org/html/2504.19413).
- Mem0's later vendor figures are 92.5 on LoCoMo (its research page) and 91.6 with about 6,956 tokens per query (its docs table). The two figures disagree and are self-reported. The docs also warn that small benchmarks like LoCoMo and LongMemEval can be inflated by aggressive retrieval, larger windows or frontier models — [Mem0 research](https://mem0.ai/research-3); [Mem0 memory evaluation docs](https://docs.mem0.ai/core-concepts/memory-evaluation.md). Treat as unverified until replicated.
- Zep/Graphiti: bi-temporal knowledge graph. Facts carry validity periods, and the graph is updated without discarding history (timeline T for event time, T' for ingestion time). The paper claims Zep beats MemGPT on DMR and LongMemEval — [Zep arXiv 2501.13956](https://arxiv.org/html/2501.13956v1); [getzep/graphiti](https://github.com/getzep/graphiti). Note the paper is the January 2025 v1 preprint and is vendor-authored.
- A-MEM (Zettelkasten-style): an LLM generates keywords, tags and a contextual description per note, links new notes to existing ones, and updates older notes' descriptions. The authors report gains over baselines across six foundation models; the paper is listed as accepted at NeurIPS 2025 — [A-MEM arXiv 2502.12110](https://arxiv.org/abs/2502.12110); [NeurIPS poster](https://neurips.cc/virtual/2025/poster/119020).
- Recursive summarisation (arXiv 2308.15022): a manual check of 100 samples found few factual errors, and results were robust across backbones — [arXiv 2308.15022](https://arxiv.org/pdf/2308.15022).
- Drift evidence: in KV-LTM, a rolling summary kept an instruction but dropped its qualifier, and verbatim chunks beat summary memory by about 16–22 points on LoCoMo and LongMemEval-S — [KV-LTM arXiv 2611.21998](https://arxiv.org/pdf/2611.21998). A "Knowledge Objects" preprint finds that lost project constraints are harder to spot than lost facts because the model silently falls back to defaults — [arXiv 2603.17781](https://arxiv.org/pdf/2603.17781). Both are preprints with small-scale evidence.
- A 2026 study argues that end-to-end benchmark accuracy cannot show whether errors come from storage, retrieval or model use — [arXiv 2603.02473](https://arxiv.org/html/2603.02473v2).

### Inferences
- For a tutor, the qualifier-drop and silent-default failure modes matter more than raw recall. Store error records and constraints as typed, verbatim-linked facts (for example, "learner confuses X, evidence: attempt id") rather than only as a rolling prose summary.
- A hybrid is a reasonable design: a small structured fact table in Postgres, a recent-turns window, and an occasional summary that is always re-grounded against the fact table.
- The benchmarks do not measure learner-progress memory directly, so vendor LoCoMo scores should not drive the design choice.

### Gaps
- No primary source fetched for Letta's MemGPT-style tiering details beyond the paper abstract.
- Reflective memory (Generative Agents, Reflexion) was not researched; no citations gathered.
- Full LongMemEval knowledge-update and abstention numbers were not in the fetched portion of the paper (the page was truncated at 100,000 of 133,227 characters).

## Reconciling and expiring memories

### Takeaway
The sources reviewed describe conflict handling mainly through temporal validity (Zep/Graphiti) and LLM-driven update operations (Mem0, A-MEM). I did not find a source-backed recipe for recency/importance scoring, privacy deletion, or user-correctable memory, so those are design gaps.

### Cited Findings
- Zep keeps superseded facts on a timeline with validity periods rather than deleting them — [Zep arXiv 2501.13956](https://arxiv.org/html/2501.13956v1).
- LongMemEval identifies knowledge-update failure (overwriting) as a documented ChatGPT behaviour — [LongMemEval arXiv 2410.10813](https://arxiv.org/html/2410.10813v2).
- A-MEM updates existing note descriptions when new memories arrive — [A-MEM arXiv 2502.12110](https://arxiv.org/abs/2502.12110).
- Letta memory blocks are individually persisted and addressable by ID through the API, which supports user inspection and editing — [Letta memory blocks blog](https://www.letta.com/blog/memory-blocks) (inference that this supports user editing is mine, not the source's).

### Inferences
- Use bi-temporal columns (valid_from, valid_to, recorded_at) on each fact row. Conflicts then become "close the old row and insert the new one", which is reversible and auditable.
- Dedupe by a normalised key (learner, skill, error_type) plus embedding similarity above a high threshold, with a merge step that keeps provenance.
- Expire by inactivity or by superseding, not by fixed TTL alone, since error patterns recur over months.
- User-correctable memory and privacy deletion need a per-learner delete path that removes rows, embeddings and any cached summaries together.

### Gaps
- No source found on recency or importance scoring weights (for example, Generative Agents-style scoring) — unverified.
- No source found on privacy deletion or right-to-erasure requirements for learner data in this stack — unverified; check with the privacy owner.
- No source found on conflict-detection accuracy numbers for LLM-based update operations.

## Planning and loop patterns for short serverless budgets

### Takeaway
Vercel's documented limits allow a 300-second default, but the exact maximum depends on plan and the docs disagree. Design each turn to finish well under 300 seconds with a hard step cap. The planning-pattern evidence (ReAct, plan-then-execute, reflect-and-repair, verifier loops) was not gathered in this pass.

### Cited Findings
- Vercel's Hobby limits table lists a 300-second default and maximum — [Vercel functions limitations](https://vercel.com/docs/functions/limitations).
- The Fluid compute page lists a 300s default and an 800s maximum for Pro and Enterprise, with extended 1800s marked as beta and gated to Secure Compute or Static IPs in one doc — [Vercel Fluid compute](https://vercel.com/docs/concepts/functions/fluid-compute); [duration config](https://vercel.com/docs/functions/configuring-functions/duration). A changelog claims 30-minute runs on Pro and Enterprise — [Vercel changelog](https://vercel.com/changelog/vercel-functions-can-now-run-up-to-30-minutes). **Conflict, unresolved.**
- Secure Compute does not support durations above 800 seconds during beta — [Vercel Fluid compute](https://vercel.com/docs/concepts/functions/fluid-compute).

### Inferences
- Plan for a 300-second hard ceiling, and set an internal budget (for example, 240 seconds) with a per-step timeout. Do not rely on the 30-minute claim.
- Use bounded ReAct (max N tool calls, each with a timeout) for interactive turns. Move long work (scoring batches, summarisation, re-embedding) to a queue or cron route rather than the chat turn.
- Context compaction should trigger on token count and on session length, with the summary written back to Neon in the same transaction as the turn.

### Gaps
- ReAct, plan-then-execute, reflect-and-repair and verifier-loop evidence was not gathered. No citations for these patterns in this note.
- No source found for compaction trigger thresholds or per-turn token budgets — unverified.
- Vercel Queues or Workflow options for durable background work were not checked.

## Embedding recall on Postgres (Neon pgvector) and NVIDIA NIM embeddings

### Takeaway
pgvector is available on all Neon plans and HNSW indexes cap at 2,000 dimensions for the `vector` type. Both NVIDIA candidates fit under that cap. The most-cited NVIDIA model, NV-EmbedQA-E5-v5, is reported as deprecated on its build.nvidia.com page, which needs confirming before use.

### Cited Findings
- Neon: pgvector is free and available on every plan. It is installed per database with `CREATE EXTENSION IF NOT EXISTS vector;`. Limits: `vector` up to 2,000 dimensions for HNSW and IVFFlat; `halfvec` up to 4,000; `bit` up to 64,000; `sparsevec` up to 1,000 non-zero elements for HNSW (IVFFlat sparsevec support is not listed in the body) — [Neon pgvector docs](https://neon.com/docs/extensions/pgvector). Neon also advises against the older pg_embedding extension, which it no longer commits to — [Neon pg_embedding page](https://neon.tech/docs/extensions/pg_embedding).
- Azure's docs show the error raised when an indexed column exceeds 2,000 dimensions — [Azure pgvector performance docs](https://learn.microsoft.com/en-us/azure/postgresql/extensions/how-to-optimize-performance-pgvector) (returned in search results; not fetched).
- NV-EmbedQA-E5-v5: 1024-dimensional embeddings, 335M parameters, 512-token maximum input (chunk or truncate) — [NVIDIA model card](https://build.nvidia.com/nvidia/nv-embedqa-e5-v5/modelcard); [NeMo Retriever support matrix](https://docs.nvidia.com/nim/nemo-retriever/text-embedding/2.2/support-matrix.html). A search snippet says the build.nvidia.com page marks this endpoint as **Deprecated** and advises migration. **Unverified:** my fetch of that page returned only navigation text.
- llama-nemotron-embed-1b-v2: 2048-dimensional default output, configurable to 384, 512, 768, 1024 or 2048 (Matryoshka); 8192-token maximum input; Llama 3.2 1B-based encoder — [NVIDIA build model card](https://build.nvidia.com/nvidia/llama-nemotron-embed-1b-v2/modelcard); [NIM model overview](https://docs.api.nvidia.com/nim/reference/nvidia-llama-nemotron-embed-1b-v2). Sources agree; no conflict found.
- NIM free-tier limits are unclear. NVIDIA forum staff say the credit system was replaced by rate limits that vary per model and are shown on the account page, and that rate-limit increases cannot be requested on the forums. Older posts cite 1,000 starting credits and 40 RPM, but I found no official page confirming 40 RPM — [NVIDIA forum thread](https://forums.developer.nvidia.com/t/is-nim-free/369368); [forum rate-limit thread](https://forums.developer.nvidia.com/t/api-rate-limit-increase-is-not-granted-by-requesting-it-here/368420). Treat as community-sourced.

### Inferences
- 2048 dimensions exceeds the pgvector 2,000-dimension limit for `vector` HNSW indexes, so **2048-dim embeddings cannot use a `vector` HNSW index**. Use `halfvec` (up to 4,000) for 2048-dim embeddings, or request the 1024 or 768 Matryoshka size so it fits `vector` with HNSW. This follows from the limits above and is my reasoning.
- Choosing 1024 dims with the `vector` type keeps the standard HNSW index path, reduces storage, and matches the deprecated model's dimension if a migration is needed.
- Because of the rate-limit uncertainty, batch embeddings and cache them in the database; do not embed on every chat turn.
- Verify the deprecation status of any NVIDIA endpoint on build.nvidia.com before choosing it.

### Gaps
- Current NIM rate limits per model are not published in sources I could read.
- Did not check the NIM endpoint URL, the input_type parameter (query vs passage), or truncate options against current docs.
- HNSW vs IVFFlat recall and build-time trade-offs were not researched; no source gathered.
- Neon's 2,000-dimension limit was taken from the Neon docs page. The page snippet was labelled pg_embedding; the content was the pgvector page.

## Evaluation of memory quality for learner progress

### Takeaway
No source found measures learner-progress memory directly. The best available proxies are LongMemEval's knowledge-update and temporal categories, and LoCoMo's multi-hop questions. A custom test set built from the tutor's own error history is needed.

### Cited Findings
- LongMemEval tests knowledge updates and temporal reasoning as separate abilities, and includes abstention (30 false-premise questions) — [LongMemEval arXiv 2410.10813](https://arxiv.org/html/2410.10813v2).
- LoCoMo covers question answering, event summarisation and multi-modal dialogue — [Maharana et al. arXiv 2402.17753](https://arxiv.org/abs/2402.17753v1).
- Benchmarks report end-to-end accuracy only and cannot separate storage, retrieval and reading errors — [arXiv 2603.02473](https://arxiv.org/html/2603.02473v2).

### Inferences
- Build a stale-advice test: seed a learner history where a skill improved or a rule changed, then check the tutor does not cite the old error. Score recall of recurring errors against the fact table.
- Score separately: (a) was the error record stored, (b) was it retrieved, (c) did the response use it correctly. This follows the 2603.02473 critique.
- Include contradiction cases (learner corrects the tutor) and abstention cases (no evidence of a pattern, so the tutor should not invent one).

### Gaps
- No validated metric or published dataset for tutoring memory quality found.
- LLM-as-judge reliability for memory evaluation was not researched.

## Source-quality notes
- Vendor-authored sources (Zep, Mem0, Letta) make most of the efficiency and benchmark claims. Treat their numbers as self-reported.
- NVIDIA forum posts are community or staff replies, not official policy.
- Vercel duration limits conflict across pages. Check the live docs before committing to any limit above 300 seconds.
