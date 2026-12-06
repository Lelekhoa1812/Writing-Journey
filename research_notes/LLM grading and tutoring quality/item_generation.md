# LLM-generated writing-test items: standards, failure modes and validation

Scope: IELTS Academic Task 1 and Task 2, PTE Summarize Written Text and Write Essay, TOEFL Build a Sentence, Write an Email and Academic Discussion, TOEIC Writing Q1-8. Research conducted from web sources only; no official item-writing manuals for these exams were read in full. Items marked UNVERIFIED come from search snippets, secondary sites, or my own inference.

Source-quality caveats up front:
- ETS TOEIC page and PTE/IELTS pages were mostly read through search snippets. The ETS TOEIC fetch failed (header overflow), and the ETS TOEIC sample PDF that was fetched turned out to be a brand book with no readable Q1-5 items.
- The IELTS Australia question-types page and ielts.org returned 403 and 404, so their content is snippet-only or missing.
- No real verbatim TOEIC Q1-5 keyword pairs or IELTS prompts were verified from an official source in this session.

---

# Writing-test item standards and automated validation

## Q1. What official guidance and published studies say makes a writing prompt valid, fair and correctly difficult?

### Takeaway
Official and psychometric sources agree on the principles (construct-relevant content, clear task instructions, no unfair barriers, fairness and sensitivity review, empirical difficulty checks), but the publicly available text on writing-prompt specifics is thin. The most usable public material is ETS's fairness guidelines, the Haladyna et al. item-writing taxonomy (designed for multiple-choice items, so only partly transferable), and the ALTE/Council of Europe test-development manuals.

### Cited Findings
- ETS applies sensitivity review for stereotyping and for content that is sexist, racist or otherwise offensive toward any group, followed by differential item functioning (DIF) analysis before items are accepted. Staff who write and review items are trained in this process. — [ETS fairness guidelines](https://ets.org/about/fairness/guidelines); [ETS fairness overview](https://www.ets.org/about/fairness)
- ETS defines fairness as a test being equally valid for different groups, and its fair-test guidelines include avoiding unnecessary barriers for diverse test takers. — [ETS Guidelines for Developing Fair Tests and Communications](https://www.cn.ets.org/content/dam/ets-org/pdfs/about/fair-tests-and-communications.pdf)
- ETS notes fair content varies by country, and publishes International Principles for the Fairness of Assessments for developing locally appropriate guidance. — [ETS fairness review international](https://www.de.ets.org/content/dam/ets-org/pdfs/about/fairness-review-international.pdf)
- Haladyna, Downing and Rodriguez (2002) validated a taxonomy of 31 multiple-choice item-writing guidelines from 27 testing textbooks and 27 research studies/reviews. Authors designed it mainly for classroom assessment. — [UMN experts record](https://experts.umn.edu/en/publications/a-review-of-multiple-choice-item-writing-guidelines-for-classroom/). Item-level wording was taken from secondary summaries (e.g. [UNM copy](https://cpl.health.unm.edu/AssetListing/Writing-Questions-for-Learning-and-Assessment-2573/Rules-for-Multiple-Choice-Items-Haladyna-et-al-2002-5943), [bookdown summary](https://bookdown.org/stefanmosjos/manualesitems/_book/haladyna-2002.html)); I did not check the original article.
- A later quantitative review reportedly found 21 of the older rules had been studied empirically and 24 had no empirical basis. — [MSU catalog record](https://catalog.lib.msu.edu/Record/folio.in00003963963/Description) (secondary; UNVERIFIED in primary)
- ALTE/Council of Europe materials cover item-writer recruitment and training, item-writing specifications, quality control, and an item-selection/pretesting/revision workflow. — [ALTE QA checklist, Unit 1 Test Construction (2017)](https://alte.wildapricot.org/resources/Documents/ALTE%20Quality%20Assurance%20Checklist%20Unit%201%20-%20Test%20Construction%20-%202017.pdf); [Council of Europe manual (revised)](https://rm.coe.int/new-revised-manual-for-language-test-development-and-examining-joint-p/48802cc30d). A document titled "Principles of Good Practice" is at [Cambridge English PDF](https://Www.cambridgeenglish.org/Images/22695-principles-of-good-practice.pdf); I did not confirm its edition year (search snippets say 2020, UNVERIFIED).
- Scoring criteria for writing (as published by the test owners) are the main validity anchors for item design:
  - TOEIC Q1-5: appropriate grammar and relevance of the sentence to the picture. — [ETS speaking/writing page](https://www.ets.org/toeic/about/speaking-writing.html) (snippet only)
  - TOEFL: Write an Email measures clear writing, staying on topic, basic conventions; Academic Discussion measures idea development, response to others, academic tone; Build a Sentence measures sentence-structure understanding. — [ETS TOEFL writing page](https://www.ets.org/toefl/test-takers/ibt/about/content/writing/) (fetched)
  - IDP on IELTS Task 1: paraphrase the prompt in 1-2 sentences, introduce every visual, give an overview without figures, select and report key features, support with figures and correct number scale. — [IDP Task 1 task-achievement article](https://ielts.idp.com/prepare/article-ielts-academic-writing-task-1-band-7-task-achievement) (IDP is a prep provider, not the official band descriptors)
- Automatic item generation (AIG) validity: expert review is the field's default safeguard, but several papers argue it does not by itself establish psychometric validity; empirical item functioning evidence is still needed. — [arXiv 2608.23766 "What Reaches Expert Review?"](https://arxiv.org/pdf/2608.23766) (snippet); [Sommer & Arendasy (2025) critical review of automatic/transformer-based AIG](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12387605/) (snippet)

### Inferences
- Writing items need the same fairness layer as selected-response items. A reasonable checklist for AXION-generated prompts: no stereotyped characters or roles, no culture-specific references that require local knowledge (sports, holidays, currencies, brands), no religion, politics or trauma content, and no items that rely on US-only institutions unless the test is US-specific. This is derived from ETS guidance plus common practice, not an ETS rule for these exams.
- Haladyna's rules for stems (avoid negative stems, avoid "all of the above", keep options parallel, avoid longest-answer cues) map to writing prompts only loosely. The transferable principles are: one clear task, no giveaway wording, no double-barrelled instructions, and no answer-leaking hints in the prompt.
- Difficulty for writing prompts is set mostly by the task demands (word-count range, number of data points, number of claims to synthesise, sentence complexity required), not by vocabulary alone. This is an inference from the scoring criteria above.

### Gaps
- Could not read the full ETS Standards for Quality and Fairness, nor an ETS or Cambridge document with item-writing rules for productive writing tasks. Needed to make the fairness rubric authoritative.
- Could not confirm the current AERA/APA/NCME Standards language on item development (not searched).
- Could not verify the Haladyna 2002 wording primarily.

---

## Q2. What have 2023-2026 papers found about LLM-generated items: failure modes, diversity/mode collapse, difficulty control and validation pipelines?

### Takeaway
LLMs generate usable reading items zero-shot, but quality is uneven, expert review is needed, and repeated generation from one model converges on a narrow output range. Repeated-prompting diversity can be controlled with an embedding memory and rejection thresholds, and that works for test-like items in tests reported so far. Difficulty control and CEFR estimation are prompt-sensitive and need deterministic checks alongside LLM judgment.

### Cited Findings
- German reading-comprehension MCQ generation (zero-shot): Llama 2 and GPT-4 both produced items of acceptable quality; GPT-4 clearly outperformed Llama 2. An LLM test-taker protocol with a "text informativity" metric (guessability, answerability) was proposed, and GPT-4 as automatic evaluator was closest to human annotators. The authors say there is no consensus on evaluation methods and no valid automatic metrics. — [Säuberli & Clematide, arXiv 2404.07720](https://arxiv.org/abs/2404.07720). Note: the paper's text has a correction about swapped settings in Section 4.5.
- Health-professions systematic review (secondary snippet, UNVERIFIED in primary): about 67% of LLM items were accurate or needed only minor revision; about 37% of distractors were non-functioning; human-written items ranked higher on every critical psychometric parameter. — Source not located with a URL; treat as UNVERIFIED.
- Educational item diversity (ICML 2026 paper, snippet): baseline generations showed 67-81% more intra-model lexical similarity than human reference distributions; prompting mostly changed surface wording rather than content. — [ICML 2026 virtual paper 68549](https://icml.cc/virtual/2026/68549) (snippet only; UNVERIFIED figures)
- Simulated K-12 sentence-reading tests (2023): similarity was much higher across model runs than within a single generation batch; the authors attribute this partly to preference tuning. — [arXiv 2310.06837](https://arxiv.org/pdf/2310.06837) (snippet only)
- "The Price of Format": diversity under chat templates is much lower than under simple prompts, even at high temperature. — [arXiv 2505.18949](https://arxiv.org/pdf/2505.18949) (snippet only)
- Dynamic Context Evolution (DCE), exam-question generation, GPT-5-mini and Claude Haiku 4.5 (per snippet): naive prompting produced 34% collapse rate and 16.8% effective-diversity retention over 1,000 ideas in 200 batches of five; a self-assessment "verbalized tail sampling" filter (discard ideas scored probability >= 0.10), a persistent ChromaDB semantic memory (reject cosine similarity >= 0.85 against stored ideas, text-embedding-3-small), and adaptive prompting (last 10 ideas, over-represented regions, category gaps) gave 0% collapse and 26.2% retention with 919 accepted ideas. Domain: introductory biology and computer science. Cost about USD 0.50 per 1,000 candidates. — [arXiv 2604.07147](https://arxiv.org/html/2604.07147v1) (fetched)
- DCE limitations as stated by the authors: only three domains; self-reported probabilities are not calibrated; results depend on model snapshots; cosine similarity is a lossy proxy for conceptual similarity; the threshold is domain-dependent (raising the threshold from 0.85 to 0.90 kept 164 examples rather than 54 in a downstream test); only 2-3 seeds; EDV difference not significant (p = 0.50). — same source
- LLM-based item validity frameworks: a 2026 ACL/AIME-CON paper proposes a validity argument framework for automated item generation comparing AI and human items (per snippet). — [aclanthology 2026.aimecon-main.57](https://aclanthology.org/2026.aimecon-main.57.pdf) (snippet; attribution to this specific paper UNVERIFIED)
- Pipelines named in search results, with no URL verified: AI-GENIE (LLM generation then network-psychometric filtering, reduced expert input); STAIR-AIG (structured expert checkpoints). These are names only in this session.
- CEFR text and word-level estimation by LLMs:
  - Prompting vs fine-tuning for CEFR text classification; balanced human-annotated data matters, especially for A1. — [Comelles Pujadas 2026, UB repository](https://diposit.ub.edu/items/3f4ce6f8-07a1-4b94-9742-59884dcab227/full) (snippet)
  - Word-level CEFR difficulty by LLMs is highly prompt-sensitive; simpler prompts often do better; adding CEFR descriptors did not reliably help. — [ANLP 2026 Q4-9](https://www.anlp.jp/proceedings/annual_meeting/2026/pdf_dir/Q4-9.pdf) (snippet)
  - Ace-CEFR dataset: authors claim models trained on it beat human experts at difficulty measurement (self-reported, not independently verified). — [arXiv 2506.14046](https://arxiv.org/html/2506.14046v1) (snippet)
  - CEFR-J vocabulary lists used to check whether LLM-simplified texts use words at intended levels. — [RANLP 2025](https://aclanthology.org/anthology-files/pdf/ranlp/2025.ranlp-1.18.pdf) (snippet)
  - Zero-shot LLM readability rating on a 1-6 CEFR-based scale (2026). — [arXiv 2604.24470](https://arxiv.org/pdf/2604.24470) (snippet)
- Text-to-chart validation (relevant to IELTS Task 1 items): cycle-consistency checks regenerate a description from generated code/charts and compare (Text2Chart31); DEEPCHART (1,482 instances) evaluates source-data extraction, derived-data reasoning and rendering in stages; ChartAnchor scores semantic data fidelity by structured tuple matching, with execution and visual checks. A VQA-based framework found LLM-generated charts underperform on ChartQA and PlotQA accuracy. — [arXiv 2410.04064](https://arxiv.org/pdf/2410.04064); [arXiv 2608.26757](https://arxiv.org/pdf/2608.26757); [arXiv 2512.01017](https://arxiv.org/html/2512.01017v3) (all snippet-level except none fetched)

### Inferences
- Generate-verify-repair is the consistent pattern: a generator with diversity controls, deterministic rule checks (word count, number of data points, required keywords), an LLM critic against a rubric, a human expert gate, then pilot psychometrics. Expert review alone is not sufficient evidence of validity.
- Mode collapse is a generation-process problem. Use a rolling memory of accepted items (embedding index plus n-gram/topic-tag index), inject recent items and under-covered topics into the prompt, and reject near-duplicates at generation time rather than after.
- Difficulty should be controlled by explicit, checkable parameters (word limits, number of data series, required sentence complexity, allowed vocabulary list levels) rather than by asking the model for "B2-level" text.
- Use the LLM as test taker only as a supplementary check. Säuberli & Clematide show it is informative, but it does not replace human piloting.

### Gaps
- No primary full-text check of the health-professions review numbers.
- No verified comparison of LLM-generated writing prompts (as opposed to MCQ items) against human-written prompts on difficulty, discrimination or fairness.
- Calibrated thresholds for embedding dedupe on short writing prompts were not found; the 0.85 cosine threshold comes from DCE on ideas, not from test items.
- No published measurements of CEFR-level agreement between LLM judges and expert raters for writing prompts were found.

---

## Q3. Concrete, measurable checks for IELTS Task 1 chart items

### Takeaway
IDP's public guidance gives the reporting requirements (overview without figures, key features, correct number scale, all visuals introduced). It does not publish a machine-checkable item specification. The checks below are my inference, built from those requirements and from text-to-chart verification research. Treat them as candidate code checks, to be calibrated against real items.

### Cited Findings
- Visual types: IELTS Task 1 uses table, chart, diagram, process, graph or map, and may include one or more visuals. — [IDP Task 1 article](https://ielts.idp.com/prepare/article-ielts-academic-writing-task-1-band-7-task-achievement)
- Process diagrams: cover each stage, any extra step, and materials/equipment. Map tasks: what stayed the same, what changed, what is new. — same source
- Overview should summarise trends and noticeable features without figures. — same source
- Data: support features with figures; read the y-axis carefully; reporting value by value drops responses to about band 5 (IDP claim, secondary). — same source
- Line graphs: IELTS Australia says line graph tasks can include 2, 3, 4 or up to 6 lines. — [IELTS Australia question types](https://ielts.com.au/australia/prepare/article-ielts-writing-task-1-question-types) (search snippet only; page returned 403)
- Real prompt examples (secondary, snippet): IELTS Advantage model set includes a bar graph of average earnings in the Republic of Ireland and a line graph of stock values for four high-tech companies over 2011-2016. — [IELTS Advantage Task 1 sample set (SlideShare)](https://www.slideshare.net/slideshow/task1samplespdf/252128776) (UNVERIFIED as official)
- Official IELTS sample prompts were not retrieved (ielts.org page returned 404; IDP and Magoosh pages carry bar/line samples with model answers: [IDP](https://ielts.idp.com/prepare/article-ielts-academic-writing-task-1-band-7-task-achievement), [Magoosh](https://magoosh.com/ielts/ielts-writing-task-1-sample-questions-practice-resources/)).

### Inferences: candidate checks for chart-item validation
Structural (code-checkable):
1. Visual type is one of the allowed set (bar, line, pie, table, process, map, mixed). Process and map items must have stages or zones, not numeric series.
2. Series count between 1 and 4 for bar and line charts (typical IELTS pattern; the 2-6 line range from IELTS Australia is wider). Flag any chart with more than 6 lines as too dense.
3. Category count per series between about 4 and 10 for bars; x-axis time points between about 5 and 12 for lines. These bounds are inference, not from a source.
4. Units and scale stated on axis or in title (number, %, $, thousands, millions). Every numeric value must be printable with the stated scale.
5. Pie charts: values sum to 100% (or to the stated total within rounding).
6. Time ranges: monotonic x-axis labels, no duplicate periods, range of 3 or more periods.

Data plausibility (code-checkable on the data table):
7. No negative counts where the quantity cannot be negative; no implausible values for the domain (e.g. population share above 100%).
8. Values have a realistic spread: no series that is flat at zero or identical across all series, unless the item is about that.
9. Avoid pure ties at the key extremes that would make the overview ambiguous.

Overview existence (computable from data):
10. A describable overview exists: at least one of (a) a clear maximum or minimum that is unique, (b) an overall trend direction over the period, (c) a crossover between series, (d) a stated dominant share. Compute these from the data and require at least two.
11. Overview must not depend on reading exact values (check that the key features survive rounding to the chart's displayed precision).

Verification against the rendered visual:
12. Cycle check: have an LLM or a VLM describe the rendered chart without seeing the data table, then compare extracted values with the table (tolerance set per scale). Mismatch flags a render or label defect. Supported by text-to-chart cycle-consistency work (Text2Chart31) and staged checks (DEEPCHART).
13. Prompt-level checks: prompt does not reveal the overview or the answer; it introduces the visual but does not describe trends; no more than one or two sentences of prompt text per visual.

### Gaps
- Real IELTS Task 1 prompt wording was not verified against an official source. The only verified wording is from IDP guidance about the task requirements, not the prompts themselves.
- The numeric bounds above (series count, category count, value ranges) are inference. Calibrate against a set of real IELTS charts before use.
- Whether IELTS uses chart types beyond bar, line, pie, table, process and map (e.g. mixed charts) at the current test version was not confirmed from an official page.

---

## Q4. TOEIC Writing Q1-5: how real items constrain keywords and how to render or describe pictures

### Takeaway
ETS describes Q1-5 as one sentence per picture, using two supplied words or phrases, with the word forms and order free to change. Scoring is grammar and picture relevance. The official real keyword pairs and picture set were not retrieved in this session. Rendering pictures programmatically is viable for validity only if the scene is unambiguous and the keywords map to visible, nameable actions or objects.

### Cited Findings
- ETS: candidates get two words or phrases per picture; they can change word forms and use the words in any order; the sentence is scored on grammar and relevance to the picture. — [ETS TOEIC speaking/writing page](https://www.ets.org/toeic/about/speaking-writing.html) (search snippet only; the direct fetch failed)
- Writing is 8 questions, about 60 minutes, scored 0-200 (ETS snippet). Third-party timing for Q1-5 differs (one says 8 minutes for all five); this is UNVERIFIED against ETS.
- Third-party sample pairs (not official): people/books, ferris wheel/carousel, kids/classroom, farmers/field, wall/stairs. — secondary, UNVERIFIED. Source: [Scribd Q1-5 sample](https://www.scribd.com/document/446277901/Toeic-Writing-Questions-1-5) (not read in full)
- Test-prep guides advise describing only the actions that match the keywords, not everyone in the picture, and checking that both keywords are used and spelled correctly. — secondary, unofficial (e.g. [Mosalingua](https://www.mosalingua.com/en/how-to-succeed-on-the-toeic-writing-section/))
- The ETS brand-book PDF returned from a search is not usable as an item source. — [ETS TOEIC brand/samples PDF](https://www.ets.org/content/dam/ets-org/pdfs/toeic/toeic-speaking-writing-sample-tests.pdf) (fetched; contained no readable items)

### Inferences: validity checks for Q1-5 items
- Keyword constraints: both keywords should be (a) nameable things or actions depicted in the picture, (b) inflectable (noun/verb), (c) not requiring a special tense that the picture does not support, (d) not synonyms of each other, (e) not both of the same part of speech unless the item intends it. These are inference from the scoring criteria.
- Picture constraints for programmatic rendering: a single focal scene; 2-4 people or objects maximum; each keyword maps to exactly one visible referent; no text in the image; neutral, non-stereotyped people; no ambiguity about who does the action. A VLM check can confirm that the rendered picture contains each keyword's referent (positive check) and that no other salient action dominates (negative check).
- Validity test for a generated item: ask a model to write a sample sentence using the keywords, then check (i) both keywords appear in one sentence, (ii) the sentence is grammatical, (iii) the sentence describes the picture rather than a scene outside it. Use a VLM judge on the rendered picture for (iii).
- A scene-description-first pipeline is more robust than prompting an image model directly: generate a structured scene (objects, people, actions, location), check the keywords map onto scene elements, then render. This is an inference, not from a source found in this session.

### Gaps
- Real TOEIC Q1-5 keyword pairs and picture styles were not verified against an official ETS sample.
- Whether ETS restricts keywords to specific parts of speech, or forbids particular word types, was not confirmed.
- No research was found on image-generation validity for TOEIC-style pictures.

---

## Q5. Measuring prompt diversity and keeping a rolling anti-repeat memory

### Takeaway
A workable approach is layered: embedding cosine similarity against an accepted-item memory (DCE uses 0.85 for ideas), a topic taxonomy tag for coverage, n-gram overlap for surface repetition, and periodic clustering (HDBSCAN) for collapse monitoring. Thresholds are domain-dependent and must be calibrated on human-written pairs.

### Cited Findings
- DCE measures: collapse rate (share of late-batch items with cosine >= 0.85 to early items); effective diversity volume (mean of (1 - probability) x (1 - nearest-neighbour similarity)); HDBSCAN (min cluster size 5) on all-MiniLM-L6-v2 embeddings as an independent check. — [arXiv 2604.07147](https://arxiv.org/html/2604.07147v1) (fetched)
- DCE memory design: persistent ChromaDB index, rejection at cosine >= 0.85 against stored items, prompt includes recent items and under-represented regions. — same source
- Surface vs semantic diversity: prompting often changes wording rather than content (ICML 2026 snippet). — [ICML 2026 68549](https://icml.cc/virtual/2026/68549) (snippet)
- Format matters: chat-template diversity can be much lower than plain-prompt diversity. — [arXiv 2505.18949](https://arxiv.org/pdf/2505.18949) (snippet)

### Inferences: suggested implementation
- Layer 1, exact/near-exact: normalised text hash plus 5-gram Jaccard against accepted items; reject above a set threshold (calibrate; no source for a specific value).
- Layer 2, semantic: embedding cosine against the memory; reject at roughly 0.85 as a starting point, then calibrate with pairs of human-written prompts from the same topic and different topics.
- Layer 3, coverage: fixed topic taxonomy per exam (e.g. for IELTS Task 2: education, technology, environment, health, work, government, culture, transport; for Task 1: economy, population, energy, education, tourism, employment). Tag each accepted item; enforce minimum coverage per tag. The taxonomy itself is an inference, not from a source.
- Layer 4, monitoring: run HDBSCAN or k-means on the memory monthly; report cluster count, collapse rate and largest-cluster share. DCE reports 17-18 clusters per seed for its method against 2-17 for naive prompting.
- Memory size: keep all accepted items; prune only by explicit retirement. Store embedding model name and version with every vector, since DCE shows results depend on model snapshots.
- Prompt injection of memory: include recent accepted items (last 10 in DCE) and the over-represented topics, plus a list of banned surface forms. Do not include the full memory in every prompt.

### Gaps
- No calibrated threshold for short writing prompts was found; 0.85 is from a study on ideas, not test items.
- No standard topic taxonomy for IELTS, PTE, TOEFL or TOEIC writing prompts was found in public sources.
- No study measured whether dedupe at generation time changes the fairness or difficulty profile of the accepted set.

---

## Exam-specific facts gathered (for the item spec)

| Exam / task | Verified or sourced facts | Source | Status |
|---|---|---|---|
| IELTS Academic Task 1 | Visual types: table, chart, diagram, process, graph, map; one or more visuals; overview without figures; introduce every visual | [IDP Task 1](https://ielts.idp.com/prepare/article-ielts-academic-writing-task-1-band-7-task-achievement) | IDP prep article, not official |
| IELTS Task 1 line graphs | 2-6 lines typical | [IELTS Australia](https://ielts.com.au/australia/prepare/article-ielts-writing-task-1-question-types) | snippet only |
| IELTS Task 2 | 60 min for both tasks; Task 2 is two-thirds of writing score; minimum 250 words; question types: opinion, discussion, advantages/disadvantages, problem/solution, two-part | [British Council writing](https://takeielts.britishcouncil.org/prepare/writing); [Magoosh](https://magoosh.com/ielts/ielts-writing-task-2-basics) | snippet; time split varies between sources |
| PTE Summarize Written Text | One sentence; 5-75 words; text up to 300 words; 10 min | [Pearson writing tips PDF](https://www.pearsonpte.com/content/dam/ELL/pte/pearsonpte/pdfs/pte-academic-pdfs/pte-academic-writing-test-tips.pdf) | Pearson tips, not formal spec |
| PTE Write Essay | Target 200-300 words, 20 min; a second Pearson article says under 200 or over 380 scores zero | same PDF; [Pearson part 1 introduction](https://www.pearsonpte.com/articles/part-1-english-speaking-and-writing-test-introduction/) | CONFLICT: 300 vs 380 cutoff, unresolved |
| TOEFL Build a Sentence | Current iBT writing has three tasks: Build a Sentence, Write an Email, Write for an Academic Discussion; measures sentence structure | [ETS TOEFL writing](https://www.ets.org/toefl/test-takers/ibt/about/content/writing/) (fetched) | Fetched; older materials describe an Integrated task instead |
| TOEFL Write an Email | Academic or social setting; request, information, or proposal; scored on clarity, staying on topic, conventions | same ETS page | Fetched |
| TOEFL Academic Discussion | Contribute to online classroom discussion; state and support opinion; 10 minutes | ETS page (fetched for content; 10 min from search snippet) | Partly fetched |
| TOEIC Writing Q1-5 | Two words/phrases per picture; one sentence; forms may change; any order; graded on grammar and relevance | [ETS TOEIC page](https://www.ets.org/toeic/about/speaking-writing.html) | Snippet only |
| TOEIC Writing overall | 8 questions; about 60 min; 0-200 | ETS snippet | Snippet only |

Note on TOEFL: the ETS page says the redesigned iBT launched in January 2026 per a third-party guide, which I did not verify against ETS. Check the current ETS test-taker pages before building the spec on the TOEFL structure.

---

## Recommended next steps for the code checks and LLM verifier rubric

These are inference-based. Calibrate with real items before relying on them.

Code checks (deterministic):
- Word count bounds per task (PTE SWT 5-75; Write Essay bound pending the 300/380 conflict; IELTS Task 2 minimum 250; TOEFL and TOEIC per official spec when confirmed).
- Keyword presence and count (TOEIC: both keywords in one sentence, one sentence only).
- Chart data validation (structure, plausibility, overview existence) per the Q3 list.
- Vocabulary-level check against CEFR-J or equivalent word lists, with the prompt designed to use simple, explicit constraints.
- Dedupe: hash plus 5-gram Jaccard, then embedding cosine against memory, then topic-tag coverage.
- Forbidden-term list (fairness: stereotype markers, culture-specific references).

LLM verifier rubric (one call per item, structured output, criteria scored pass/fail with a justification):
1. Single clear task, no giveaway wording, no answer leakage.
2. Construct: the prompt measures the intended writing skill for that exam task.
3. Fairness: no stereotype, no culture-specific barrier, no sensitive topic.
4. Difficulty: the task demands match the target band or level, judged against stated parameters, not the model's impression.
5. Chart items only: prompt matches the rendered or described data; no trend stated in the prompt.
6. Picture items only: keywords map onto visible referents; no ambiguous scene.
7. Originality against memory: a separate similarity check, not the LLM judge alone.

Human gate: expert review before release; pilot response data for difficulty and discrimination before any high-stakes use. Expert approval alone is not validity evidence (see Q2).

---

## Source list (all URLs used)

- ETS fairness guidelines: https://ets.org/about/fairness/guidelines
- ETS fair tests guidelines PDF: https://www.cn.ets.org/content/dam/ets-org/pdfs/about/fair-tests-and-communications.pdf
- ETS international fairness PDF: https://www.de.ets.org/content/dam/ets-org/pdfs/about/fairness-review-international.pdf
- ETS TOEIC speaking/writing: https://www.ets.org/toeic/about/speaking-writing.html
- ETS TOEFL writing: https://www.ets.org/toefl/test-takers/ibt/about/content/writing/
- Haladyna et al. 2002 (UMN record): https://experts.umn.edu/en/publications/a-review-of-multiple-choice-item-writing-guidelines-for-classroom/
- MSU catalog (quantitative review): https://catalog.lib.msu.edu/Record/folio.in00003963963/Description
- ALTE QA checklist 2017: https://alte.wildapricot.org/resources/Documents/ALTE%20Quality%20Assurance%20Checklist%20Unit%201%20-%20Test%20Construction%20-%202017.pdf
- Council of Europe manual: https://rm.coe.int/new-revised-manual-for-language-test-development-and-examining-joint-p/48802cc30d
- IDP IELTS Task 1: https://ielts.idp.com/prepare/article-ielts-academic-writing-task-1-band-7-task-achievement
- IELTS Australia Task 1 question types (403 on fetch): https://ielts.com.au/australia/prepare/article-ielts-writing-task-1-question-types
- British Council writing: https://takeielts.britishcouncil.org/prepare/writing
- Magoosh Task 2 basics: https://magoosh.com/ielts/ielts-writing-task-2-basics
- Pearson PTE writing tips PDF: https://www.pearsonpte.com/content/dam/ELL/pte/pearsonpte/pdfs/pte-academic-pdfs/pte-academic-writing-test-tips.pdf
- Pearson PTE part 1 introduction: https://www.pearsonpte.com/articles/part-1-english-speaking-and-writing-test-introduction/
- Säuberli & Clematide 2024: https://arxiv.org/abs/2404.07720
- DCE (Lingo & Chhajer 2026): https://arxiv.org/html/2604.07147v1
- ICML 2026 paper 68549: https://icml.cc/virtual/2026/68549
- K-12 simulated tests 2023: https://arxiv.org/pdf/2310.06837
- Price of Format: https://arxiv.org/pdf/2505.18949
- Validity framework AIG 2026: https://aclanthology.org/2026.aimecon-main.57.pdf
- What Reaches Expert Review: https://arxiv.org/pdf/2608.23766
- Sommer & Arendasy review (PMC): https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12387605/
- Text2Chart31: https://arxiv.org/pdf/2410.04064
- DEEPCHART: https://arxiv.org/pdf/2608.26757
- ChartAnchor: https://arxiv.org/html/2512.01017v3
- CEFR prompting vs fine-tuning (Comelles Pujadas 2026): https://diposit.ub.edu/items/3f4ce6f8-07a1-4b94-9742-59884dcab227/full
- ANLP 2026 word-level CEFR: https://www.anlp.jp/proceedings/annual_meeting/2026/pdf_dir/Q4-9.pdf
- Ace-CEFR: https://arxiv.org/html/2506.14046v1
- Zero-shot readability 2026: https://arxiv.org/pdf/2604.24470
- RANLP 2025 CEFR-J use: https://aclanthology.org/anthology-files/pdf/ranlp/2025.ranlp-1.18.pdf
- IELTS Advantage sample set (SlideShare): https://www.slideshare.net/slideshow/task1samplespdf/252128776
- Mosalingua TOEIC tips (secondary): https://www.mosalingua.com/en/how-to-succeed-on-the-toeic-writing-section/
- Scribd TOEIC Q1-5 sample (secondary, not read): https://www.scribd.com/document/446277901/Toeic-Writing-Questions-1-5

## Overall gaps for the whole note

- No official item-writing manual for IELTS, PTE, TOEFL or TOEIC writing prompts was read in full. Priority next step: request ETS, Pearson, IELTS and Cambridge documentation, or confirm which are approved for AXION to use.
- Real TOEIC Q1-5 keyword pairs and real IELTS Task 1 and Task 2 prompts need an authorised source before they are used as calibration data.
- The PTE Write Essay word-count conflict (300 vs 380) is unresolved.
- The health-professions systematic review figures are unverified.
- All numeric thresholds in the inference sections are starting points, not sourced values.
