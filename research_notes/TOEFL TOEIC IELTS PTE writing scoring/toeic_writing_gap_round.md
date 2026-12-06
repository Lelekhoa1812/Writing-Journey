# TOEIC Writing: Gap-Closing Round (Verbatim Official Text)

Scope: close the gaps listed in `toeic_writing.md` (directions, sample prompts, per-question rubrics, timings, raw-to-scaled conversion, AI/automated scoring statement).

Research date basis: ETS PDFs retrieved December 2026. Edition dates are noted per source below. ETS's live web pages were not checked directly.

Tags used:
- **[Official]**: ETS-published document, read directly from its extracted text.
- **[Official, older edition]**: ETS-published, but dated or internally inconsistent with newer ETS text.
- **[Inferred]**: my arithmetic or reasoning, not stated by a source.

---

## Sources Read (all decoded this round)

| Short name | URL | Edition marker | Tag |
|---|---|---|---|
| Examinee Handbook (Speaking & Writing, computer delivered) | https://www.es.ets.org/pdfs/toeic/toeic-speaking-writing-examinee-handbook.pdf | Body copyright 2022; back-matter copyright 2025 | Official |
| Score User Guide (Speaking & Writing, EU) | https://www.eu.ets.org/content/dam/ets-org/eu/pdfs/toeic/score-user-guide-speaking-writing.pdf | Cover "Latest update: 09/05/2024"; copyright 2024 | Official |
| Score User Guide (undated ETS-hosted copy) | https://etswebsiteprod.cdn.prismic.io/etswebsiteprod/7ca0d06a-c38c-41fc-91ea-930ebdd61799_toeic+speaking+and+writing+tests+user+guide.pdf | Undated; copyright 2024 | Official (used only to cross-check the score bands) |
| Sample Tests (Speaking & Writing) | https://etswebsiteprod.cdn.prismic.io/etswebsiteprod/8d7a5c82-dab2-4fc4-bd0b-463498e78da6_toeic+speaking+and+writing+tests+sample+test.pdf | Copyright 2008 | Official, older edition (see Section 6 for a conflict) |
| Score Descriptors (already read in round 1) | https://www.pt.ets.org/content/dam/ets-org/pdfs/toeic/toeic-speaking-writing-score-descriptors.pdf | Copyright 2024 | Official (not re-read this round) |

Not decoded: the India-hosted sample tests PDF (https://www.in.ets.org/content/dam/ets-india/pdfs/toeic/toeic-speaking-writing-sample-tests.pdf). pypdf returned no text. Not used.

Note on the two handbook copies: the Spanish-region (es.ets.org) and Japan-region (jp.ets.org) handbook PDFs are the same byte size (877.8K). I read the es.ets.org copy. I did not confirm they are identical.

---

## 1. Test Structure and Official Timings

### Takeaway
ETS states the Writing test has eight questions and lasts about one hour. The official timings are 8 minutes for all of Q1–5 together, 10 minutes for each of Q6 and Q7, and 30 minutes for Q8. The 8/10/10/30 figures are now confirmed, which resolves the earlier gap. Q1–5 is a single timed block, not 8 minutes per item.

### Cited Findings

Examinee Handbook, Writing test introduction **[Official]** (https://www.es.ets.org/pdfs/toeic/toeic-speaking-writing-examinee-handbook.pdf):
> "This is the TOEIC® Writing test. This test includes eight questions that measure different aspects of your writing ability. The test lasts approximately one hour."

Examinee Handbook, Q1–5 **[Official]**:
> "You will have 8 minutes to complete all 5 questions."

> "In this part, you can move to the next question by clicking on Next. If you want to return to a previous question, click on Back. You will have 8 minutes to complete this part of the test."

Examinee Handbook, Q6–7 **[Official]**:
> "You will have 10 minutes to read the email and respond. Once you begin question 7, you cannot return to question 6."

Examinee Handbook, Q8 **[Official]**:
> "You will have 30 minutes to plan, write, and revise your essay."

Score User Guide, Timing of the Test **[Official]** (https://www.eu.ets.org/content/dam/ets-org/eu/pdfs/toeic/score-user-guide-speaking-writing.pdf):
> "On the TOEIC Writing test, test takers have a given amount of time for all of the first five questions on the test. Among those five questions, test takers are able to skip questions, return to previously viewed questions, or spend more time on one question than on another. For the last three questions on the test, test takers have a given amount of time for each test question. On those three questions, test takers cannot move to the next test question if they finish a question early, skip a question, or return to a previously viewed question."

### Inferences
- Total of the stated blocks: 8 + 10 + 10 + 30 = 58 minutes. This fits "approximately one hour" [Inferred].
- Q1–5 "8 minutes per sentence" is wrong. The block is 8 minutes for five sentences, and test takers may navigate within it [Inferred from the Official text above].

### Gaps
- None for the timings above.

---

## 2. Q1–5: Write a Sentence Based on a Picture

### Takeaway
Each item shows a picture with two words or phrases. The test taker writes ONE sentence that uses both (word forms may change, and order is free). Official scoring is 0–3 per item, on grammar and relevance to the picture. The full 0–3 scoring guide is now verified.

### Cited Findings

Examinee Handbook, Q1–5 introduction **[Official]**:
> "Questions 1–5 of the TOEIC Writing test are all the same question type. Each question presents a picture on your screen. Below the picture are two words. You will use the two words in one sentence to describe the picture. You may change the form of the words to fit the grammar of your sentence, but you must use some form of both words in one sentence."

Examinee Handbook, directions **[Official]**:
> "Directions: In this part of the test, you will write ONE sentence that is based on a picture. With each picture you will be given TWO words or phrases that you must use in your sentence. You can change the forms of the words and you can use the words in any order."

> "Your sentences will be scored on • the appropriate use of grammar, and • the relevance of the sentence to the picture."

Examinee Handbook, example pair **[Official]**: the example item shows the words "airport terminal / so". The picture itself is an image and was not extracted.

Examinee Handbook, Q1–5 scoring guide **[Official]** (https://www.es.ets.org/pdfs/toeic/toeic-speaking-writing-examinee-handbook.pdf):

Score 3:
> "The response consists of ONE sentence that: • has no grammatical errors, • contains forms of both key words used appropriately, AND • is consistent with the picture."

Score 2:
> "The response consists of one or more sentences that: • have one or more grammatical errors that do not obscure the meaning, • contain BOTH key words, (but they may not be in the same sentence and the form of the word(s) may not be accurate), AND • are consistent with the picture."

Score 1:
> "The response: • has errors that interfere with meaning, • omits one or both key words, OR • is not consistent with the picture."

Score 0:
> "The response is blank, written in a foreign language, or consists of keystroke characters."

Sample Tests, Q1–5 **[Official, older edition]** (https://etswebsiteprod.cdn.prismic.io/etswebsiteprod/8d7a5c82-dab2-4fc4-bd0b-463498e78da6_toeic+speaking+and+writing+tests+sample+test.pdf):
> "Your sentence will be scored on • the appropriate use of grammar, and • the relevance of the sentence to the picture."

The sample test's example pair is "airport terminal, so". The handbook's is "airport terminal / so". Same items.

### Inferences
- The 0–3 scale has a "consistent with the picture" condition in scores 3, 2 and 1. A relevant sentence with no picture link cannot score 3 [Inferred from the guide].
- Score 2 allows the two key words to be split across sentences. Score 3 does not. A single sentence is required for full marks [Inferred from the guide].

### Gaps
- Sample picture images (Q1–5) are not text. I did not see their content. Only the example word pair is verified text.
- Official scores for blank or foreign-language items are stated (0). Partial sentences are not specifically addressed beyond the guide.

---

## 3. Q6–7: Respond to a Written Request (Email)

### Takeaway
Two email prompts, 10 minutes each, scored 0–4 on the basis of task completion, sentence quality and variety, vocabulary and organisation. The official scoring guide, including "addresses all the tasks in the prompt", is now verified. The required number of asks is set in each prompt's own directions. The sample prompt says "at least TWO requests for information".

### Cited Findings

Examinee Handbook, Q6–7 introduction **[Official]**:
> "There are two Respond-to-a-Written-Request questions on the TOEIC Writing test. In each question, an email message will appear on your screen. The directions will say 'Read the email.' Below the email will be further directions that will tell you what must be included in your response."

> "Your response will be scored on • the quality and variety of your sentences, • vocabulary, and • organization."

Examinee Handbook, sample prompt **[Official]**:
> "From: Dale City Welcome Committee. To: New Dale City Residents. Subject: Welcome to your new home! Sent: July 23, 4:32 P.M. Welcome! We would like to be the first to welcome you to Dale City. We know that there are many things to do when you move, from finding your way around town to setting up your utilities. Please contact us if you need any help at all."

> "Directions: Respond to the email. Respond as if you have recently moved to a new city. In your email to the committee, make at least TWO requests for information."

Examinee Handbook, Q6–7 scoring guide **[Official]**:

Score 4:
> "The response effectively addresses all the tasks in the prompt using multiple sentences that clearly convey the information, instructions, questions, etc., required by the prompt. • The writer uses organizational logic or appropriate connecting words or both to create coherence among sentences. • The tone and register of the response is appropriate for the intended audience. • A few isolated errors in grammar or usage may be present, but they do not obscure the writer's meaning."

Score 3:
> "The response is mostly successful but falls short in addressing one of the tasks required by the prompt. • The writer omits, responds unsuccessfully, or responds incompletely to ONE of the required tasks. • The writer uses organizational logic or appropriate connecting words in at least part of the response. • The writer shows some awareness of audience. • Noticeable errors in grammar and usage may be present; ONE sentence may contain errors that obscure meaning."

Score 2:
> "The response is marked by several weaknesses. • The writer addresses only ONE of the required tasks or unsuccessfully or incompletely addresses TWO OR THREE of the required tasks. • Connections between ideas may be missing or obscure. • The writer may show little awareness of audience. • Errors in grammar and usage may obscure meaning in MORE THAN ONE sentence."

Score 1:
> "The response is seriously flawed and conveys little or no information, instructions, questions, etc., required by the prompt. • The writer addresses NONE of the required tasks, although the response may include some content relevant to stimulus. • Connections between ideas are missing or obscure. • The tone or register may be inappropriate for the audience. • Frequent errors in grammar and usage obscure the writer's meaning most of the time."

Score 0:
> "A response at this level merely copies words from the prompt or stimulus, rejects the topic or is otherwise not connected to the topic, is written in a language other than English, consists of keystroke characters that convey no meaning, or is blank."

Sample Tests, Q6–7 **[Official, older edition]**: the same email prompt and directions appear, with "To: New Dale City Resident" (singular) and "e-mail" spelling. Content otherwise matches.

### Inferences
- Task completion is inside the 4-point scale. Each explicit ask in the prompt is a "required task" [Inferred from the scoring guide].
- The directions' "at least TWO requests" therefore sets the minimum asks for this prompt. Its general rule for other prompts is not stated in the sources read [Inferred].

### Gaps
- Only one email prompt is verified (the Dale City one). The pool of Q6 and Q7 prompts is not disclosed.
- Word guidance for emails is not stated in any official text I read.

---

## 4. Q8: Write an Opinion Essay

### Takeaway
One essay prompt, 30 minutes, scored 0–5 on support (reasons or examples), grammar, vocabulary and organisation. The "minimum of 300 words" is official, but ETS frames it as typical guidance ("Typically, an effective essay will contain..."), not as a scoring threshold. The 0–5 descriptors are now verified.

### Cited Findings

Examinee Handbook, Q8 **[Official]**:
> "There is one Write-an-Opinion-Essay question on the TOEIC Writing test. The directions and essay question will appear on your screen."

> "Directions: In this part of the test, you will write an essay in response to a question that asks you to state, explain, and support your opinion on an issue. Typically, an effective essay will contain a minimum of 300 words."

> "Your response will be scored on • whether your opinion is supported with reasons and/or examples, • grammar, • vocabulary, and • organization."

Prompt **[Official]**:
> "There are many ways to find a job: newspaper advertisements, Internet job search Web sites, and personal recommendations. What do you think is the best way to find a job? Give reasons or examples to support your opinion."

Score 5 **[Official]**:
> "A response at this level largely accomplishes all of the following: • It effectively addresses the topic and task. • It is well organized and well developed, using clearly appropriate explanations, exemplifications, and/or details. • It displays unity, progression, and coherence. • It displays consistent facility in the use of language, demonstrating syntactic variety, appropriate word choice, and idiomaticity, though it may have minor lexical or grammatical errors."

Score 4 **[Official]**:
> "A response at this level largely accomplishes all of the following: • It addresses the topic and task well, though some points may not be fully elaborated. • It is generally well organized and well developed, using appropriate and sufficient explanations, exemplifications, and/or details. • Displays unity, progression, and coherence, though it may contain occasional redundancy, digression, or unclear connections. • Displays facility in the use of language, demonstrating syntactic variety and range of vocabulary, though it will probably have occasional noticeable minor errors in structure, word form, or use of idiomatic language that do not interfere with meaning."

Score 3 **[Official]**:
> "A response at this level is marked by one or more of the following: • It addresses the topic and task using somewhat developed explanations, exemplifications, and/or details. • It displays unity, progression, and coherence, though connection of ideas may be occasionally obscured. • It may demonstrate inconsistent facility in sentence formation and word choice that may result in lack of clarity and occasionally obscure meaning. • It may display accurate but limited range of syntactic structures and vocabulary."

Score 2 **[Official]**:
> "A response at this level may reveal one or more of the following weaknesses: • Limited development in response to the topic and task. • Inadequate organization or connection of ideas. • Inappropriate or insufficient exemplifications, explanations, or details to support or illustrate generalizations in response to the task. • A noticeably inappropriate choice of words or word forms. • An accumulation of errors in sentence structure and/or usage."

Score 1 **[Official]**:
> "A response at this level is seriously flawed by one or more of the following weaknesses: • Serious disorganization or underdevelopment. • Little or no detail, irrelevant specifics, or questionable responsiveness to the task. • Serious and frequent errors in sentence structure or usage."

Score 0 **[Official]**:
> "A response at this level merely copies words from the prompt, rejects the topic or is otherwise not connected to the topic, is written in a language other than English, consists of keystroke characters that convey no meaning, or is blank."

Sample Tests, Q8 **[Official, older edition]**: the same prompt and "Typically, an effective essay will contain a minimum of 300 words" sentence appear. The sample copy also says "You have 30 minutes to plan, write, and revise your essay."

### Inferences
- The 300-word figure is guidance in the directions. No official text I read says a response under 300 words receives a lower score [Inferred].
- The 0–5 scale's "support" criterion sits inside levels 3–5 ("reasons, examples, or explanations") [Inferred from the descriptors].

### Gaps
- Only one essay prompt is verified. The pool of Q8 prompts is not disclosed.

---

## 5. Raw Scores to the 0–200 Scale

### Takeaway
ETS states the sum of all item ratings is converted to a 0–200 scaled score, reported in steps of 10. ETS does not publish the conversion table. The user guide says conversion uses "weighted raw score totals", and that higher-level tasks count for more. Whether the handbook's "sum" is the same as the guide's "weighted totals" is not explained. The conversion gap remains open.

### Cited Findings

Examinee Handbook, Rating of Writing Responses **[Official]**:
> "The Writing Test responses are also sent to E T S's Online Network for Evaluation and scored by certified E T S raters. The Writing Test includes three different task types. The first task type (Questions 1–5) is rated on a scale of 0 to 3, the second task type (Questions 6–7) is rated on a scale of 0 to 4, and the last task type (Question 8) is rated on a scale of 0 to 5. The sum of all ratings is converted to a scaled score of 0 to 200."

Examinee Handbook, Scaled Scores **[Official]**:
> "The scaled score for each of the tests can range from 0 to 200 in increments of 10."

Score User Guide, Information Reported on the Score Certificate **[Official]**:
> "Each is reported on a scale of 0 to 200 in increments of 10. There is no combined score."

> "Tests are designed so that the earlier tasks require less proficiency in spoken and written English than the later tasks do. Performance on the higher-level tasks contributes more to the overall score than does a test taker's performance on lower-level tasks."

Score User Guide, test design section **[Official]**:
> "The test designers worked with statistical analysis to convert weighted raw score totals to scale scores, and then determined how to divide the score scale into performance levels."

Scaled score bands for Writing, Score User Guide **[Official]**: 0–30; 40; 50–60; 70–80; 90–100; 110–130; 140–160; 170–190; 200. These match the bands already recorded in `toeic_writing.md` section 4.

### Inferences
- Unweighted maximum raw total: Q1–5 at 3 × 5 = 15, Q6–7 at 4 × 2 = 8, Q8 at 5. Sum = 28 [Inferred arithmetic from the stated item scales].
- The weights are not published. A grader must not map 28 points to 200 with a linear formula and call it official [Inferred].
- "Sum" (handbook) and "weighted raw score totals" (user guide) conflict on whether weights are applied. Treat as unresolved.

### Gaps
- The raw-to-scaled conversion table and the item weights. **Not published** in any official text read.
- Whether Q1–5 items are summed individually or as one block. Not stated.

---

## 6. Source Conflicts and Corrections to `toeic_writing.md`

1. **Sample Tests PDF (2008) vs current handbook and user guide, Speaking:** the sample PDF says the first four Speaking task types (Questions 1–9) are rated 0–3 and Questions 10–11 are rated 0–5. The handbook and user guide say Questions 1–10 are rated 0–3 and Question 11 is rated 0–5. The Writing content of the sample matches the handbook. The discrepancy is in the Speaking section and suggests the sample PDF is an older edition. Treat the sample PDF as a secondary check for Writing text only.

2. **Corrections to earlier notes:**
   - The 0–3 (Q1–5) scale: earlier note said "reported only in secondary sources". Now **Official** (handbook, user guide).
   - The 0–4 (Q6–7) scale: earlier note said unverified. Now **Official**.
   - The 0–5 (Q8) scale: earlier note said unverified. Now **Official**.
   - The 300-word figure: earlier note said unclear whether recommendation or requirement. Now **Official**: "Typically, an effective essay will contain a minimum of 300 words." This is guidance.
   - The 8-minute Q1–5 block, 10-minute emails and 30-minute essay: now **Official**.
   - "Respond to a Written Request" task completion: the handbook scale (score 4 "addresses all the tasks in the prompt") answers the earlier gap on "task completion".

3. **Sentences and words:** the handbook says "use some form of both words in one sentence" and the scoring guide says "ONE sentence" (score 3). The earlier note's "grammar and relevance" description was correct but incomplete.

---

## 7. AI and Automated Scoring

### Takeaway
No official text read in this round mentions AI, machine learning or automated scoring for TOEIC Speaking & Writing. The official descriptions say responses are scored by certified human ETS raters, with calibration and monitoring. This is a negative finding from the documents read. It is not evidence that AI scoring is absent, because the ETS newsroom and any 2025–2026 announcements were not checked.

### Cited Findings

Examinee Handbook, Score Reliability **[Official]** (https://www.es.ets.org/pdfs/toeic/toeic-speaking-writing-examinee-handbook.pdf):
> "4. Raters must qualify to score by first passing a certification test. Only certified raters may score E T S tests. This testing demonstrates that raters can score accurately."

> "6. Raters use carefully developed rubrics and guidelines. 7. Raters must pass a calibration test before every scoring session. This testing ensures that raters are scoring accurately that day."

> "8. Scoring leaders monitor raters throughout the scoring process. If a rater is not scoring accurately, the scoring leader excludes the rater from scoring."

> "10. Statisticians review and analyze all scoring results before scores are released."

Score User Guide **[Official]**:
> "The Writing test responses are also sent to ETS's Online Network for Evaluation and scored by certified ETS raters."

Sample Tests **[Official, older edition]**:
> "The TOEIC Speaking and Writing test-rating process takes place on the ETS Online Scoring Network (OSN). OSN is a secure Internet system that provides a platform for the display of test-taker responses, support materials for raters, and tools for monitoring the accuracy of raters."

### Inferences
- The documents read describe a human-rater process. Any automated scoring component would contradict the published "only certified raters may score" statement unless the policy has changed [Inferred].

### Gaps
- ETS newsroom and any 2025–2026 TOEIC announcements were not checked.
- The India sample PDF was not decoded.

---

## What Stays Unverified

1. **Q1–5 sample pictures:** the images are not text. Only the example word pair is verified.
2. **Prompt pools:** only one Q6–7 email prompt and one Q8 essay prompt are verified. The full bank is not disclosed.
3. **Raw-to-scaled conversion and item weights:** no table or formula published. "Sum" versus "weighted raw score totals" is unresolved.
4. **Word-count rules for emails and sentences:** no official guidance found.
5. **Current (2025–2026) changes:** the handbook carries a 2025 copyright line on its back matter, but I did not verify whether the scoring rules changed. ETS newsroom not checked.
6. **Byte-identical copies:** the es.ets.org and jp.ets.org handbook PDFs are the same size. Not byte-compared.
7. **Scores in the descriptor PDF (round 1):** not re-read in this round. The 2024 band table is cross-checked against the 2024 user guide and matches.

## Sources Consulted (this round)
- Examinee Handbook (es.ets.org): https://www.es.ets.org/pdfs/toeic/toeic-speaking-writing-examinee-handbook.pdf [Official]
- Score User Guide (eu.ets.org, 2024): https://www.eu.ets.org/content/dam/ets-org/eu/pdfs/toeic/score-user-guide-speaking-writing.pdf [Official]
- Score User Guide (ETS-hosted copy, undated): https://etswebsiteprod.cdn.prismic.io/etswebsiteprod/7ca0d06a-c38c-41fc-91ea-930ebdd61799_toeic+speaking+and+writing+tests+user+guide.pdf [Official]
- Sample Tests (ETS-hosted, 2008): https://etswebsiteprod.cdn.prismic.io/etswebsiteprod/8d7a5c82-dab2-4fc4-bd0b-463498e78da6_toeic+speaking+and+writing+tests+sample+test.pdf [Official, older edition]
- Downloaded PDFs and extracted text are in the scratch directory `/private/tmp/claude-502/-Users-liamle--claude-spares-spare-LMMpQa/d6c259b6-1a84-4c46-b1fd-81c9af407c18/scratchpad/toeic_gap_dl/`, not in the project.
