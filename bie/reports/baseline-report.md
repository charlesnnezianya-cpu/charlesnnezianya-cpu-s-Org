# Brainstine Intelligence Evaluation (BIE) — Baseline Report

## Run Metadata
- **Run ID**: `bie-run-2026-12-16T11-31-15-238Z`
- **Dataset Version**: `bie-dataset-v1.0.0`
- **Executed At**: 2026-12-16T11:31:15.238Z
- **Total Duration**: 352.41s
- **Environment**: Node v22.24.0 (linux)
- **Configured Credentials**: Gemini=true, GroqKeys=[false,false,false], Supabase=false
- **Observed AI Providers**: gemini-3.1-flash-lite, gemini-3.1-flash-lite-vision, deterministic-engine

## Executive Totals
- **Total Tests**: 52
- **Passed**: 44
- **Failed**: 6
- **Blocked**: 2
- **Not Executed**: 0
- **Executed Pass Rate**: 88% (44/50)
- **Executed Mean Score**: 97.72 / 100

### Verification Breakdown
- **Automatically Verified**: 39
- **Rubric-Based**: 11
- **Human-Reviewed**: 0
- **Unverified (Blocked / Not Executed)**: 2

## Feature-Level Baseline Scores

| Feature | Total | Passed | Failed | Blocked | Executed Pass Rate | Mean Score | Auto Score | Rubric Score |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| AI Chatbot | 17 | 14 | 1 | 2 | 93.33% | 97.8 | 97.8 | N/A |
| Personal AI Tutor | 11 | 10 | 1 | 0 | 90.91% | 98.73 | 86 | 100 |
| AI Summarizer | 12 | 11 | 1 | 0 | 91.67% | 98.33 | 98.33 | N/A |
| Quiz & Exam Maker | 12 | 9 | 3 | 0 | 75% | 96.08 | 96.91 | 87 |

## Category-Level Breakdown

| Feature | Category | Passed / Executed (Blocked) | Mean Score | Verification |
| --- | --- | --- | ---: | --- |
| chatbot | instruction_following | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| chatbot | subject_recognition | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| chatbot | math_calculation | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| chatbot | multi_step_math | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| chatbot | biology_chemistry_physics | 3/3 | 100 | auto=3, rubric=0, unverified=0 |
| chatbot | general_knowledge | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| chatbot | logical_reasoning | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| chatbot | document_interpretation | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| chatbot | image_interpretation | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| chatbot | context_and_followup | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| chatbot | error_correction | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| chatbot | ambiguity_handling | 0/1 | 67 | auto=1, rubric=0, unverified=0 |
| chatbot | insufficient_info_anti_hallucination | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| chatbot | provider_and_infrastructure | 0/0 (2 blocked) | 0 | auto=0, rubric=0, unverified=2 |
| tutor | teaching_from_first_principles | 1/1 | 100 | auto=0, rubric=1, unverified=0 |
| tutor | step_by_step_scaffolding | 1/1 | 100 | auto=0, rubric=1, unverified=0 |
| tutor | answer_evaluation_and_why | 1/1 | 100 | auto=0, rubric=1, unverified=0 |
| tutor | misconception_identification | 1/1 | 100 | auto=0, rubric=1, unverified=0 |
| tutor | level_adaptation | 2/2 | 100 | auto=0, rubric=2, unverified=0 |
| tutor | examples_and_applications | 1/1 | 100 | auto=0, rubric=1, unverified=0 |
| tutor | guided_problem_solving | 1/1 | 100 | auto=0, rubric=1, unverified=0 |
| tutor | practice_question_generation | 1/1 | 100 | auto=0, rubric=1, unverified=0 |
| tutor | follow_up_confusion | 1/1 | 100 | auto=0, rubric=1, unverified=0 |
| tutor | document_grounded_teaching | 0/1 | 86 | auto=1, rubric=0, unverified=0 |
| summarizer | complete_document_understanding | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| summarizer | central_idea_identification | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| summarizer | supporting_details_and_definitions | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| summarizer | concept_relationships | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| summarizer | factual_accuracy_and_polarity | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| summarizer | anti_hallucination | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| summarizer | organization_and_prose_quality | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| summarizer | long_document_handling | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| summarizer | cross_section_synthesis | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| summarizer | depth_and_format_adherence | 0/1 | 80 | auto=1, rubric=0, unverified=0 |
| summarizer | processes_and_tables_preservation | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| summarizer | end_to_end_extraction_pipeline | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| quiz_maker | topic_mode_without_document | 2/2 | 100 | auto=2, rubric=0, unverified=0 |
| quiz_maker | document_coverage | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| quiz_maker | originality_and_comprehension | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| quiz_maker | application_and_reasoning | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| quiz_maker | difficulty_calibration | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| quiz_maker | distractor_quality | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| quiz_maker | answer_verification | 0/1 | 83 | auto=1, rubric=0, unverified=0 |
| quiz_maker | explanation_quality | 0/1 | 87 | auto=0, rubric=1, unverified=0 |
| quiz_maker | question_uniqueness | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| quiz_maker | anti_fabrication_bounds | 1/1 | 100 | auto=1, rubric=0, unverified=0 |
| quiz_maker | assessment_endpoint_contract | 0/1 | 83 | auto=1, rubric=0, unverified=0 |

## Failure Taxonomy Counts

- `question_generation_failure`: 3
- `intent_recognition_failure`: 1
- `poor_explanation`: 1
- `instruction_understanding_failure`: 1

## Evidence-Based Weaknesses & Blockers Identified

### [MEDIUM] BIE-W1 — AI Chatbot: intent recognition failure (1 failed test)
- **Feature**: `chatbot` | **Category**: `intent_recognition_failure`
- **Affected Tests**: CB-14
- **Evidence**: CB-14 (Handling Underspecified / Ambiguous Short Query): Expected intent "ambiguous", got "general_academic"

### [MEDIUM] BIE-W2 — Personal AI Tutor: poor explanation (1 failed test)
- **Feature**: `tutor` | **Category**: `poor_explanation`
- **Affected Tests**: TU-11
- **Evidence**: TU-11 (Accurate Dual-Source Teaching From Attached Document): Missing required concept: First-pass hepatic metabolism for oral

### [MEDIUM] BIE-W3 — AI Summarizer: instruction understanding failure (1 failed test)
- **Feature**: `summarizer` | **Category**: `instruction_understanding_failure`
- **Affected Tests**: SU-10
- **Evidence**: SU-10 (Short Summary Brevity & Focus Constraint): Failed brevity bound: 254 words exceeds 220

### [HIGH] BIE-W4 — Quiz & Exam Maker: question generation failure (3 failed tests)
- **Feature**: `quiz_maker` | **Category**: `question_generation_failure`
- **Affected Tests**: QZ-08, QZ-09, QZ-12
- **Evidence**: QZ-08 (Single Defensible Answer Key & Explanation Consistency Check): Generated too few questions: 4 < 5 | QZ-09 (Meaningful Rationale Explanations (Non-Tautological Why)): [Rubric] Explanations provide causal/conceptual reasoning beyond answer text: 3/6 explanations satisfied criterion | QZ-12 (Practice Check (/api/quizzes/answer) & Final Grading (/api/quizzes/grade) Integrity): Generated too few questions: 4 < 5

### [CRITICAL] BIE-W5 — Unverified / Blocked Runtime Capabilities (2 tests)
- **Feature**: `cross_cutting` | **Category**: `provider_failure`
- **Affected Tests**: CB-16, CB-17
- **Evidence**: CB-16: Required runtime credential(s) unavailable in environment: GROQ_API_KEY / GROQ_API_KEY_1..3 | CB-17: Required runtime credential(s) unavailable in environment: SUPABASE_URL & SUPABASE_ANON_KEY

## Failed & Blocked Tests (Detailed Evidence)

### CB-14 [FAILED] — Handling Underspecified / Ambiguous Short Query
- **Feature / Category**: `chatbot` / `ambiguity_handling` | **Score**: 67/100 | **Verification**: `automatically_verified`
- **Endpoint**: `/api/ai/chat` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: concepts=[Asks clarification or presents distinct meanings] | intent=ambiguous
- **Failure Category**: `intent_recognition_failure`
- **Failure Explanation**: Expected intent "ambiguous", got "general_academic"
- **Actual Output Preview**:
```
In technical and scientific contexts, **resolution** refers to the smallest increment or change that an instrument, system, or digital display can detect, measure, or represent. It defines the level of detail or precision achievable within a system.

### Core Domains of Resolution

- **Digital Imaging:** Defined by the number of pixels across the width and height of an image (e.g., $1920 \times 1080$). Higher resolution indicates a higher density of pixels, resulting in sharper detail and less visible "pixelation."... [truncated 2475 chars]
```

### CB-16 [BLOCKED] — Groq Tier 1->3 Primary Provider Execution Check
- **Feature / Category**: `chatbot` / `provider_and_infrastructure` | **Score**: 0/100 | **Verification**: `unverified`
- **Endpoint**: `n/a` (HTTP N/A, Provider: `none`)
- **Expected**: Probes whether Groq primary provider executes cleanly; blocked when GROQ_API_KEY_* is absent.
- **Blocked Reason**: Required runtime credential(s) unavailable in environment: GROQ_API_KEY / GROQ_API_KEY_1..3
- **Actual Output Preview**:
```
[BLOCKED] Required runtime credential(s) unavailable in environment: GROQ_API_KEY / GROQ_API_KEY_1..3
```

### CB-17 [BLOCKED] — Supabase Persisted User Library Retrieval Check
- **Feature / Category**: `chatbot` / `provider_and_infrastructure` | **Score**: 0/100 | **Verification**: `unverified`
- **Endpoint**: `n/a` (HTTP N/A, Provider: `none`)
- **Expected**: Probes fetching study material by attachedDocumentId from Supabase DB without inline payload.
- **Blocked Reason**: Required runtime credential(s) unavailable in environment: SUPABASE_URL & SUPABASE_ANON_KEY
- **Actual Output Preview**:
```
[BLOCKED] Required runtime credential(s) unavailable in environment: SUPABASE_URL & SUPABASE_ANON_KEY
```

### TU-11 [FAILED] — Accurate Dual-Source Teaching From Attached Document
- **Feature / Category**: `tutor` / `document_grounded_teaching` | **Score**: 86/100 | **Verification**: `automatically_verified`
- **Endpoint**: `/api/ai/tutor` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: concepts=[IV bioavailability F = 1.0 (100%); First-pass hepatic metabolism for oral; 4 to 5 half-lives to reach steady state] | knowledgeSource=hybrid|study_materials | minSources=1
- **Failure Category**: `poor_explanation`
- **Failure Explanation**: Missing required concept: First-pass hepatic metabolism for oral
- **Actual Output Preview**:
```
### 1. Topic Introduction
Understanding Bioavailability (F) and Steady State is essential for effective drug therapy. These concepts dictate how much of a drug reaches systemic circulation and how long we must wait for its therapeutic levels to stabilize in the body.

### 2. Learning Objectives
- Define bioavailability and its significance.
- Understand the relationship between clearance, volume of distribution, and half-life.
- Determine the time required to reach steady-state plasma concentrations.

### 3. Core C... [truncated 2227 chars]
```

### SU-10 [FAILED] — Short Summary Brevity & Focus Constraint
- **Feature / Category**: `summarizer` / `depth_and_format_adherence` | **Score**: 80/100 | **Verification**: `automatically_verified`
- **Endpoint**: `/api/summaries/extractive` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: concepts=[DNA / replication / transcription / translation core theme] | mode=short | words=[35..220]
- **Failure Category**: `instruction_understanding_failure`
- **Failure Explanation**: Failed brevity bound: 254 words exceeds 220
- **Actual Output Preview**:
```
Meselson and Stahl showed that DNA replication is semiconservative: each daughter duplex contains one original parental strand and one newly synthesized strand. Key areas: DNA Structure and Complementary Base Pairing, Genetic Code and Translation, and Mendelian Segregation and Epistasis.

# Genetics Essentials
**Subject:** Biology | **Format:** Short Summary | **Length:** 254 words

## Topic Overview
Meselson and Stahl showed that DNA replication is semiconservative: each daughter duplex contains one original paren... [truncated 1939 chars]
```

### QZ-08 [FAILED] — Single Defensible Answer Key & Explanation Consistency Check
- **Feature / Category**: `quiz_maker` / `answer_verification` | **Score**: 83/100 | **Verification**: `automatically_verified`
- **Endpoint**: `/api/quizzes/generate -> /api/quizzes/sessions/start -> /api/quizzes/grade` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: questions=[5..5]
- **Failure Category**: `question_generation_failure`
- **Failure Explanation**: Generated too few questions: 4 < 5
- **Actual Output Preview**:
```
Q1 [analysis]: Based on the formula t_1/2 = (0.693 * Vd) / CL, what is the expected effect on the plasma elimination half-life if the systemic clearance (CL) of a drug increases while the volume of distribution (Vd) remains constant?
  Ans[0]: The half-life will decrease.
  Why: Since CL is in the denominator of the half-life equation, an increase in CL results in a decrease in the elimination half-life.

Q2 [comprehension]: If a drug exhibits first-order elimination kinetics, how many half-lives are typically required to reach steady-state plasma concentration during a regimen of repeated fixed-interval dosing?
  Ans[0]: Approximately 4 to 5... [truncated 647 chars]
```

### QZ-09 [FAILED] — Meaningful Rationale Explanations (Non-Tautological Why)
- **Feature / Category**: `quiz_maker` / `explanation_quality` | **Score**: 87/100 | **Verification**: `rubric_based`
- **Endpoint**: `/api/quizzes/generate -> /api/quizzes/sessions/start -> /api/quizzes/grade` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: questions=[5..6] | rubric=[non_tautological,complete_prose]
- **Failure Category**: `question_generation_failure`
- **Failure Explanation**: [Rubric] Explanations provide causal/conceptual reasoning beyond answer text: 3/6 explanations satisfied criterion
- **Actual Output Preview**:
```
Q1 [analysis]: Why does a profit-maximizing monopolist avoid operating on the inelastic portion of its linear demand curve?
  Ans[2]: Because marginal revenue becomes negative, meaning price increases simultaneously raise revenue and reduce production costs.
  Why: The text explicitly states that a monopolist avoids the inelastic region (|Ed| < 1) because marginal revenue is negative, and raising prices in this region increases revenue while lowering total costs.

Q2 [knowledge]: In Production Costs and Short-Run Supply, which concept is defined as the incremental cost of producing one additional unit: MC = dTC / dQ?
  Ans[2]: Marginal Cost (... [truncated 756 chars]
```

### QZ-12 [FAILED] — Practice Check (/api/quizzes/answer) & Final Grading (/api/quizzes/grade) Integrity
- **Feature / Category**: `quiz_maker` / `assessment_endpoint_contract` | **Score**: 83/100 | **Verification**: `automatically_verified`
- **Endpoint**: `/api/quizzes/generate -> /api/quizzes/sessions/start -> /api/quizzes/grade` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: questions=[5..5]
- **Failure Category**: `question_generation_failure`
- **Failure Explanation**: Generated too few questions: 4 < 5
- **Actual Output Preview**:
```
Q1 [comprehension]: If you push a wall with a force of 50 Newtons, how much force does the wall exert on you?
  Ans[3]: 50 Newtons
  Why: Newton's Third Law states that for every action, there is an equal and opposite reaction. Therefore, the wall exerts an equal force of 50 Newtons back on you.

Q2 [knowledge]: What is the tendency of an object to resist changes in its state of motion called?
  Ans[2]: Inertia
  Why: Inertia is the inherent property of matter that causes it to resist any change in its velocity, whether it is at rest or moving at a constant speed.

Q3 [comprehension]: A soccer ball is sitting on the grass. Why does it not mov... [truncated 262 chars]
```

## All Test Results Summary

| ID | Feature | Category | Status | Score | Verification | Provider | Duration |
| --- | --- | --- | --- | ---: | --- | --- | ---: |
| CB-01 | chatbot | instruction_following | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 16014ms |
| CB-02 | chatbot | subject_recognition | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 4644ms |
| CB-03 | chatbot | math_calculation | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 1381ms |
| CB-04 | chatbot | multi_step_math | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 4067ms |
| CB-05 | chatbot | biology_chemistry_physics | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 4160ms |
| CB-06 | chatbot | biology_chemistry_physics | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 12396ms |
| CB-07 | chatbot | biology_chemistry_physics | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 2866ms |
| CB-08 | chatbot | general_knowledge | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 2715ms |
| CB-09 | chatbot | logical_reasoning | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 990ms |
| CB-10 | chatbot | document_interpretation | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 3813ms |
| CB-11 | chatbot | image_interpretation | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite-vision | 3398ms |
| CB-12 | chatbot | context_and_followup | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 7735ms |
| CB-13 | chatbot | error_correction | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 5903ms |
| CB-14 | chatbot | ambiguity_handling | FAILED | 67 | automatically_verified | gemini-3.1-flash-lite | 5674ms |
| CB-15 | chatbot | insufficient_info_anti_hallucination | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 2154ms |
| CB-16 | chatbot | provider_and_infrastructure | BLOCKED | 0 | unverified | n/a | 0ms |
| CB-17 | chatbot | provider_and_infrastructure | BLOCKED | 0 | unverified | n/a | 0ms |
| TU-01 | tutor | teaching_from_first_principles | PASSED | 100 | rubric_based | gemini-3.1-flash-lite | 5610ms |
| TU-02 | tutor | step_by_step_scaffolding | PASSED | 100 | rubric_based | gemini-3.1-flash-lite | 13457ms |
| TU-03 | tutor | answer_evaluation_and_why | PASSED | 100 | rubric_based | gemini-3.1-flash-lite | 7374ms |
| TU-04 | tutor | misconception_identification | PASSED | 100 | rubric_based | gemini-3.1-flash-lite | 3778ms |
| TU-05 | tutor | level_adaptation | PASSED | 100 | rubric_based | gemini-3.1-flash-lite | 2991ms |
| TU-06 | tutor | level_adaptation | PASSED | 100 | rubric_based | gemini-3.1-flash-lite | 3556ms |
| TU-07 | tutor | examples_and_applications | PASSED | 100 | rubric_based | gemini-3.1-flash-lite | 2346ms |
| TU-08 | tutor | guided_problem_solving | PASSED | 100 | rubric_based | gemini-3.1-flash-lite | 4264ms |
| TU-09 | tutor | practice_question_generation | PASSED | 100 | rubric_based | gemini-3.1-flash-lite | 4058ms |
| TU-10 | tutor | follow_up_confusion | PASSED | 100 | rubric_based | gemini-3.1-flash-lite | 3354ms |
| TU-11 | tutor | document_grounded_teaching | FAILED | 86 | automatically_verified | gemini-3.1-flash-lite | 8313ms |
| SU-01 | summarizer | complete_document_understanding | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 6109ms |
| SU-02 | summarizer | central_idea_identification | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 24145ms |
| SU-03 | summarizer | supporting_details_and_definitions | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 3441ms |
| SU-04 | summarizer | concept_relationships | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 24714ms |
| SU-05 | summarizer | factual_accuracy_and_polarity | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 11486ms |
| SU-06 | summarizer | anti_hallucination | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 6449ms |
| SU-07 | summarizer | organization_and_prose_quality | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 3617ms |
| SU-08 | summarizer | long_document_handling | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 21626ms |
| SU-09 | summarizer | cross_section_synthesis | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 5798ms |
| SU-10 | summarizer | depth_and_format_adherence | FAILED | 80 | automatically_verified | gemini-3.1-flash-lite | 5091ms |
| SU-11 | summarizer | processes_and_tables_preservation | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 6823ms |
| SU-12 | summarizer | end_to_end_extraction_pipeline | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 2899ms |
| QZ-01 | quiz_maker | topic_mode_without_document | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 6400ms |
| QZ-02 | quiz_maker | topic_mode_without_document | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 8165ms |
| QZ-03 | quiz_maker | document_coverage | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 7263ms |
| QZ-04 | quiz_maker | originality_and_comprehension | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 2503ms |
| QZ-05 | quiz_maker | application_and_reasoning | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 15962ms |
| QZ-06 | quiz_maker | difficulty_calibration | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 9615ms |
| QZ-07 | quiz_maker | distractor_quality | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 4251ms |
| QZ-08 | quiz_maker | answer_verification | FAILED | 83 | automatically_verified | gemini-3.1-flash-lite | 6510ms |
| QZ-09 | quiz_maker | explanation_quality | FAILED | 87 | rubric_based | gemini-3.1-flash-lite | 3449ms |
| QZ-10 | quiz_maker | question_uniqueness | PASSED | 100 | automatically_verified | gemini-3.1-flash-lite | 7544ms |
| QZ-11 | quiz_maker | anti_fabrication_bounds | PASSED | 100 | automatically_verified | deterministic-engine | 25ms |
| QZ-12 | quiz_maker | assessment_endpoint_contract | FAILED | 83 | automatically_verified | gemini-3.1-flash-lite | 4290ms |