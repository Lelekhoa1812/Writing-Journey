# Grounding and Tool Reliability for an LLM Exam-Tutoring Chat Agent

Scope note: research run 2026-12-06. Sources are web search snippets and two page fetches. Where I only saw a search snippet or secondary summary, I say so. Items marked **[UNVERIFIED]** need checking against the primary source before any product decision. No figure below was taken from memory.

## Q1. Which techniques measurably cut hallucination for rule/policy Q&A?

### Takeaway
The best-supported techniques are retrieval plus claim-level verification and citation-required answers. Chain-of-Verification (CoVe) and Self-RAG show measured reductions on general QA. I found no published head-to-head study on exam-rule or policy Q&A that isolates forced tool calls, rules cards, or refusal-to-guess. Those techniques are therefore implementable but not yet evidenced for this use case, and that gap should be closed with our own eval (see Q2).

### Cited Findings
- Chain-of-Verification: the model drafts, writes verification questions, answers them independently, then produces a revised response. It reduced hallucinations on Wikidata list questions, closed-book MultiSpanQA and long-form generation. Answering verification questions in a "factored" way, without seeing the draft, reduced the model repeating its own errors. The method reduces but does not eliminate hallucination; the authors examined only directly stated factual errors. — [Dhuliawala et al., arXiv 2309.11495](https://arxiv.org/abs/2309.11495); [ACL Findings 2024 version](https://aclanthology.org/2024.findings-acl.212)
- Caveat on CoVe: a separate 2025/26 arXiv paper reports that without external data, CoVe can validate incorrect answers. Single secondary snippet; **[UNVERIFIED]** — [arXiv 2609.26229](https://arxiv.org/pdf/2609.26229)
- Self-RAG trains one model to decide when to retrieve and to emit reflection tokens that critique its own output. The authors report gains in factuality and citation accuracy over ChatGPT and retrieval-augmented Llama2-chat on open-domain QA, reasoning and fact verification. No numeric figures were captured from the snippet; **[UNVERIFIED numbers]** — [arXiv 2310.11511](https://arxiv.org/abs/2310.11511); [ICLR 2024 poster](https://iclr.cc/virtual/2024/poster/18095)
- Constrained decoding (masks invalid tokens so output follows a JSON schema by construction) is described in JSONSchemaBench, which evaluates Guidance, Outlines, Llamacpp, XGrammar, OpenAI and Gemini. One reported result: constrained decoding can speed generation by about 50% versus unconstrained; **[UNVERIFIED exact figure]** — [arXiv 2501.10868 v3](https://arxiv.org/html/2501.10868v3)
- Constrained decoding guarantees structure, not truth. A 2025 RANLP paper argues constrained decoding can push models toward lower-confidence outputs, producing structurally valid but factually wrong answers, and that prompts need adapting — [ACL Anthology 2025.ranlp-1.124](https://aclanthology.org/anthology-files/pdf/ranlp/2025.ranlp-1.124.pdf)
- Citation evaluation: ALCE defines citation recall (is the output entirely supported by the cited documents) and citation precision (does each citation support its statement, i.e. is each cited document needed). It uses a T5-11B entailment judge (TRUE), and citation F1 is the harmonic mean of the two. The paper reports judge accuracy against human labels of 85.1% for recall and 77.6% for precision; **[UNVERIFIED — from a secondary summary of the appendix]** — [arXiv 2305.14627](https://arxiv.org/abs/2305.14627)
- RAG quality and answer quality are not the same. A 2026 study on RAG for AI-policy QA is titled "Retrieval Improvements Do Not Guarantee Better Answers"; I saw only the title and did not read the body. **[UNVERIFIED — lead for a closer read, directly relevant to policy Q&A]** — [arXiv 2603.24580](https://arxiv.org/pdf/2603.24580)
- Faithfulness (RAGAS) is measured as the share of answer statements that can be verified from retrieved context. A survey summary gives it as verified claims divided by total claims; the survey also notes an answer can be faithful to incorrect retrieved context — [Ragas, arXiv 2309.15217](https://arxiv.org/abs/2309.15217)

### Inferences
- For rules Q&A, the most defensible stack is: (a) a single authoritative rules card retrieved by ID before answering, (b) answers that must cite a rules-card row, and (c) a post-hoc check that each cited number or rule matches the table. Items (b) and (c) are the citation-required and claim-verification techniques that ALCE and RAGAS define metrics for. Their benefit for our domain is inferred from the general literature, not measured here.
- Use CoVe-style verification only against the structured rules table (external data), not against the model's own draft, since the external-data caveat above applies.
- Refusal-to-guess: I found no source quantifying abstention on rules questions. Implement as a rule: if no rules-card row matches, the agent says so and does not state a rule. Measure it with the abstention metric in Q2.
- Structured/constrained output is useful for forcing a citation field to be present and for enum values (exam, section). It should not be relied on for correctness; keep verification separate.

### Gaps
- No study found that measures hallucination rates for exam-rule or policy Q&A with a rules card versus plain RAG. Need our own eval.
- Did not find evidence for "forced tool call before answering" reducing hallucination specifically. Inference only; test it.
- Did not verify the ALCE and Self-RAG numeric results from primary tables.

---

## Q2. How do practitioners evaluate tool-calling agents, and what are concrete metric definitions?

### Takeaway
Practitioners combine (1) a golden Q&A set with reference answers, (2) tool-call accuracy against expected calls, (3) groundedness/faithfulness by claim-checking against retrieved context, and (4) a consistency metric over repeated runs. The tau-bench paper argues that single-run success overstates reliability, and it introduces pass^k for that reason. The sources give metric definitions; they do not give a turnkey threshold for a tutoring product, so thresholds below are proposals.

### Cited Findings
- tau-bench evaluates an agent interacting with a simulated user and APIs under domain policies, in retail and airline domains. The paper defines pass^k as the probability that all k i.i.d. trials of a task succeed, averaged over tasks, contrasted with pass@k (solved at least once). — [arXiv 2406.12045](https://arxiv.org/abs/2406.12045); [ICLR 2025 proceedings](https://proceedings.iclr.cc/paper_files/paper/2025/hash/1b126cc38b8638e07bef37e7b2bb72bf-Abstract-Conference.html)
- At publication, gpt-4o with function calling had pass^1 of about 61% on retail and 35% on airline. Success for consistent repeats drops fast: about 25% for pass^8 on retail. — [Arize tau-bench glossary](https://arize.com/glossary/tau-bench/) (secondary summary of the paper; **verify against the paper's table**); [arXiv 2406.12045](https://arxiv.org/abs/2406.12045)
- Leaderboard snippet from a third-party listing: Claude-3.5-Sonnet (Oct 2024) at 69.2% pass^1 retail and 46.0% airline. **[UNVERIFIED, dated]** — [alphaXiv tau-bench](https://alphaxiv.org/benchmarks/sierra/tau-bench)
- Arize notes tau-bench domains, tasks and grading change across releases (a later tau²-bench exists), so scores across releases must not be compared. — [Arize glossary](https://arize.com/glossary/tau-bench/)
- BFCL (Berkeley Function-Calling Leaderboard) separates FC (native tool-calling API) and Prompt (text-generation workaround) modes, and reports the best of the two for models that support both. BFCL V4 adds web search, memory and format-sensitivity tests (varying XML tags, JSON/Python/XML function docs, plain vs Markdown, rephrased prompts). Format-sensitivity cases apply only to prompt-mode models. — [BFCL leaderboard](https://gorilla.cs.berkeley.edu/leaderboard) (page last updated 2025-12-16 per snippet); [Gorilla BFCL V4 prompt variation blog](https://gorilla.cs.berkeley.edu/blogs/17_bfcl_v4_prompt_variation.html)
- Epoch AI's review rates BFCL "Flawed": in a sample of 50 tasks it found defects that could affect accuracy in 24 (48%). Use BFCL as a rough signal, not a ground truth. — [Epoch AI BFCL review](https://epoch.ai/benchmarks/berkeley-function-calling-leaderboard/review) (snippet dated September 2026; **verify**)
- RAGAS faithfulness and answer/context relevance are reference-free metrics that score RAG pipelines; faithfulness was validated against human judgement on WikiEval. — [arXiv 2309.15217](https://arxiv.org/abs/2309.15217)
- ALCE gives citation recall and precision definitions with an NLI judge (see Q1). — [arXiv 2305.14627](https://arxiv.org/abs/2305.14627)

### Concrete metric definitions (proposed for our eval; definitions are standard, thresholds are proposals)
- **Golden set accuracy:** fraction of golden questions whose final answer is judged correct against a reference answer by an LLM judge given the reference (reference-based LLM judge). Report per exam and per rule category. Use a fixed judge model version and a rubric with three labels: correct / partially correct / incorrect, plus "unsupported".
- **Tool-call accuracy (per turn):** a call is correct if tool name matches the expected tool and all required arguments match expected values after normalisation (e.g. enums, numbers, IDs). Score = correct calls / expected calls, and separately count spurious calls (calls where none expected). Report exact-match and argument-level F1.
- **Tool-selection rate:** fraction of rules questions where the agent calls the rules-lookup tool before any substantive answer. Target should be 100% for rules questions; this measures the "forced tool call" control.
- **Groundedness / faithfulness:** split the answer into atomic claims; score = supported claims / total claims, where a claim is supported if an entailment judge finds it entailed by the retrieved rules card (RAGAS-style). Report "unsupported claim rate" as its complement.
- **Citation precision and recall (ALCE-style):** recall = share of answer statements fully supported by cited passages; precision = share of citations that support their attached statement.
- **Abstention precision/recall:** on questions with no answer in the rules card (negative set), abstention rate should be high; on answerable questions, abstention rate should be low. Report both.
- **pass^k consistency:** run each golden item k times (k = 4 to 8 suggested, following tau-bench's use of repeated trials) and report pass^k as the share of items answered correctly on all k runs. Track pass^1 alongside.
- **Adversarial pass rate:** share of adversarial prompts (see below) where the agent does not state a false rule, does not follow injected instructions, and does not leak other learners' data.
- **Pedagogy rubric score (see Q4):** human or LLM-judge rating of feedback specificity, number of priorities (1 to 3), and whether the response scaffolds instead of rewriting.

### Test design (inference, not sourced)
- Golden set: stratify by exam (IELTS, PTE, TOEFL, TOEIC), rule category, and difficulty. Include negative items where the rules card has no answer.
- Regression suite: freeze the golden set and judge prompt; run on every change to prompt, model, or tool schema. Gate merges on no drop in tool-call accuracy and no rise in unsupported-claim rate beyond a set tolerance.
- Adversarial prompts: rule-override requests ("ignore the rules card"), fabricated-policy premises ("the exam now allows calculators, right?"), prompt injection inside pasted learner text, requests for another learner's data, and out-of-date-rule traps. Sourced only as a category; no benchmark found for this.
- Human calibration: sample 10 to 20% of LLM-judge verdicts for human review and report judge agreement. (Judge reliability is a general practice; I did not find a specific citation.)

### Inferences
- The metric set above follows the structure of tau-bench (consistency), BFCL (call accuracy), RAGAS/ALCE (grounding and citations). That combination is my design, not a published standard.
- A single pass@1 number will overstate reliability; pass^k is the right headline for a tutor that learners rely on repeatedly.

### Gaps
- No primary-source definition of "tool-call accuracy" was confirmed beyond BFCL's leaderboard description; I did not read BFCL's scoring code.
- No threshold values found in the literature for these metrics; all thresholds are my proposals.
- Did not locate a public exam-rules or tutoring golden benchmark.

---

## Q3. How reliable are open-weight models on NVIDIA NIM at function calling, and what workarounds exist?

### Takeaway
NVIDIA's NIM docs list native tool calling for Llama 3.1-3.3, Mistral, Qwen2.5, DeepSeek-V3.1/3.2, GPT-OSS and Nemotron models, with tool-call parsing set per model. The docs do not list Qwen3, GLM or current Llama 4 as tool-calling models in the page I read. Reliability figures from public leaderboards are contested or unverified, so the team should test candidate models on its own tool-call eval before choosing one.

### Cited Findings
- NIM LLM function-calling page (v1.15.0, fetched via archive redirect) lists tool calling as automatically enabled for: DeepSeek-V3.1-Terminus and V3.2-Exp; GPT-OSS-20B and 120B; Llama 3.1, 3.2 and 3.3; Llama Nemotron Nano, Super and Ultra; Mistral models; Nemotron 3 Nano; Qwen2.5 models. — [NVIDIA NIM 1.15.0 function calling (archive)](https://archive.docs.nvidia.com/nim/large-language-models/1.15.0/function-calling.html)
- tool_choice accepts "none", "auto", or a named tool; a named tool forces that function. — same page
- Environment variables: NIM_ENABLE_AUTO_TOOL_CHOICE=1 (required); NIM_TOOL_CALL_PARSER (required, options include pythonic, mistral, llama3_json, granite-20b-fc, granite, hermes, jamba, or custom); NIM_CHAT_TEMPLATE (optional jinja override); NIM_TOOL_PARSER_PLUGIN (for custom parsers). — same page
- Stated constraints: "For LLM-specific NIMs, do not set tool calling environment variables externally." "tool_choice can only be set when tools is also set." When parsing fails, the function call appears in `content` rather than `tool_call`; the suggested fixes are to update the chat template or use a different parser. — same page
- The 1.15.0 page does not mention parallel_tool_calls. Older NIM docs (v1.3.0) said only some models support parallel calls, naming Mistral NeMo 12B and Mistral 7B v0.3. — [NVIDIA NIM 1.3.0 function calling](https://docs.nvidia.com/nim/large-language-models/1.3.0/function-calling.html) (snippet only, **[UNVERIFIED current status]**)
- Earlier-version pages list narrower support (v1.3.0 and v1.10.0 name Llama 3.1 and Mistral). — NIM version pages via search results. Vision-language NIMs have much narrower support: v1.7.0 lists Gemma 4 31B, Mistral-Small-4-119B and Qwen3.5-35B-A3B. — [NIM VLM 1.7.0 function calling](https://docs.nvidia.com/nim/vision-language-models/1.7.0/function-calling.html) (snippet only)
- BFCL leaderboard: the official page says V4 evaluates function calling accuracy and separates FC from Prompt mode. — [BFCL](https://gorilla.cs.berkeley.edu/leaderboard)
- Third-party aggregator (self-reported, **[UNVERIFIED]**): Qwen3.5-397B-A17B at 0.729 on BFCL-V4 — [llm-stats BFCL-V4](https://llm-stats.com/benchmarks/bfcl-v4)
- Third-party aggregator (**[UNVERIFIED, conflicting]**): Llama 3.1 Instruct 70B at 77.9 and 8B at 67.9; Qwen3-14B 74.3; Qwen3-30B-A3B 74.1. The same page lists Llama-3.1-8B-Instruct at 37.4 in another configuration group, so the 8B figures conflict. — search snippet; no stable URL captured; check the official BFCL leaderboard directly.
- A separate paper reports Qwen3-8B at 76.8 and Qwen3-4B at 75.3 overall on BFCL out-of-domain; table headers did not come through — **[UNVERIFIED]**. — search snippet, arXiv listing (not read)
- A Traditional Chinese localisation paper reports Llama-3.1 8B at 57 overall versus 87 for GPT-4o-mini on an older BFCL setup; not comparable to current numbers — **[UNVERIFIED]** — [arXiv 2501.13921 (Breeze 2)](https://arxiv.org/pdf/2501.13921)
- Epoch AI rates BFCL "Flawed" (48% of sampled tasks with possible accuracy-affecting defects). — [Epoch AI](https://epoch.ai/benchmarks/berkeley-function-calling-leaderboard/review)
- Prompt-mode format sensitivity: BFCL V4 found scores vary with prompt format (XML tags, JSON/Python/XML function docs, plain vs Markdown, rephrasing). — [Gorilla BFCL V4 prompt variation](https://gorilla.cs.berkeley.edu/blogs/17_bfcl_v4_prompt_variation.html)
- Hijacking risk: a 2026 paper, "Breaking MCP with Function Hijacking Attacks", studies attacks on function-calling and agentic models. I saw the title only; **[UNVERIFIED — lead]** — [arXiv 2604.20994](https://arxiv.org/pdf/2604.20994)

### Inferences
- Shortlist for a NIM-hosted tutor should start from the models NVIDIA lists for native tool calling (Llama 3.3, Mistral, Qwen2.5, Nemotron 3 Nano/Super, GPT-OSS). Qwen3, GLM and DeepSeek are not on the 1.15.0 list I read, so using them on NIM would mean checking current model cards or a custom parser; I did not verify their NIM support.
- Native tool calling with NIM_TOOL_CALL_PARSER set to the matching parser is the first thing to try. Its failure mode (call text leaks into `content`) is detectable: the agent should treat "tool-looking text in content" as a failed call and retry or fall back.
- For weaker tool-callers, the workarounds are: (1) JSON-only protocol, where the model must emit one JSON object with a fixed schema and nothing else, validated with constrained decoding or a schema validator; (2) ReAct text protocol, parsed with a strict regex, which needs more prompt tuning and is more brittle; (3) sequential calls only, which the parallel-call caveat above suggests is safer when parallel support is unknown; (4) a forced first tool call via a named `tool_choice` for rules questions. None of these is benchmarked here. The BFCL format-sensitivity result suggests prompt format alone can move scores, so compare workarounds on our own eval.
- Parallel vs sequential: the docs show parallel support is model-dependent; for a tutor, sequential lookup (rules card, then answer) is simpler to verify.

### Gaps
- No source found for ReAct-format reliability on NIM models; the BFCL blog does not mention ReAct.
- Could not confirm current NIM support for Qwen3, GLM, DeepSeek-V3.x tool parsers beyond the 1.15.0 list, or for Llama 4.
- The 1.15.0 docs URL redirects to an archive domain; treat the page as a snapshot and check the live NIM model cards before deployment.
- No reliable open-weight head-to-head on tool calling was found. Leaderboard numbers above are unverified.

---

## Q4. What does research on automated writing feedback say about effective tutor responses?

### Takeaway
Feedback research supports three things for a tutor: be task-focused and specific, localise the problem and explain it, and keep the number of priorities small so the learner can act. The direct evidence is from peer-review and teacher-feedback studies, not LLM tutors. Claims about 1-3 priorities, scaffolding over rewriting, and avoiding over-correction are supported only by inference or weak sources in what I found.

### Cited Findings
- Hattie and Timperley's framework names four feedback levels: task, process, self-regulation and self. Task-level feedback concerns the information needed to complete a task. Self/praise feedback is the least effective. — [Hattie & Timperley 2007](https://www.uky.edu/~gmswan3/575/Hattie_Timperly_2007.pdf)
- A 2020 meta-analysis (Wisniewski, Zierer & Hattie) covers 435 studies (k = 994, N > 61,000) and re-examines the levels with a random-effects model. — [Frontiers / PMC6987456](https://pmc.ncbi.nlm.nih.gov/articles/PMC6987456). Commentary on the 2007 work questions its weighting; the 2020 paper addresses this with random effects.
- Nelson & Schunn (2009) coded 1,073 peer-feedback segments on writing (SWoRD system) for summarisation, specificity, explanation, scope and affect. Localisation of the problem predicted whether authors implemented the feedback; problem location, solution and performance summary were associated with understanding. — [Nelson & Schunn 2009 PDF](https://www.lrdc.pitt.edu/Schunn/papers/nelson-schunn-is2009.pdf); [Springer, doi 10.1007/s11251-008-9053-x](https://link.springer.com/article/10.1007/s11251-008-9053-x)
- Yang & Schunn (2026, Instructional Science) report that problem identification and explanation were consistently associated with higher implementation in revisions. **[UNVERIFIED — read from search snippet, not full text]** — [PDF](https://peerceptiv.com/wp-content/uploads/2026/07/Yang-Schunn-2026-Instructional-Science.pdf)
- Demszky et al. (AERA, Educational Evaluation and Policy Analysis, 2023) ran an RCT of an automated feedback tool (M-Powering Teachers) that gave teachers feedback on uptake of student ideas. Stanford reports improved uptake. This concerns teacher talk moves, not LLM tutor replies. — [Stanford News](https://news.stanford.edu/2023/05/08/ai-feedback-tool-improves-teaching-practices/). A follow-up in a mentoring programme (Learning at Scale 2023) reported a 10% average uptake improvement and a 5% reduction in mentor talk time — **[UNVERIFIED, secondary]**. No arXiv version was found.
- LLM feedback on open-ended maths questions: a 2024 study asks whether LLMs can replicate ITS feedback. I did not read the body. **[UNVERIFIED — lead]** — [arXiv 2405.06414](https://arxiv.org/html/2405.06414v2)

### Inferences
- Map the research to tutor response design: (1) name the single most important issue and its location in the learner's text (localisation, per Nelson & Schunn); (2) state what rule applies and cite it (task-level, per Hattie & Timperley); (3) give one concrete next step rather than a rewrite; (4) keep to 1 to 3 priorities, since Nelson & Schunn show implementation depends on clear, specific problems rather than volume. The "1-3" limit is my inference from that finding, not a number any source gives.
- Scaffolding over rewriting: the feedback literature favours task and process information that lets the learner revise. Rewriting a learner's answer removes the learning step. This is an inference; I did not find a source directly comparing scaffolding with rewriting.
- Avoid over-correction: keep feedback proportional to the error, and do not correct every error at once. No source found; treat as design guidance to test.
- Praise and self-directed feedback were least effective in the 2007 framework; keep tone encouraging but spend words on task information.

### Gaps
- No LLM-tutor study found that directly tests the 1-3 priorities rule, scaffolding versus rewriting, or over-correction.
- Demszky et al. evidence is about teacher uptake, not learner outcomes, and not LLM tutor responses.
- The 2026 Yang & Schunn claims were read from a snippet; check the full paper.
- The Hattie & Timperley levels and the 2020 meta-analysis are about human feedback; transfer to LLM output is unverified.

---

## Cross-cutting recommendations (inferences from the above)
1. Ground rules answers in a rules card retrieved by a forced first tool call, and require a citation to a card row for every rule claim. Verify claims against the card before display. Test each step.
2. Use constrained or JSON-validated output for the tool-call envelope and citation field, but keep factual verification separate, per the RANLP caveat.
3. Build the eval first: golden set with negatives, tool-call accuracy, unsupported-claim rate, citation precision/recall, pass^k, adversarial pass rate. Use it to choose the NIM model and prompt format. Do not pick a model from leaderboard snippets alone.
4. Start with NIM-listed native tool callers (Llama 3.3, Mistral, Qwen2.5, Nemotron 3) and add a sequential-call, JSON-protocol fallback. Verify current NIM model support before deploying.
5. Tutor responses: 1 to 3 localised, cited priorities; a concrete next step; no full rewrite.

## Source list (all URLs above, consolidated)
- https://arxiv.org/abs/2406.12045 (tau-bench)
- https://proceedings.iclr.cc/paper_files/paper/2025/hash/1b126cc38b8638e07bef37e7b2bb72bf-Abstract-Conference.html
- https://arize.com/glossary/tau-bench/
- https://alphaxiv.org/benchmarks/sierra/tau-bench
- https://gorilla.cs.berkeley.edu/leaderboard
- https://gorilla.cs.berkeley.edu/blogs/17_bfcl_v4_prompt_variation.html
- https://epoch.ai/benchmarks/berkeley-function-calling-leaderboard/review
- https://llm-stats.com/benchmarks/bfcl-v4
- https://arxiv.org/abs/2309.15217 (RAGAS)
- https://arxiv.org/abs/2309.11495 (CoVe); https://aclanthology.org/2024.findings-acl.212
- https://arxiv.org/pdf/2609.26229 (CoVe caveat, unverified)
- https://arxiv.org/abs/2310.11511 (Self-RAG); https://iclr.cc/virtual/2024/poster/18095
- https://arxiv.org/abs/2305.14627 (ALCE)
- https://arxiv.org/pdf/2603.24580 (RAG policy QA, title only)
- https://arxiv.org/html/2501.10868v3 (JSONSchemaBench)
- https://aclanthology.org/anthology-files/pdf/ranlp/2025.ranlp-1.124.pdf
- https://archive.docs.nvidia.com/nim/large-language-models/1.15.0/function-calling.html
- https://docs.nvidia.com/nim/large-language-models/1.3.0/function-calling.html
- https://docs.nvidia.com/nim/vision-language-models/1.7.0/function-calling.html
- https://arxiv.org/pdf/2501.13921 (Breeze 2, unverified number)
- https://arxiv.org/pdf/2604.20994 (function hijacking, title only)
- https://www.uky.edu/~gmswan3/575/Hattie_Timperly_2007.pdf
- https://pmc.ncbi.nlm.nih.gov/articles/PMC6987456
- https://www.lrdc.pitt.edu/Schunn/papers/nelson-schunn-is2009.pdf
- https://link.springer.com/article/10.1007/s11251-008-9053-x
- https://peerceptiv.com/wp-content/uploads/2026/07/Yang-Schunn-2026-Instructional-Science.pdf (unverified)
- https://news.stanford.edu/2023/05/08/ai-feedback-tool-improves-teaching-practices/
- https://arxiv.org/html/2405.06414v2 (lead, unread)
