# Scored English-Learner Essay Datasets (Metadata Survey)

Scope: publicly listed datasets of English-learner essays with scores, for use as a local calibration benchmark for an LLM essay grader. Metadata only. No dataset files were downloaded or executed. Fields marked "not stated" were not shown on the cited page. Fields marked "unverified" could not be read because the page timed out or returned an error.

Headline finding: no candidate combines (a) IELTS examiner-scored essays, (b) a licence that clearly permits commercial evaluation, and (c) a verifiable human-scoring method. The most usable research-grade option with human scores is ELLIPSE (non-commercial research licence, not yet confirmed directly). Several IELTS datasets on Hugging Face have unstated licences and unstated score origins.

## Key Question 1: IELTS Writing Task 2 / Task 1 essays with examiner band scores

### Takeaway
Hugging Face holds several IELTS Task 2 datasets. None of them states that the band scores come from human examiners. Their licences are either unstated or CC-BY-4.0 with unclear provenance. Treat them as unverified until the score origin is confirmed. The only candidate that explicitly describes human scoring (EWCCE-DATA) is small, handwritten, and carries a rights reservation that conflicts with its CC BY label.

### Candidate 1.1: chillies/IELTS-writing-task-2-evaluation (Hugging Face)
- **Hosting page:** https://huggingface.co/datasets/chillies/IELTS-writing-task-2-evaluation
- **Direct download URL:** not stated. Viewer and Parquet conversion are listed; no direct file link was shown in the captured page.
- **Format and size:** CSV (auto-converted to Parquet); 46.7 MB total as shown on the page (source: same URL).
- **Number of essays:** 10,324 in total (train 9.83k, test 491) (same URL).
- **Columns shown:** `prompt`, `essay`, `evaluation`, `band` (string, 252 distinct values) (same URL).
- **Score scale:** not explicitly stated. Values look like IELTS half-bands (e.g. 4, 5.5, 7.5) but include inconsistent strings such as "<4" and "5.0". The evaluation text mentions Task Achievement; other criteria not shown in the preview.
- **Who scored:** not stated. The `evaluation` text reads like automated feedback. The page does not say whether examiners or an LLM produced it.
- **Data source:** not stated on this page. A related card (nlpatunt, below) says the set was derived from this one, but does not describe the original collection either.
- **Licence:** not stated (no licence field; page reads "No dataset card yet").
- **Login or terms:** not stated. No gating shown.
- **Caveats:** Overall preview shows near-duplicate prompts and essays and some heavily misspelled essays. Community discussions are open (9). Downloads are listed at about 517 last month (page figure, may change).
- **Copyright flag:** unclear. Essay provenance is not described, so redistribution status is unknown.
- **Synthetic-score flag:** likely possible. The evaluation text structure and the absence of a stated scoring method mean the band labels may be LLM-generated. Unverified.

Sources: https://huggingface.co/datasets/chillies/IELTS-writing-task-2-evaluation

### Candidate 1.2: chillies/ielts-writing-task2-essays (Hugging Face)
- **Hosting page:** https://huggingface.co/datasets/chillies/ielts-writing-task2-essays
- **Format and size:** Parquet (auto-converted); JSONL file also referenced; 8.29 MB total (source: same URL).
- **Number of essays:** 8,049 rows in one train split. The card text says "8,000+" essays (same URL).
- **Scope:** 128 IELTS Task 2 prompts across 25 topics (same URL).
- **Columns:** `essay_id`, `topic`, `question`, `essay_text`, `gpt_advices` (list, 0–10), `gpt_positive_highlights` (list, 0–6), `overall_band` (float), `task_achievement_band` (float), `coherence_cohesion_band` (float), `lexical_resource_band` (int), `grammatical_range_band` (int) (same URL).
- **Score scale:** IELTS bands. Overall shown as 0–9. Sub-scores shown as 1–9 (TA, CC) and 4–9 (LR, GR) in the preview (same URL).
- **Who scored:** not stated. The `gpt_` field names suggest LLM-generated feedback, but the card does not say so.
- **Licence:** CC-BY-4.0, with a request to credit the source site, Writing9 (same URL).
- **Data source:** public essays "crawled from" Writing9 (writing9.com). Writing9's own terms: not stated. Redistribution of crawled third-party content is a copyright and terms-of-service question.
- **Login or terms:** not stated.
- **Preprocessing:** exact-match dedup, line-ending normalisation, removal of essays under 15 words (same URL).
- **Caveats:** Some `overall_band` values do not match the mean of their sub-scores (example in preview: overall 0.5 with sub-scores 4, 4, 8, 6). The card does not explain how overall scores were derived. Two fine-tuned models by the same user are listed.
- **Synthetic-score flag:** not ruled out. The card does not state the scorer.

Sources: https://huggingface.co/datasets/chillies/ielts-writing-task2-essays

### Candidate 1.3: nlpatunt/D_Ielts_Writing_Task_2_Dataset (Hugging Face)
- **Hosting page:** https://huggingface.co/datasets/nlpatunt/D_Ielts_Writing_Task_2_Dataset
- **Format and size:** CSV with Parquet conversion; 46.7 MB total; individual file sizes not stated (same URL).
- **Number of essays:** 10,324 (train 8.85k, validation 984, test 491; split counts sum to about 10,325 per the page) (same URL).
- **Columns:** `ID`, `prompt`, `essay`, `evaluation`, `band_score` (string, 250 distinct values) (same URL).
- **Score scale:** not stated. Observed values include "<4", half-bands, and whole bands up to 9.
- **Who scored:** not stated.
- **Licence:** not stated. Page shows "YAML Metadata Warning: empty or missing yaml metadata in repo card" (same URL).
- **Data source:** derived from chillies/IELTS-writing-task-2-evaluation; "prepared for use with the S-GRADES benchmark" (same URL). The test-split labels are described as removed "to prevent leakage during evaluation", so the test split is not usable for calibration as published.
- **Login or terms:** not stated. No gating shown.
- **Inference:** this is a derivative of candidate 1.1, so it inherits the same score-origin uncertainty. It is not an independent corpus.

Sources: https://huggingface.co/datasets/nlpatunt/D_Ielts_Writing_Task_2_Dataset

### Candidate 1.4: chillies/IELTS_evaluations (Hugging Face)
- **Hosting page:** https://huggingface.co/datasets/chillies/IELTS_evaluations
- **Status:** unverified. The fetch returned HTTP 401 Unauthorized, which suggests the dataset is gated or private. Access terms and content are not known. Listed in search results only.
- Sources: https://huggingface.co/datasets/chillies/IELTS_evaluations (401 on fetch)

### Candidate 1.5: EWCCE-DATA: English Writing Corpus Collection and Evaluation (Mendeley Data)
- **Hosting page:** https://data.mendeley.com/datasets/cd874w6g5k (DOI 10.17632/cd874w6g5k.1)
- **Format and size:** scanned PDFs of handwritten essays. Size not stated. Format of the score data not stated.
- **Number of scripts:** 200 handwritten English writing examination scripts.
- **Who scored:** two certified English language instructors, scoring independently (two raters).
- **Criteria:** Task Achievement (Task Response), Coherence and Cohesion, Lexical Resource, Grammatical Range and Accuracy.
- **Scale:** standard IELTS band scale (numeric range not stated). Criteria aggregated to an overall band, then mapped to CEFR A1–C2.
- **Data collection:** undergraduate non-native English-speaking students completing a writing proficiency test; digitised as PDF scans. Collection dates, procedures and consent: not stated.
- **Institution:** Tishk International University, Erbil (per page).
- **Licence:** CC BY 4.0 (per page; "Learn more" link without detailed terms).
- **Conflicting rights statement:** the page footer says "All rights are reserved, including those for text and data mining, AI training and similar technologies. For all open access content, the Creative Commons licensing terms apply." The page does not reconcile these. Treat AI-training and commercial use as **not cleared**.
- **Login or terms:** not stated; open download on the page.
- **Caveats:** the page reports publication on 10 August 2026, version 1. Small sample (200). Handwritten exam scripts, not typed Task 2 essays. Human scoring is described, but the rater-agreement statistics are not shown in the captured page.
- **Copyright flag:** the essays are student work. Redistribution rights and consent are not stated. Flag for review before any use.

Sources: https://data.mendeley.com/datasets/cd874w6g5k

### Inferences
- The HF IELTS datasets are not independent of each other: candidates 1.1, 1.3 and possibly 1.2 share an apparent origin (Writing9 crawl and/or the chillies release). Do not count them as separate calibration sources.
- The "evaluation" and "gpt_" fields suggest these datasets may carry LLM-generated feedback and possibly LLM-generated bands. Until the score origin is confirmed, they should not be used as human ground truth.
- No IELTS dataset found so far has a licence that clearly permits commercial internal evaluation.

### Gaps
- No Kaggle IELTS dataset was found in the search. Kaggle was not searched directly (Kaggle pages were not reachable through this fetch path; one Kaggle fetch returned only the page title).
- No official IELTS examiner-scored research corpus was found on a public download page. IELTS (IDP/British Council) does not appear to release one. Not verified.
- Task 1 (graph/chart) scored datasets: not searched in depth. Not found in results.
- The chillies card and the nlpatunt card describe the same 10,324-row set with different column names in different fetches (`band` vs `band_score`, `evaluation` present in both). Confirm the schema by reading the card directly.

## Key Question 2: TOEFL-style or ELL essays with holistic or trait scores

### Takeaway
ELLIPSE is the strongest candidate: about 6,500 essays from US state-testing (ELL students, grades 8–12), with human ratings on six analytic traits plus overall proficiency. Its licence and Kaggle terms are not yet read directly. TOEFL11 has human-assigned proficiency bands but only three coarse levels, and LDC licensing applies. ICNALE has human rated scores but its licence terms were not found. Write & Improve (BEA-2019) is non-commercial only, and its 2024 successor forbids commercial use and redistribution.

### Candidate 2.1: ELLIPSE Corpus (International Journal of Learner Corpus Research, 2023; Zenodo preprint)
- **Primary paper:** Crossley et al., International Journal of Learner Corpus Research, DOI 10.1075/ijlcr.22026.cro. https://benjamins.com/catalog/ijlcr.22026.cro
- **Preprint:** https://zenodo.org/records/11217937 (published 19 May 2024, v1), file https://zenodo.org/records/11217937/files/ellipse_pre_print.pdf
- **Repository:** GitHub scrosseye/ELLIPSE-Corpus (cited by a secondary paper; not opened directly).
- **Number of essays:** about 6,500 (per paper summary). The Kaggle release was partial, with about 4,000 essays described in one report, which may reflect the training portion. Not confirmed.
- **Prompts:** 29 independent prompts (per search summary of the paper).
- **Source population:** English language learners in US state-wide standardised annual testing (grades 8–12 per Kaggle description).
- **Scoring:** each essay rated by two trained human raters (per search summaries of the paper and secondary sources).
- **Criteria:** overall proficiency plus six analytic scores: cohesion, syntax, vocabulary, phraseology, grammar, conventions.
- **Scale:** holistic 1.0–5.0 in 0.5 steps (per secondary papers). Analytic scale not confirmed.
- **Format and size:** not stated (not read directly).
- **Licence:** not stated (Zenodo licence field could not be read; the fetch timed out twice). The search summary says the corpus is "open-source" but did not give the licence. Unverified.
- **Login or terms:** Kaggle competition data requires a Kaggle account and acceptance of competition rules. Not verified.
- **Caveats:** the paper's main focus is reliability of human proficiency judgements. Its reliability figures are not summarised here.
- **Synthetic-score flag:** not indicated. Scores are described as human-rated.

Sources: https://benjamins.com/catalog/ijlcr.22026.cro ; https://zenodo.org/records/11217937 ; https://zenodo.org/records/11217937/files/ellipse_pre_print.pdf (search summary only; fetch timed out)

### Candidate 2.2: Feedback Prize - English Language Learning (Kaggle)
- **Hosting page:** https://www.kaggle.com/competitions/feedback-prize-english-language-learning/data (fetch returned only the page title; no content read)
- **Organisers:** The Learning Agency Lab and Vanderbilt University, per search summary (https://list.lrec-conf.org/mailman3/hyperkitty/list/corpora@list.elra.info/message/T3UCECFJ6JPBVRY6JKJ2OLLYLCZNXH3S is a corpora-list post; not fully read).
- **Derived from:** the ELLIPSE corpus (above).
- **Number of essays:** unverified. Search summaries give "just under 4000" for the Kaggle release.
- **Criteria:** six analytic measures (cohesion, syntax, vocabulary, phraseology, grammar, conventions per ELLIPSE summary). Kaggle page not read.
- **Licence and rules:** not stated (Kaggle page not read). Kaggle competition data is typically under competition rules that require account login. Unverified.
- **Caveat:** competition winners reported about 75% accuracy, matching human teacher agreement per search summary. Unverified in primary source.

Sources: https://www.kaggle.com/competitions/feedback-prize-english-language-learning/data ; https://list.lrec-conf.org/mailman3/hyperkitty/list/corpora@list.elra.info/message/T3UCECFJ6JPBVRY6JKJ2OLLYLCZNXH3S

### Candidate 2.3: ETS Corpus of Non-Native Written English (TOEFL11), LDC2014T06
- **Hosting page:** https://catalog.ldc.upenn.edu/LDC2014T06 ; README: https://catalog.ldc.upenn.edu/docs/LDC2014T06/README.txt
- **Format and size:** not stated in captured results.
- **Number of essays:** conflicting. Search summary of the LDC release says 12,100 essays from 11 languages. A separate paper summary says 6,085 essays by university students (possibly the training subset). Check the README before citing a number.
- **Scoring:** three proficiency bands (low, medium, high) derived from earlier scores; only band labels are public. Raw averaged scores not public. Score bands are described as collapsed from 1.0–5.0 scale (per search summary).
- **Who scored:** human raters per ETS methodology (documented in ETS Research Report RR-13-24, https://www.ets.org/research/policy_research_reports/publications/report/2013/jrkv.html). Rater details not read.
- **Licence:** LDC catalogue lists Subscription & Standard Members and Non-Members pricing. Full licence text not read. Commercial use: not stated; treat as LDC-licensed (membership or fee likely required).
- **Login or terms:** LDC account and licence agreement required (inference from LDC catalogue model; not read directly).
- **Caveat:** the corpus was built from TOEFL iBT essays, not PTE or IELTS. Scores are coarse and the "band" is not an official TOEFL score.

Sources: https://catalog.ldc.upenn.edu/LDC2014T06 ; https://catalog.ldc.upenn.edu/docs/LDC2014T06/README.txt ; https://www.ets.org/research/policy_research_reports/publications/report/2013/jrkv.html

### Candidate 2.4: ICNALE Global Rating Archives (GRA) (ICNALE, Ishikawa)
- **Hosting pages (per mailing-list post):** https://language.sakura.ne.jp/icnale/download.html ; https://language.sakura.ne.jp/icnale/modules.html . Not fetched.
- **Scope:** 140 speeches and 140 essays rated; essays are 200–300 words on "It is important for college students to have a part-time job" (per search summary).
- **Population:** college students in Asia and L1 English speakers.
- **Scoring:** analytic 0–10 and holistic 0–100; midpoints allowed; ten analytic aspects grouped under three macro-aspects, including Language (Intelligibility, Complexity, Accuracy, Fluency) (per search summary).
- **Who scored:** human raters. Rater count conflicts across sources (80 vs 160). Not resolved.
- **Licence and terms:** not found in any result. Unverified.
- **Caveat:** the base ICNALE Written Essays set is not rated; only the GRA and Edited Essays modules carry ratings.

Sources: https://language.sakura.ne.jp/icnale/download.html (not fetched) ; mailing-list post cited in search summary: https://list.lrec-conf.org/mailman3/hyperkitty/list/corpora@list.elra.info/thread/YHQ3SQHARDBUUZYCVI2NV7DSMJDNWNS4

### Candidate 2.5: BEA-2019 Shared Task W&I + LOCNESS (Hugging Face mirror: bea2019st/wi_locness)
- **Hosting page:** https://huggingface.co/datasets/bea2019st/wi_locness ; README: https://huggingface.co/datasets/bea2019st/wi_locness/blob/main/README.md?code=true
- **Original shared task paper:** https://www.cl.cam.ac.uk/~cjb255/papers/2019-bea19st/bea2019st.pdf ; https://aclanthology.org/W19-4406/
- **Format and size:** download 6,120,469 bytes; dataset 4,822,850 bytes; wi train 4,375,795 bytes; wi validation 447,055 bytes; locness validation 138,176 bytes; README 15 kB (per page). File formats: not stated.
- **Number of essays (called "examples" on card):** wi train 3,000; wi validation 300; locness validation 50 (locness has no train split).
- **Scoring:** CEFR level per text (field `cefr`; example values "A2.i" for wi, "N" for locness). Levels assigned by human annotators ("W&I annotators have manually annotated some of these submissions and assigned them a CEFR level"). Annotation method details marked "[More Information Needed]" on the card. Full CEFR scale not listed on the card.
- **Criteria:** the card gives one CEFR label per text. Error annotation is the primary label for the shared task, not an essay score.
- **Licence:** card licence field "other". Two licence texts reproduced on the card:
  - Write & Improve (CEWI) Dataset Licence (University of Cambridge): non-commercial research and educational use only (cl. 3); commercial use excluded, including use "for or as part of a product or service which is sold, offered for sale, licensed, leased or rented" (cl. 4); citation required; excerpts under 100 words may be published (cl. 6).
  - LOCNESS Dataset Licence (CECL, UCLouvain): "non-commercial purposes only" (cl. 1); no third-party distribution without CECL authorisation (cl. 3).
- **Gating:** not stated; no access request shown.
- **Personal data:** not stated.
- **Caveat:** the card's licence bars use in a sold or licensed product. For AXION, this means research-only use. Confirm with governance owners before any use.

Sources: https://huggingface.co/datasets/bea2019st/wi_locness/blob/main/README.md?code=true ; https://aclanthology.org/W19-4406/

### Candidate 2.6: Write & Improve Corpus 2024 (Cambridge University Press & Assessment)
- **Hosting page:** https://researchdatasets.cambridge.org/datasets/write-and-improve-corpus-2024
- **Size:** 5,050 user-prompt sets; 766 learners; about 23K essays including earlier versions; 762K word tokens in final versions (per page).
- **CEFR labels:** "indicative CEFR label" per final essay version assigned by "certified though non-operational examiners" (per page). Human labelling is implied but not stated outright.
- **Scoring details:** not stated beyond the platform's automated error feedback.
- **Licence:** non-commercial research and educational purposes only (cl. 3). Clause 5 bars using the dataset or derived outputs to develop, train, fine-tune, evaluate, market or provide a commercial product or service. Clause 9 bars English-language-teaching materials. Clause 4 requires the licensor's prior written consent to publish models, synthetic data, aggregated statistics or benchmarks. Clauses 3 and 8 bar redistribution, including via Hugging Face or GitHub.
- **Data security:** only locally hosted LLMs, or commercial APIs with no data retention for training (per page).
- **Access:** registration form (name, title, email, affiliation, proposed use) plus licence acceptance on download (per page).
- **Format and size:** not stated.
- **Inference for AXION:** clause 5 blocks evaluating a commercial grader with this data, and clause 4 blocks publishing a benchmark built from it. Not usable for the calibration benchmark as described unless the licensor consents.

Sources: https://researchdatasets.cambridge.org/datasets/write-and-improve-corpus-2024

### Candidate 2.7: DREsS (Dataset for Rubric-based Essay Scoring on EFL Writing), arXiv 2402.16733 (ACL 2025)
- **Paper:** https://arxiv.org/abs/2402.16733
- **Size:** 48.9K samples total. DREsS_New: 2.3K real classroom essays from EFL undergraduates. DREsS_Std: count not stated, standardised from existing rubric datasets. DREsS_CASE: 40.1K synthetic essays from a corruption-based augmentation (CASE).
- **Who scored:** DREsS_New scored by "English education experts" (number not stated). DREsS_CASE labels: synthetic, method not stated.
- **Scale and criteria:** not stated in the abstract page.
- **Licence:** paper is CC BY 4.0. Dataset licence: not stated.
- **Download URL:** not stated; the arXiv page links only to the paper.
- **Caveat:** about 40K of 48.9K samples are synthetic. Use only the human-scored DREsS_New part for calibration, and only if it is available. Availability not verified; the arXiv abstract page is the only source read.

Sources: https://arxiv.org/abs/2402.16733

### Candidate 2.8: ASAP++ (Mathias and Bhattacharyya, LREC 2018)
- **Paper:** https://aclanthology.org/L18-1187 (ASAP++ paper; not fetched)
- **Population:** students in grades 7–10 (native-language writers, not ELL). Not an English-learner dataset.
- **Scale:** 12,978 essays across eight prompts (per search summary).
- **Licence:** Hewlett Foundation ASAP licence terms not found. Unverified.
- **Inference:** not relevant to ELL calibration. Listed for completeness only.

Sources: https://preview.aclanthology.org/setup/L18-1187 (search summary only)

### Inferences
- ELLIPSE is the best match for an ELL holistic and trait-based calibration set, but its licence is not yet confirmed from a primary page. Read the Zenodo record and the GitHub README before relying on it.
- Any dataset with a non-commercial licence (W&I, LOCNESS, TOEFL11 via LDC, Write & Improve 2024) is incompatible with commercial product evaluation. Internal non-commercial research may still be allowed, but this needs confirmation from AXION governance owners.
- ICNALE is a candidate for trait scores on a non-IELTS population, but its licence needs checking before use.

### Gaps
- ELLIPSE licence text and exact file formats: unverified (Zenodo fetch timed out twice).
- Kaggle competition terms and data file contents: unverified (Kaggle page returned only its title).
- ICNALE download licence: unverified.
- TOEFL11 licence cost and exact essay count: unresolved conflict (12,100 vs 6,085).
- ASAP++ licence: unverified and of limited relevance.

## Key Question 3: PTE or TOEIC writing datasets with scores

### Takeaway
No public PTE Academic essay dataset with official scores was found. Pearson publishes only summary validity statistics, such as a reported 0.88 human-machine correlation for writing. No public TOEIC Writing dataset was found in the results. The closest alternatives are TOEFL11 and Write & Improve (both covered above), and EWCCE-DATA for IELTS-style criteria.

### Findings
- PTE: Pearson's efficacy page reports a 0.88 human-to-machine correlation for writing, but this is a summary statistic and not downloadable data. Source: https://pearson.com/efficacy/product-evidence/pte-academic.html (search summary only; page not fetched). Pearson's 2018 automated scoring white paper is also referenced: https://www.pearsonpte.com/ctf-assets/yqwtwibiobs4/018RxttvPWsMkkGIQJ5Gg3/6f410437ceb2c6f2762fbcdfa8a28e8c/2021_PTEA_White_Paper_Institutions_Automated_Scoring_White_Paper-May-2018.pdf (not read).
- PTE: the practical route to PTE-specific data is a direct request to Pearson for research access. Not verified as available.
- TOEIC: no public TOEIC Writing scored essay dataset found. Not searched in depth.

### Inferences
- A PTE or TOEIC calibration set is unlikely to be public. The IELTS and ELL options above are the realistic substitutes, with the caveats noted.

### Gaps
- TOEIC Writing: not searched in depth. No result returned.
- PTE: only one vendor summary found, with no data.

## Cross-cutting caveats (for the report writer)

- Synthetic and LLM-generated labels: the strongest concern is in the HF IELTS datasets (1.1, 1.2, 1.3). Their `evaluation` and `gpt_` fields suggest LLM-generated feedback, and the band-score origin is not stated. Do not treat these as human ground truth.
- Copyright of essay text: Writing9-crawled essays (1.2) and student handwritten scripts (1.5) have unclear redistribution rights. Do not redistribute them.
- Rights reservation on EWCCE-DATA (1.5) conflicts with its CC BY 4.0 label, and it explicitly reserves AI-training rights. Treat as not cleared for AI use.
- Source independence: candidates 1.1, 1.3 and possibly 1.2 are not independent sources.
- Verification gap: several primary pages (Zenodo ELLIPSE, Kaggle competition, ICNALE download, chillies/IELTS_evaluations) could not be read in full. Their licence and content claims are marked unverified above.
- This is metadata only. No data was downloaded.

## Source list (URLs read or cited)
- https://huggingface.co/datasets/chillies/IELTS-writing-task-2-evaluation
- https://huggingface.co/datasets/chillies/ielts-writing-task2-essays
- https://huggingface.co/datasets/chillies/IELTS_evaluations (401 on fetch)
- https://huggingface.co/datasets/nlpatunt/D_Ielts_Writing_Task_2_Dataset
- https://data.mendeley.com/datasets/cd874w6g5k
- https://benjamins.com/catalog/ijlcr.22026.cro
- https://zenodo.org/records/11217937 (fetch timed out; search summary used)
- https://zenodo.org/records/11217937/files/ellipse_pre_print.pdf
- https://www.kaggle.com/competitions/feedback-prize-english-language-learning/data (title only)
- https://catalog.ldc.upenn.edu/LDC2014T06
- https://catalog.ldc.upenn.edu/docs/LDC2014T06/README.txt
- https://www.ets.org/research/policy_research_reports/publications/report/2013/jrkv.html
- https://language.sakura.ne.jp/icnale/download.html (not fetched)
- https://huggingface.co/datasets/bea2019st/wi_locness/blob/main/README.md?code=true
- https://aclanthology.org/W19-4406/
- https://researchdatasets.cambridge.org/datasets/write-and-improve-corpus-2024
- https://arxiv.org/abs/2402.16733
- https://aclanthology.org/L18-1187 (not fetched)
- https://pearson.com/efficacy/product-evidence/pte-academic.html (not fetched)
