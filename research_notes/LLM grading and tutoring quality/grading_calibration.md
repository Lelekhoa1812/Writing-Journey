# LLM Automated Essay Scoring: Reliability, Calibration and Defensibility for IELTS, TOEFL, PTE and TOEIC

Verification key: **[F]** = number or claim checked against the full source text via fetch. **[S]** = taken from a search snippet only, not opened; treat as unverified until checked. **[G]** = gap, not found.

Search budget note: roughly 16 tool calls. Several PDFs (ETS rubrics, IELTS descriptors, Pearson score guide, AIME-Con 2026 paper) returned binary or were not fetched, so their descriptor text is not reproduced here.

## Q1. Agreement of LLM zero-shot and few-shot scoring (QWK, exact, adjacent) and which prompt designs helped

### Takeaway
The most solid published numbers are from Lee et al. (2024), who show that decomposing the rubric into traits, scoring each trait in its own conversation, and requiring quotes before scores lifted zero-shot QWK on TOEFL11 from 0.03 to 0.46 for Llama2-7b, from 0.38 to 0.59 for Mistral-7b, and from 0.28 to 0.53 for ChatGPT (gpt-3.5-turbo). Independent 2026 work is more sceptical: LLM scores are highly self-consistent but over-confident, majority voting does not fix agreement, and agreement with humans remains moderate. No study I opened reports ELLIPSE or ICNALE zero-shot QWK, and no study I found reports IELTS-band data. Exact-agreement rates are rarely reported.

### Cited Findings
- Zero-shot QWK, TOEFL11, averaged over 8 prompts: ChatGPT (gpt-3.5-turbo) Vanilla 0.275 vs Multi-Trait Specialization (MTS) 0.526; Llama2-7b 0.025 vs 0.462; Llama2-13b 0.238 vs 0.567; Mistral-7b-instruct 0.375 vs 0.587. Source: [Lee et al. 2024, Table 2 [F]](https://arxiv.org/html/2404.04941v2)
- Same paper, ASAP averaged over 8 prompts: ChatGPT 0.407 vs 0.430; Llama2-7b 0.181 vs 0.483; Llama2-13b 0.205 vs 0.560; Mistral-7b 0.483 vs 0.550. Source: [Lee et al. 2024, Table 2 [F]](https://arxiv.org/html/2404.04941v2)
- MTS design: (1) an LLM derives traits and scoring criteria from the rubric (ASAP: per-prompt rubric; TOEFL11: IELTS Task 2 band descriptor, chosen as more fine-grained than the TOEFL rubric); (2) each trait is scored in its own two-turn conversation: quotes are retrieved and evaluated first, then a 0-10 score is assigned against the criteria; (3) trait scores are averaged after IQR-based outlier clipping and min-max scaled. Source: [Lee et al. 2024 [F]](https://arxiv.org/html/2404.04941v2)
- Ablation in Lee et al.: referring to the human rubric had negligible effect on average QWK, but removing the scoring criteria lowered it greatly. The authors say it is unclear whether criteria make scoring more consistent or only shift averages toward ground truth. Source: [Lee et al. 2024 [F]](https://arxiv.org/html/2404.04941v2)
- Lee et al. caveats: MTS is much slower (several rounds, criteria repeated per essay); the link between verbal evaluation and score is "unclear"; each run used one fixed seed; fairness risk by L1 group was noted but not assessable on ASAP. Source: [Lee et al. 2024 [F]](https://arxiv.org/html/2404.04941v2)
- Gap between MTS and supervised SOTA: Lee et al. text states 0.171 on TOEFL11 and 0.242 on ASAP [F]. A search snippet of the same paper gave 0.257 on ASAP [S]. The two disagree; use the full-text figure. Source: [Lee et al. 2024 [F]](https://arxiv.org/html/2404.04941v2)
- Reasoning-before-score and self-consistency: a 2026 AIME-Con paper (Yao et al.) reports LLMs were over-confident and highly consistent across runs, that majority voting did not improve agreement with humans over deterministic scoring, and that baseline chain-of-thought QWK was 0.46 for ChatGPT-4o and 0.30 for Claude Sonnet 4. Source: [Yao et al., AIME-Con 2026 [S]](https://aclanthology.org/2026.aimecon-main.31.pdf). The full-text fetch failed, so the QWK values are unverified.
- Rationale-based vs essay-based scoring: on ASAP Prompt 6 with GPT-4.1 and GPT-5, essay-based scoring generally beat rationale-based scoring on QWK. An ensemble of the two gave QWK 0.870. Source: [arXiv 2510.27131 [S]](https://arxiv.org/pdf/2510.27131.pdf). Unverified, single prompt.
- Rationale-augmented multi-trait scoring (RMTS): LLM agents create trait-specific rationales from rubrics, which a fine-tuned smaller model uses to predict scores. Reports gains on ASAP, ASAP++ and Feedback Prize. Source: [arXiv 2410.14202 [S]](https://arxiv.org/html/2410.14202v3). Not a zero-shot LLM result.
- Few-shot example selection with GPT-3.5 and GPT-4 snapshots (1-3 examples) on TOEFL11, measured by QWK. Source: [arXiv 2411.18924 [S]](https://arxiv.org/pdf/2411.18924). Numbers not extracted; the fetch returned binary. Check the paper's tables before citing.
- Holistic vs comparative judgment: Kim and Jo (2024) report that a comparative-judgment approach with GPT-4 outperformed rubric-based scoring. Source: [arXiv 2407.05733 [S]](https://arxiv.org/html/2407.05733v1). Snippet only.
- Simplified rubric: Yoshida (2025) reports a simplified rubric gave similar agreement to a detailed one for most models, including GPT-4o-mini. Source: [arXiv 2505.01035 [S]](https://arxiv.org/pdf/2505.01035v1). Snippet only.
- Multi-dimensional analytic scoring of 141 L2 graduate literature reviews (9 criteria, 10-point scale): GPT-4o, Gemini-1.5-flash and Llama-3 70B under three interaction modes. Best human-LLM adjacent agreement (AAR1, within 1 point) ranged 0.59 to 0.88. LLM self-stability AAR1 was at least 0.81, mostly above 0.90. Human-human agreement was "almost always higher" than human-LLM. LLMs were furthest from humans on cohesion (C7). Source: [Multi-dimensional analytic assessment, arXiv 2502.11368v2 [F]](https://arxiv.org/html/2502.11368v2). Exact per-criterion QWK is in an appendix not captured.
- Logprob-based scoring: a 2026 AIME-Con workshop paper reports two token-likelihood methods were much better calibrated than text-generated scores, with similar accuracy. Source: [aimecon-wip.22 [S]](https://aclanthology.org/2026.aimecon-wip.22.pdf). Requires next-token probabilities, usually open-weight models.
- Ordinal expected value: CORN and CAROL ordinal methods predict a score distribution; the expected value (probability-weighted sum over score levels) is one predictor, alongside median and mode. Source: [aimecon-main.55 [S]](https://aclanthology.org/2026.aimecon-main.55.pdf).
- Essay-level multi-trait: a 2024 search snippet (not opened) says GPT-4 with few-shot prompting scored below fine-tuned GPT-3.5 on ASAP. Source: [arXiv 2401.06431 [S]](https://arxiv.org/pdf/2401.06431v1.pdf). Unverified.

### Inferences
- The largest documented lift comes from structure, not from model choice: trait decomposition plus evidence quotes before scoring. This is consistent with Lee et al.'s ablation but is confounded by per-trait separation and extra compute. Test each component separately in AXION's own harness.
- Self-consistency (repeated sampling) buys little agreement. Use repeated runs to estimate variance, not to lift accuracy.
- Expected-score-from-logprobs is the most promising route to a calibrated, continuous score, but only available on open-weight or logprob-exposing APIs. Verify before relying on it.
- Reported agreement levels are mostly below the thresholds an examination body would accept for a sole scorer. Treat LLM scores as a second rater or triage, not a final score, unless local validation shows otherwise.

### Gaps
- No verified ELLIPSE or ICNALE zero-shot QWK found. The 2026 Data Mining and Knowledge Discovery paper (Springer, s10618-026-01193-z) claims ELLIPSE coverage but was not opened [S]. Source: [s10618-026-01193-z [S]](https://link.springer.com/article/10.1007/s10618-026-01193-z).
- No study found reporting exact-match or adjacent agreement for LLM zero-shot scoring on IELTS-band or TOEIC data. Exact-agreement rates are rarely reported across the sources reviewed.
- Few-shot with human scores (anchor essays) on TOEFL11 or ASAP: quantitative effect not extracted. Check [arXiv 2411.18924](https://arxiv.org/pdf/2411.18924) tables.
- No multi-model ensemble QWK result extracted beyond the single 0.870 ensemble figure.

---

## Q2. Known LLM grader biases and proven mitigations

### Takeaway
Verbosity and position bias are documented for pairwise judges, with GPT-4 generally more robust than GPT-3.5 and Claude-v1. Swap augmentation, few-shot judging and reference-guided grading each reduce failure rates in measured tests. For essays, the bias of most concern is probably leniency and length-related inflation, which I did not find quantified for AES specifically. Evidence for dialect penalisation and task-response gating in LLM graders was not found in the sources reviewed.

### Cited Findings
- GPT-4 vs human agreement (MT-Bench, pairwise): 66% counting ties, 85% excluding ties; human-human 63% and 81%. Source: [Zheng et al. 2023, arXiv 2306.05685v4 [F]](https://arxiv.org/html/2306.05685v4)
- Position bias under swapped order (default prompt): GPT-4 65.0% consistent, 30.0% biased to first position, 5.0% to second. GPT-3.5 46.2% consistent, 50.0% biased to first. Source: [Zheng et al. 2023 [F]](https://arxiv.org/html/2306.05685v4)
- Verbosity bias ("repetitive list" attack, 23 answers): failure rate 91.3% for Claude-v1 and GPT-3.5; 8.7% for GPT-4. Source: [Zheng et al. 2023 [F]](https://arxiv.org/html/2306.05685v4)
- Self-enhancement: GPT-4 favours its own output with a 10% higher win rate; Claude-v1 25%; GPT-3.5 none detected. Authors say the data are too limited to conclude. Source: [Zheng et al. 2023 [F]](https://arxiv.org/html/2306.05685v4)
- Mitigation, few-shot judge: GPT-4 consistency rose from 65.0% to 77.5%; first-position bias fell from 30.0% to 10.0%; second-position bias rose from 5.0% to 12.5%; agreement with humans similar; prompts about 4x more expensive. Source: [Zheng et al. 2023 [F]](https://arxiv.org/html/2306.05685v4)
- Mitigation, reference-guided grading (math failure test, 20 judgements): failure 14/20 (70%) to 3/20 (15%). Chain-of-thought alone: 14/20 to 6/20, though CoT judges can copy the reference's mistakes. Source: [Zheng et al. 2023 [F]](https://arxiv.org/html/2306.05685v4)
- Swap augmentation (declare a win only if preferred in both orders, else tie) is described but no numeric effect is given in the text. Source: [Zheng et al. 2023 [F]](https://arxiv.org/html/2306.05685v4)
- Position bias reinterpretation: a 2024 paper argues verbosity and self-enhancement effects are largely position bias driven by answer-quality differences. Competing interpretation. Source: [arXiv 2406.07791 [S]](https://arxiv.org/html/2406.07791v1)
- Style bias dominates in a 2026 single-author preprint (0.76 to 0.92 across models vs position bias at most 0.04). Source: [arXiv 2604.23178 [S]](https://arxiv.org/pdf/2604.23178). Unverified; check before use.

### Inferences
- For essay scoring, the verbosity mitigation most likely to transfer is an explicit length-neutral instruction plus a check that score correlates with length only through content, but this is inference, not a tested result.
- Rubric-anchored (reference) grading is the strongest measured mitigation in the set; apply it with anchor essays.
- Self-preference matters if the grader and the generator (e.g. the tutor writing model answers) are the same model family. Use a different family as the grader for model answers.
- Position bias is small for pairwise designs but matters for listwise or multi-essay prompts. Randomise order and record it.

### Gaps
- Leniency or inflation in LLM essay scoring: not quantified in the sources reviewed.
- Dialect or L1 over-penalisation in LLM graders: no verified result found. Lee et al. note fairness risk only [F].
- Task-response gating (score capped when the response does not address the task): no study found testing this for LLMs. It is a prompt design choice, not a validated effect.

---

## Q3. How calibration is verified in practice

### Takeaway
Published studies verify calibration mainly through QWK and AAR1 against human scores, self-consistency across repeated runs, and position consistency. Monotonicity tests on degraded essays, drift monitoring and formal anchor sets were not found as reported procedures in the sources I opened. Treat these as practices to build, not established standards.

### Cited Findings
- Human-adjacent threshold: Lee et al. use QWK; the multi-dimensional study uses AAR1 (within 1 point). LLM self-stability was AAR1 at least 0.81 and mostly above 0.90. Source: [arXiv 2502.11368v2 [F]](https://arxiv.org/html/2502.11368v2)
- LLM scores show high intra-model consistency regardless of temperature, but inter-model consistency is only moderate, and intra-model consistency did not track accuracy. Source: [PMC12909151 [S]](https://pmc.ncbi.nlm.nih.gov/articles/PMC12909151/). Science items plus ASAP; snippet only.
- Human-human agreement is the benchmark that LLM-human agreement is compared against in both MT-Bench [F] and the L2 literature review study [F].
- Temperature was 0.1 with a fixed seed in Lee et al., single run per setting [F]. Source: [arXiv 2404.04941v2 [F]](https://arxiv.org/html/2404.04941v2)

### Inferences
- A defensible calibration protocol for AXION would combine: (1) a human-scored anchor set spanning all bands, with QWK, exact and adjacent agreement against each examiner; (2) repeated runs (e.g. 5) to estimate test-retest variance and flag unstable essays; (3) order-swapped and degraded-essay tests (remove paragraphs, shuffle, truncate, add padding) to check monotonicity; (4) a drift check on a fixed anchor set after every model or prompt change.
- Thresholds should be set against inter-rater human agreement on the same data, not against an arbitrary number, because published human-human QWK varies by exam.
- Use the ordinal/expected-score output when available, because it gives a continuous signal for threshold testing.

### Gaps
- No published monotonicity-test-on-degraded-essays result for LLM AES was found. This is a recommendation, not an established finding.
- No public drift-monitoring study for LLM AES was found.
- No IELTS or PTE official threshold for automated rater agreement was found. Verify with exam-body documentation before citing.

---

## Q4. Evidence for rater-style feedback quality (quote grounding, error-annotation precision, GEC checks)

### Takeaway
A 2025 study evaluating LLM feedback on 141 L2 literature reviews found that feedback tied to specific essay parts and corrections correlated better with specificity and helpfulness ratings than raw problem counts. Grounding feedback in quotes is part of the MTS design but its effect on quality was not isolated. GEC-based precision checks exist as a method but numbers were not extracted.

### Cited Findings
- Feedback evaluation framework ProEval: problem extraction F1 of 0.92; classification accuracy at least 87%. Problems that point to specific essay parts and offer corrections correlated more strongly with o1-mini's specificity and helpfulness ratings than problem counts. Source: [arXiv 2502.11368v2 [F]](https://arxiv.org/html/2502.11368v2). The judge was o1-mini; judge-on-judge validity is a limitation.
- LLMs always commented and identified problems; humans did not always comment. Feedback produced one question at a time was longer and identified more problems. Source: [arXiv 2502.11368v2 [F]](https://arxiv.org/html/2502.11368v2)
- Comment BERTScore was typically no lower than 0.67 across runs. Source: [arXiv 2502.11368v2 [F]](https://arxiv.org/html/2502.11368v2)
- Implicit evaluation of grammatical error feedback: Bannò, Knill and Gales (Cambridge) match feedback to essays from a set of alternatives, avoiding manual feedback labels. Source: [arXiv 2408.09565 [S]](https://arxiv.org/html/2408.09565v1)
- Precision-style checks: feedback comments are scored on whether they identify real problems and whether each correction is correct. Source: [aimecon-main.43 [S]](https://aclanthology.org/2026.aimecon-main.43.pdf). Snippet only.
- ERRANT extracts and categorises edits, useful for GEC-based precision checks of suggested corrections. Source: search snippet only, not opened [S]; the 2502.11368v2 paper [F] does not use ERRANT in the captured text. Locate and cite the original ERRANT paper before use.

### Inferences
- An implementable grounding check: require each comment to cite a verbatim span; verify the span exists in the essay string (exact match after normalisation). Reject comments whose span is absent. This is deterministic and cheap.
- Error-annotation precision: run a GEC model or ERRANT on the essay and check whether the LLM-flagged errors overlap with GEC-detected edits. Report precision on a human-labelled sample rather than assuming it.
- Feedback quality should be judged by specificity and correction validity, not by length or count.

### Gaps
- No verified precision/recall numbers for LLM error annotation against GEC systems were extracted.
- No study of quote-grounding effect size on score or feedback accuracy was found outside the MTS ablation, which did not isolate quotes.

---

## Q5. Exam-specific descriptor facts that affect prompt design

### Takeaway
IELTS Writing has four public criteria (Task Response, Coherence and Cohesion, Lexical Resource, Grammatical Range and Accuracy), each scored 0-9, with official wording revised in 2023. TOEFL iBT's current writing rubric scoring is 0-5 holistic for the older Independent task, which has been replaced; scoring is reported as AI plus certified human raters converted to a 0-30 section score. PTE Academic uses trait-based scoring with a Form gate (word count) before content and other traits are scored, and a content score of 0 for off-topic responses. I did not verify the full descriptors for any exam.

### Cited Findings
- IELTS Writing: the four public criteria are scored 0-9 on the public band descriptors; the 2023 IELTS Writing Scales Review clarified ambiguous wording. Source: [IELTS writing scales review summary, Clark et al. 2023 [S]](https://ielts.org/cdn/Research/ielts-writing-scales-review-and-update-summary-overview-clark-et-al-2023.pdf); [IELTS band descriptors PDF [S]](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-writing-band-descriptors.pdf). Use the current IELTS.org PDF; third-party copies conflict in wording. Descriptor text not fetched.
- IELTS Band 8-9 Task Response: task covered appropriately and sufficiently with logically sequenced information; Band 9 requires very natural vocabulary with only rare slips. Source: [IELTS.org descriptor [S]](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-writing-band-descriptors.pdf).
- TOEFL iBT: the Independent Writing task was replaced by Writing for an Academic Discussion in the 2023 update. The 0-5 Independent rubric is therefore for the older format. Source: [ETS RM-23-06 [S]](https://www.ets.org/Media/Research/pdf/RM-23-06.pdf); [ETS Independent Writing page [S]](https://www.ets.org/toefl/test-takers/ibt/transcript/writing-independent.html).
- TOEFL scoring method: AI scoring combined with certified human raters, converted to a 0-30 section score. Source: [ETS Independent Writing page [S]](https://www.ets.org/toefl/test-takers/ibt/transcript/writing-independent.html).
- TOEFL 0-5 rubric: holistic, single score per essay per third-party commentary. Source: [Magoosh TOEFL guide [S]](https://magoosh.com/toefl/toefl-sample-responses-and-how-to-grade-yourself/). Secondary source; the ETS rubric PDF was not fetched: [ETS TOEFL iBT writing rubrics PDF [S, not fetched]](https://www.ets.org:443/content/dam/ets-org/pdfs/toefl/toefl-ibt-writing-rubrics.pdf).
- PTE Academic (2024 Score Guide V2): scoring runs content first; if the response is absent or irrelevant, content scores 0. A Form check (word count) runs next; essays under 120 words fail Form and score 0 on that trait. Remaining traits: vocabulary, spelling, grammar, development, structure and coherence, general linguistic range. Source: [PTE Academic Score Guide 2024 V2 [S]](https://pearsonpte.com/ctf-assets/yqwtwibiobs4/6zw8wkJsHzW4YMclYkfyNc/f447188ca6d32672bb684acd68a5f64f/pte-academic-score-guide-2024-V2.pdf).
- PTE trait maxima: grammar, general linguistic range, vocabulary range and spelling each max 2 points per a Pearson article; content has the highest maximum (value not found). Source: [Pearson PTE score guidance article [S]](https://www.pearsonpte.com/articles/part-1-writing-self-improvement/). Secondary.
- PTE spelling: a Pearson blog says more than 1 spelling mistake means zero for the question. This conflicts with the Score Guide's stance and is unverified. Treat as unverified. Source: [Pearson blog [S]](https://www.pearsonpte.com/articles/part-1-writing-self-improvement/).
- Multiple PTE Score Guide versions exist (April 2021 V15, 2024 V2, November 2024 Institution V13). Confirm the current version before using descriptors. Source: [Pearson score guide page [S]](https://www.pearsonpte.com/score-guide).

### Inferences
- Gating matters: for PTE, a deterministic Form (word count) and Content (relevance) check should run before any LLM trait scoring. For IELTS, Task Response is a natural gate for overall band in some examiner practice, but the official public descriptors do not formally gate other criteria; do not encode a gate unless the official document requires it.
- Because IELTS criteria are separate, scoring each criterion separately (as in MTS) aligns better with the official structure than a single holistic score.
- TOEFL's 0-5 holistic guide differs in shape from IELTS and PTE; prompts should use the scale the exam uses, with the caveat that the Independent task is retired.
- Do not treat third-party band summaries as authoritative. Use the exam-body PDFs.

### Gaps
- Exact IELTS, TOEFL and PTE descriptor text was not extracted. Quote from the official PDFs before writing rubric prompts.
- No LLM study was found that validated IELTS criteria scoring against examiner scores.
- TOEIC Writing: no source opened.
- ICNALE: no source opened.

---

## Implementable techniques (from the findings above)

Each item cites the finding it rests on. Effect sizes are as reported in the source, not validated for AXION.

1. Trait decomposition with quote-first scoring, one conversation per trait, averaged after outlier clipping: Lee et al. zero-shot TOEFL11 QWK gains of about 0.25 for ChatGPT [F].
2. Scoring criteria in every prompt: removing criteria dropped average QWK sharply in the Lee et al. ablation [F].
3. Anchor essays with human scores (few-shot): direction supported by Yao et al. and Kim and Jo, numbers unverified [S].
4. Order randomisation and swap checks for any comparative or multi-essay step: position consistency was 65% for GPT-4 without mitigation [F].
5. Few-shot judge for consistency: 65% to 77.5% for GPT-4 in the MT-Bench study [F].
6. Reference-guided grading for objective components: failure 70% to 15% in the MT-Bench math test [F].
7. Repeated runs to measure variance, not to lift accuracy: majority voting did not improve human agreement [S].
8. Expected-score output from logprobs for open-weight models: more calibrated than text scores in one 2026 workshop paper [S].
9. Span-verbatim grounding check for feedback, verified by string matching: inference, not tested in the sources.
10. Deterministic PTE Form and Content gates before LLM trait scoring: from the PTE 2024 Score Guide [S].

## Recommended validation before production use (inference from above)

- Human-scored anchor set across all bands, with QWK, exact and adjacent agreement per criterion, against two or more examiners where possible.
- Repeat-run variance: 5 runs per essay, report AAR1 across runs.
- Degraded-essay monotonicity: remove or shuffle paragraphs, truncate, and expect monotone score drop; this is untested in the sources I reviewed.
- Length-control test: compare scores of length-matched essays with differing content quality.
- Drift check: fixed anchor set re-scored after each model or prompt change.

## Source conflicts noted
- Lee et al.: 0.171 (TOEFL11) and 0.242 (ASAP) in the full text [F] vs 0.257 (ASAP) in a search snippet [S]. Use the full-text figures.
- Lee et al. zero-shot numbers: a Springer 2026 snippet reads 0.437 as a QWK score; 0.437 is the gain (0.025 to 0.462) [F against S].
- PTE spelling rule: Pearson blog (zero for more than 1 spelling error) vs Score Guide. Unresolved.
- Position bias vs style bias interpretations: [arXiv 2406.07791 [S]](https://arxiv.org/html/2406.07791v1) vs [arXiv 2604.23178 [S]](https://arxiv.org/pdf/2604.23178). Unresolved.

## Not checked
- AXION internal SharePoint library (00. AI Governance) was not consulted in this task.
- ELLIPSE and ICNALE LLM zero-shot results: not found.
- IELTS, TOEFL and PTE official rubric PDFs: not fetched; descriptor wording is not quoted.
