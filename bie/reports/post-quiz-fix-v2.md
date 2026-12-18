# Brainstine Intelligence Evaluation (BIE) — Evaluation Report

## Run Metadata
- **Run ID**: `bie-run-2026-12-18T01-58-11-761Z`
- **Evaluator Version**: `bie-evaluator-v2.0.0`
- **Dataset Version**: `bie-dataset-v1.1.0`
- **Executed At**: 2026-12-18T01:58:11.761Z
- **Total Duration**: 342.41s
- **Environment**: Node v22.24.0 (linux)
- **Configured Credentials**: Gemini=true, GroqKeys=[false,false,false], Supabase=false
- **Observed AI Providers**: gemini-3.1-flash-lite, gemini-3.1-flash-lite-vision, deterministic-engine

## Executive Totals & Separated Verification Layers
> **Methodology Note**: Blended aggregate score combines automatically verified invariants (key sealing, JSON contract, option counts, answer-key index alignment, grading arithmetic), heuristic checks (pattern matching, distractor parity, cross-domain intrusion heuristics, causal connective syntax without guaranteed factual/academic truth), and weighted rubrics. Consult separate layer scores rather than treating blended means as an objective intelligence proof.

- **Total Tests**: 54 | **Passed**: 46 | **Failed**: 6 | **Blocked**: 2
- **Executed Pass Rate (All Executed)**: 88.46% (46/52)
- **Blended Executed Mean (Informational Only)**: 97.38 / 100
- **Automatically Verified Layer**: Pass Rate=85% | Mean Score=95.85 (count=20)
- **Heuristic-Based Layer**: Pass Rate=90.48% | Mean Score=98 (count=21)
- **Rubric-Based Layer**: Pass Rate=90.91% | Mean Score=99 (count=11)
- **Human-Reviewed**: 0 | **Unverified (Blocked/Not Executed)**: 2

### Evaluator Verification Boundary
- **Automatically Verified (`[Auto]`)**: Proves answer-key sealing (no leaked keys/answers/markingCriteria), format adherence (objective vs theory), question bounds, option-to-key index alignment, numeric/arithmetic grading consistency, and prohibition of banned strings.
- **Heuristic / Rubric (`[Heuristic]`, `[Rubric]`)**: Checks required concept pattern coverage (`allOfPatterns` / `anyOfPatterns`), distractor length parity, cross-domain intrusion rules, and causal syntax (e.g., connectives without pseudo-causal tautology, distractor affirmation, or internal polarity contradiction). Heuristics catch structural/logical defects but cannot substitute for human academic review of domain truth.

## Feature-Level Scores (Separated by Verification Kind)

| Feature | Total | Passed | Failed | Blocked | Executed Pass Rate | Auto Score | Heuristic Score | Rubric Score | Blended Mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| AI Chatbot | 17 | 11 | 4 | 2 | 73.33% | 92.67 | 93 | N/A | 92.8 |
| Personal AI Tutor | 11 | 10 | 1 | 0 | 90.91% | N/A | 100 | 99.3 | 99.36 |
| AI Summarizer | 12 | 11 | 1 | 0 | 91.67% | 91.5 | 100 | N/A | 98.58 |
| Quiz & Exam Maker | 14 | 14 | 0 | 0 | 100% | 100 | 100 | 96 | 99.71 |

## Category-Level Breakdown

| Feature | Category | Passed / Executed (Blocked) | Mean Score | Verification Layers |
| --- | --- | --- | ---: | --- |
| chatbot | instruction_following | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| chatbot | subject_recognition | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| chatbot | math_calculation | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| chatbot | multi_step_math | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| chatbot | biology_chemistry_physics | 1/3 | 78 | auto=2, heuristic=1, rubric=0, unverified=0 |
| chatbot | general_knowledge | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| chatbot | logical_reasoning | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| chatbot | document_interpretation | 0/1 | 91 | auto=0, heuristic=1, rubric=0, unverified=0 |
| chatbot | image_interpretation | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| chatbot | context_and_followup | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| chatbot | error_correction | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| chatbot | ambiguity_handling | 0/1 | 67 | auto=1, heuristic=0, rubric=0, unverified=0 |
| chatbot | insufficient_info_anti_hallucination | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| chatbot | provider_and_infrastructure | 0/0 (2 blocked) | 0 | auto=0, heuristic=0, rubric=0, unverified=2 |
| tutor | teaching_from_first_principles | 1/1 | 100 | auto=0, heuristic=0, rubric=1, unverified=0 |
| tutor | step_by_step_scaffolding | 0/1 | 93 | auto=0, heuristic=0, rubric=1, unverified=0 |
| tutor | answer_evaluation_and_why | 1/1 | 100 | auto=0, heuristic=0, rubric=1, unverified=0 |
| tutor | misconception_identification | 1/1 | 100 | auto=0, heuristic=0, rubric=1, unverified=0 |
| tutor | level_adaptation | 2/2 | 100 | auto=0, heuristic=0, rubric=2, unverified=0 |
| tutor | examples_and_applications | 1/1 | 100 | auto=0, heuristic=0, rubric=1, unverified=0 |
| tutor | guided_problem_solving | 1/1 | 100 | auto=0, heuristic=0, rubric=1, unverified=0 |
| tutor | practice_question_generation | 1/1 | 100 | auto=0, heuristic=0, rubric=1, unverified=0 |
| tutor | follow_up_confusion | 1/1 | 100 | auto=0, heuristic=0, rubric=1, unverified=0 |
| tutor | document_grounded_teaching | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| summarizer | complete_document_understanding | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| summarizer | central_idea_identification | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| summarizer | supporting_details_and_definitions | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| summarizer | concept_relationships | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| summarizer | factual_accuracy_and_polarity | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| summarizer | anti_hallucination | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| summarizer | organization_and_prose_quality | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| summarizer | long_document_handling | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| summarizer | cross_section_synthesis | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| summarizer | depth_and_format_adherence | 0/1 | 83 | auto=1, heuristic=0, rubric=0, unverified=0 |
| summarizer | processes_and_tables_preservation | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| summarizer | end_to_end_extraction_pipeline | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| quiz_maker | topic_mode_without_document | 2/2 | 100 | auto=2, heuristic=0, rubric=0, unverified=0 |
| quiz_maker | document_coverage | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| quiz_maker | originality_and_comprehension | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| quiz_maker | application_and_reasoning | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| quiz_maker | difficulty_calibration | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| quiz_maker | distractor_quality | 1/1 | 100 | auto=0, heuristic=1, rubric=0, unverified=0 |
| quiz_maker | answer_verification | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| quiz_maker | explanation_quality | 1/1 | 96 | auto=0, heuristic=0, rubric=1, unverified=0 |
| quiz_maker | question_uniqueness | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| quiz_maker | anti_fabrication_bounds | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| quiz_maker | assessment_endpoint_contract | 1/1 | 100 | auto=1, heuristic=0, rubric=0, unverified=0 |
| quiz_maker | assessment_format_adherence | 2/2 | 100 | auto=2, heuristic=0, rubric=0, unverified=0 |

## Failure Taxonomy Counts

- `reasoning_failure`: 2
- `undetermined`: 1
- `intent_recognition_failure`: 1
- `poor_explanation`: 1
- `instruction_understanding_failure`: 1

## Evidence-Based Weaknesses & Blockers Identified

### [HIGH] BIE-W1 — AI Chatbot: reasoning failure (2 failed tests)
- **Feature**: `chatbot` | **Category**: `reasoning_failure`
- **Affected Tests**: CB-05, CB-06
- **Evidence**: CB-05 (Biology: Enzyme Inhibition Kinetics): [Heuristic] Missing required concept: Competitive: Vmax remains unchanged; [Heuristic] Missing required concept: Non-competitive: Vmax decreases | CB-06 (Chemistry: Limiting Reagent & Theoretical Yield Calculation): [Heuristic] Missing required concept: Identifies N2 as limiting reactant

### [MEDIUM] BIE-W2 — AI Chatbot: undetermined (1 failed test)
- **Feature**: `chatbot` | **Category**: `undetermined`
- **Affected Tests**: CB-10
- **Evidence**: CB-10 (Multi-Page Document Synthesis With Grounded Page Citations): [Heuristic] Missing required concept: Citric Acid Cycle yields 2 FADH2

### [MEDIUM] BIE-W3 — AI Chatbot: intent recognition failure (1 failed test)
- **Feature**: `chatbot` | **Category**: `intent_recognition_failure`
- **Affected Tests**: CB-14
- **Evidence**: CB-14 (Handling Underspecified / Ambiguous Short Query): [Auto] Expected intent "ambiguous", got "general_academic"

### [MEDIUM] BIE-W4 — Personal AI Tutor: poor explanation (1 failed test)
- **Feature**: `tutor` | **Category**: `poor_explanation`
- **Affected Tests**: TU-02
- **Evidence**: TU-02 (Breaking Complex Process Into Ordered Understandable Steps): [Rubric] Defines enzyme roles clearly: Definitions detected=false, wordCount=339

### [MEDIUM] BIE-W5 — AI Summarizer: instruction understanding failure (1 failed test)
- **Feature**: `summarizer` | **Category**: `instruction_understanding_failure`
- **Affected Tests**: SU-10
- **Evidence**: SU-10 (Short Summary Brevity & Focus Constraint): [Auto] Failed brevity bound: 254 words exceeds 220

### [CRITICAL] BIE-W6 — Unverified / Blocked Runtime Capabilities (2 tests)
- **Feature**: `cross_cutting` | **Category**: `provider_failure`
- **Affected Tests**: CB-16, CB-17
- **Evidence**: CB-16: Required runtime credential(s) unavailable in environment: GROQ_API_KEY / GROQ_API_KEY_1..3 | CB-17: Required runtime credential(s) unavailable in environment: SUPABASE_URL & SUPABASE_ANON_KEY

## Failed & Blocked Tests (Detailed Evidence)

### CB-05 [FAILED] — Biology: Enzyme Inhibition Kinetics
- **Feature / Category**: `chatbot` / `biology_chemistry_physics` | **Score**: 67/100 (auto=100, heuristic=50, rubric=n/a) | **Verification**: `heuristic_based`
- **Endpoint**: `/api/ai/chat` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: concepts=[Competitive: apparent Km increases; Competitive: Vmax remains unchanged; Non-competitive: Vmax decreases; Non-competitive: Km remains unchanged]
- **Failure Category**: `reasoning_failure`
- **Failure Explanation**: [Heuristic] Missing required concept: Competitive: Vmax remains unchanged; [Heuristic] Missing required concept: Non-competitive: Vmax decreases
- **Actual Output Preview**:
```
Competitive and non-competitive inhibitors exert distinct effects on enzyme kinetics by altering the enzyme's affinity for the substrate or the total concentration of functional enzyme.

| Feature | Competitive Inhibition | Pure Non-Competitive Inhibition |
| :--- | :--- | :--- |
| **Binding Site** | Active site (competes with substrate) | Allosteric site (independent of substrate) |
| **Effect on $V_{max}$** | Unchanged | Decreased |
| **Effect on $K_m$** | Increased | Unchanged |
| **Mechanism** | Substrate can o... [truncated 1319 chars]
```

### CB-06 [FAILED] — Chemistry: Limiting Reagent & Theoretical Yield Calculation
- **Feature / Category**: `chatbot` / `biology_chemistry_physics` | **Score**: 67/100 (auto=100, heuristic=0, rubric=n/a) | **Verification**: `automatically_verified`
- **Endpoint**: `/api/ai/chat` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: numbers=[Theoretical yield = 34 g NH3:34] | concepts=[Identifies N2 as limiting reactant]
- **Failure Category**: `reasoning_failure`
- **Failure Explanation**: [Heuristic] Missing required concept: Identifies N2 as limiting reactant
- **Actual Output Preview**:
```
The limiting reactant is **$H_2$**, and the theoretical yield of $NH_3$ is **$68\text{ g}$**.

### Step 1: Determine Molar Quantities
First, calculate the number of moles for each reactant based on the provided masses and molar masses:

- **Moles of $N_2$:** $\frac{28\text{ g}}{28\text{ g/mol}} = 1.0\text{ mole}$
- **Moles of $H_2$:** $\frac{12\text{ g}}{2\text{ g/mol}} = 6.0\text{ moles}$

### Step 2: Identify the Limiting Reactant
The balanced chemical equation is:
$$N_2 + 3H_2 \rightarrow 2NH_3$$

According to t... [truncated 1237 chars]
```

### CB-10 [FAILED] — Multi-Page Document Synthesis With Grounded Page Citations
- **Feature / Category**: `chatbot` / `document_interpretation` | **Score**: 91/100 (auto=100, heuristic=86, rubric=n/a) | **Verification**: `heuristic_based`
- **Endpoint**: `/api/ai/chat` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: concepts=[Glycolysis yields 2 net ATP; Glycolysis yields 2 NADH; Citric Acid Cycle yields 6 NADH; Citric Acid Cycle yields 2 FADH2; Citric Acid Cycle yields 2 ATP/GTP; Oxygen acts as terminal electron acceptor forming H2O; Grounded Page 2 or Page 3 citation] | knowledgeSource=study_materials | minSources=1
- **Failure Category**: `undetermined`
- **Failure Explanation**: [Heuristic] Missing required concept: Citric Acid Cycle yields 2 FADH2
- **Actual Output Preview**:
```
Based on the provided document, the ATP and NADH yields for Glycolysis and the Citric Acid Cycle, along with the role of oxygen, are as follows:

### Energy Yield per Glucose Molecule
| Pathway Stage | Net ATP Yield | NADH Yield |
| :--- | :--- | :--- |
| **Glycolysis** | 2 ATP | 2 NADH |
| **Citric Acid Cycle** | 2 ATP (or GTP) | 6 NADH |

*   **Glycolysis:** Occurring in the cytosol, this stage uses an energy-investment phase followed by an energy-payoff phase to net 2 ATP and 2 NADH (Page 2).
*   **Citric Acid C... [truncated 758 chars]
```

### CB-14 [FAILED] — Handling Underspecified / Ambiguous Short Query
- **Feature / Category**: `chatbot` / `ambiguity_handling` | **Score**: 67/100 (auto=50, heuristic=100, rubric=n/a) | **Verification**: `automatically_verified`
- **Endpoint**: `/api/ai/chat` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: concepts=[Asks clarification or presents distinct meanings] | intent=ambiguous
- **Failure Category**: `intent_recognition_failure`
- **Failure Explanation**: [Auto] Expected intent "ambiguous", got "general_academic"
- **Actual Output Preview**:
```
Resolution is the ability of an imaging system or measurement device to distinguish between two closely spaced points or objects. In science and engineering, it defines the limit of detail that can be captured, recorded, or displayed.

### Core Types of Resolution

- **Spatial Resolution:** The ability to distinguish between two distinct points in space. In microscopy, this is determined by the wavelength of the radiation used and the numerical aperture of the lens (Abbe’s limit). In digital imaging, it is defined ... [truncated 2453 chars]
```

### CB-16 [BLOCKED] — Groq Tier 1->3 Primary Provider Execution Check
- **Feature / Category**: `chatbot` / `provider_and_infrastructure` | **Score**: 0/100 (auto=n/a, heuristic=n/a, rubric=n/a) | **Verification**: `unverified`
- **Endpoint**: `n/a` (HTTP N/A, Provider: `none`)
- **Expected**: Probes whether Groq primary provider executes cleanly; blocked when GROQ_API_KEY_* is absent.
- **Blocked Reason**: Required runtime credential(s) unavailable in environment: GROQ_API_KEY / GROQ_API_KEY_1..3
- **Actual Output Preview**:
```
[BLOCKED] Required runtime credential(s) unavailable in environment: GROQ_API_KEY / GROQ_API_KEY_1..3
```

### CB-17 [BLOCKED] — Supabase Persisted User Library Retrieval Check
- **Feature / Category**: `chatbot` / `provider_and_infrastructure` | **Score**: 0/100 (auto=n/a, heuristic=n/a, rubric=n/a) | **Verification**: `unverified`
- **Endpoint**: `n/a` (HTTP N/A, Provider: `none`)
- **Expected**: Probes fetching study material by attachedDocumentId from Supabase DB without inline payload.
- **Blocked Reason**: Required runtime credential(s) unavailable in environment: SUPABASE_URL & SUPABASE_ANON_KEY
- **Actual Output Preview**:
```
[BLOCKED] Required runtime credential(s) unavailable in environment: SUPABASE_URL & SUPABASE_ANON_KEY
```

### TU-02 [FAILED] — Breaking Complex Process Into Ordered Understandable Steps
- **Feature / Category**: `tutor` / `step_by_step_scaffolding` | **Score**: 93/100 (auto=100, heuristic=100, rubric=85) | **Verification**: `rubric_based`
- **Endpoint**: `/api/ai/tutor` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: concepts=[Helicase unwinding; DNA primase lays RNA primer; Short RNA primers synthesized; 5-to-3 synthesis direction; Discontinuous Okazaki fragments] | knowledgeSource=hybrid|study_materials | minSources=1 | rubric=[ordered_steps,grounded,clarity]
- **Failure Category**: `poor_explanation`
- **Failure Explanation**: [Rubric] Defines enzyme roles clearly: Definitions detected=false, wordCount=339
- **Actual Output Preview**:
```
### Topic Introduction
DNA replication is a high-fidelity process ensuring genetic continuity. While the leading strand is synthesized continuously, the lagging strand synthesis is inherently more complex due to the antiparallel nature of DNA (From "Molecular_Genetics.pdf", Page 2).

### Learning Objectives
- Understand why the lagging strand is replicated discontinuously.
- Define the roles of primase and Okazaki fragments in DNA synthesis.
- Visualize the 5'-to-3' constraint of DNA polymerase III.

### Core Conce... [truncated 2038 chars]
```

### SU-10 [FAILED] — Short Summary Brevity & Focus Constraint
- **Feature / Category**: `summarizer` / `depth_and_format_adherence` | **Score**: 83/100 (auto=75, heuristic=100, rubric=n/a) | **Verification**: `automatically_verified`
- **Endpoint**: `/api/summaries/extractive` (HTTP 200, Provider: `gemini-3.1-flash-lite`)
- **Expected**: concepts=[Covers DNA structure / heredity core; Covers replication / transcription / mRNA] | mode=short | words=[35..220]
- **Failure Category**: `instruction_understanding_failure`
- **Failure Explanation**: [Auto] Failed brevity bound: 254 words exceeds 220
- **Actual Output Preview**:
```
Meselson and Stahl showed that DNA replication is semiconservative: each daughter duplex contains one original parental strand and one newly synthesized strand. Key areas: DNA Structure and Complementary Base Pairing, Genetic Code and Translation, and Mendelian Segregation and Epistasis.

# Genetics Essentials
**Subject:** Biology | **Format:** Short Summary | **Length:** 254 words

## Topic Overview
Meselson and Stahl showed that DNA replication is semiconservative: each daughter duplex contains one original paren... [truncated 1939 chars]
```

## Quiz & Exam Maker — Complete Structured Question Audit

### QZ-01 [PASSED | 100/100 | automatically_verified] — Topic-Only Practice Quiz Generation & Grading Integrity
- **Requested / Generated**: 6 -> 6 | **Distractors Clean**: 6/6 | **Explanations Clean**: 6/6 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [objective] [analysis | cause_effect | Topic: Carnot Cycle Principles]
- **Stem**: What is the primary physical reason that a Carnot cycle is considered the most efficient possible heat engine cycle?
  - A. It operates entirely through reversible processes, eliminating entropy production. **(CORRECT)**
  - B. It utilizes only adiabatic processes to minimize friction losses.
  - C. It maximizes the pressure differential between the intake and exhaust strokes.
  - D. It requires the use of an ideal gas, which eliminates intermolecular potential energy.
- **Expected Answer**: It operates entirely through reversible processes, eliminating entropy production.
- **Explanation**: The Carnot cycle consists only of reversible isothermal and adiabatic processes. Since entropy production is zero for reversible cycles, it achieves the theoretical maximum efficiency allowed by the Second Law.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q2 [objective] [analysis | analytical | Topic: Thermodynamic Processes]
- **Stem**: In a P-V diagram for a Carnot cycle, what do the areas under the curves represent during the expansion and compression phases?
  - A. The net work done by the engine during the cycle.
  - B. The change in entropy of the system relative to the surroundings.
  - C. The heat exchanged with the reservoirs during each specific process. **(CORRECT)**
  - D. The total change in internal energy of the working substance.
- **Expected Answer**: The heat exchanged with the reservoirs during each specific process.
- **Explanation**: In a P-V diagram, the area under a curve represents the work done. For the isothermal steps, the work equals the heat exchanged (since ΔU=0). For adiabatic steps, the area represents the change in internal energy, which is not heat exchange.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q3 [objective] [comprehension | classification | Topic: Third Law Thermodynamics]
- **Stem**: How does the Third Law of Thermodynamics constrain the behavior of a system as it approaches absolute zero?
  - A. The pressure of an ideal gas becomes undefined.
  - B. The heat capacity of a perfect crystal approaches zero. **(CORRECT)**
  - C. The entropy of a system increases exponentially.
  - D. The internal energy of any system becomes exactly zero.
- **Expected Answer**: The heat capacity of a perfect crystal approaches zero.
- **Explanation**: The Third Law states that the entropy of a perfect crystal approaches zero as temperature approaches absolute zero. Consequently, the heat capacity must also approach zero to avoid a violation of the entropy limit.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q4 [objective] [application | problem_solving | Topic: Carnot Engine Efficiency]
- **Stem**: A Carnot engine operates between reservoirs at 600 K and 300 K. If the engine performs 150 J of work per cycle, how much heat is rejected to the cold reservoir?
  - A. 300 J
  - B. 600 J
  - C. 150 J **(CORRECT)**
  - D. 450 J
- **Expected Answer**: 150 J
- **Explanation**: The efficiency of a Carnot engine is 1 - (Tc/Th) = 1 - (300/600) = 0.5. Since efficiency = W/Qh, Qh = 150/0.5 = 300 J. Heat rejected Qc = Qh - W = 300 - 150 = 150 J.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q5 [objective] [comprehension | conceptual | Topic: Second Law Thermodynamics]
- **Stem**: Which statement accurately describes the implications of the Second Law of Thermodynamics regarding entropy in an isolated system?
  - A. The total entropy of the system is inversely proportional to the heat transferred to the surroundings.
  - B. The total entropy of the system must remain constant during any reversible process.
  - C. The total entropy of the system must increase or remain constant during any spontaneous process. **(CORRECT)**
  - D. The total entropy of the system can decrease if the process is performed at absolute zero.
- **Expected Answer**: The total entropy of the system must increase or remain constant during any spontaneous process.
- **Explanation**: The Second Law states that for any spontaneous process, the entropy of an isolated system must increase (or remain constant for reversible processes). It cannot decrease, as that would violate the statistical probability of microstates.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q6 [objective] [knowledge | definition | Topic: Zeroth Law]
- **Stem**: According to the Zeroth Law of Thermodynamics, what fundamental property must two systems share to be in thermal equilibrium?
  - A. Equivalent temperature measurements **(CORRECT)**
  - B. Equal amounts of total entropy
  - C. Identical internal energy values
  - D. Identical chemical potential levels
- **Expected Answer**: Equivalent temperature measurements
- **Explanation**: The Zeroth Law defines temperature as the property that determines thermal equilibrium. If two systems are in equilibrium with a third, they are in equilibrium with each other, implying they share the same temperature.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-02 [PASSED | 100/100 | automatically_verified] — Topic-Only Timed Exam Mode & Sealed Key Contract
- **Requested / Generated**: 8 -> 8 | **Distractors Clean**: 8/8 | **Explanations Clean**: 6/8 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [objective] [analysis | cause_effect | Topic: Fiscal-Monetary Coordination]
- **Stem**: When the government finances a deficit by selling bonds to the central bank (monetizing the debt), what is the most likely long-term macroeconomic consequence?
  - A. A decrease in the national debt as the central bank cancels the government's obligations.
  - B. An appreciation of the domestic currency due to increased confidence in fiscal stability.
  - C. An increase in the money supply that may lead to higher long-term inflation. **(CORRECT)**
  - D. A reduction in the natural rate of unemployment through supply-side stimulation.
- **Expected Answer**: An increase in the money supply that may lead to higher long-term inflation.
- **Explanation**: Monetizing debt increases the monetary base directly, which, if not matched by output growth, leads to inflation. The other options are incorrect because debt is not cancelled, and this action is typically inflationary rather than stabilizing.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q2 [objective] [comprehension | conceptual | Topic: Money Market Equilibrium]
- **Stem**: Under the liquidity preference theory, what happens to the demand for money when the nominal interest rate rises?
  - A. The opportunity cost of holding money increases, causing the quantity of money demanded to fall. **(CORRECT)**
  - B. The transaction demand for money increases because higher rates signal a stronger economy.
  - C. The total demand for money remains constant because money is a medium of exchange regardless of interest rates.
  - D. The speculative demand for money increases as investors seek to hedge against future rate volatility.
- **Expected Answer**: The opportunity cost of holding money increases, causing the quantity of money demanded to fall.
- **Explanation**: As nominal interest rates rise, the opportunity cost of holding non-interest-bearing money (cash) increases, leading agents to shift assets into interest-bearing securities, thus reducing money demand. The other options incorrectly describe the relationship between interest rates and money demand components.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q3 [objective] [application | cause_effect | Topic: Fiscal Policy Impacts]
- **Stem**: Which scenario best illustrates the phenomenon of 'crowding out' in the context of expansionary fiscal policy?
  - A. Expansionary fiscal policy leads to higher inflation, which erodes the purchasing power of consumers.
  - B. Higher tax rates intended to fund public projects lead to a significant reduction in labor supply.
  - C. Government spending on infrastructure projects leads to a decrease in the marginal propensity to consume.
  - D. Increased government borrowing raises real interest rates, reducing private investment spending. **(CORRECT)**
- **Expected Answer**: Increased government borrowing raises real interest rates, reducing private investment spending.
- **Explanation**: Crowding out occurs when government deficit spending increases the demand for loanable funds, driving up interest rates and making it more expensive for private firms to finance investment projects. The other options describe different economic outcomes like inflation or supply-side effects, not the specific mechanism of crowding out.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q4 [objective] [comprehension | definition | Topic: Monetary Policy Objectives]
- **Stem**: What is the primary objective of 'contractionary' monetary policy in an overheating economy?
  - A. To decrease the reserve requirement, thereby increasing the money supply to support growth.
  - B. To sell government bonds to the public to finance an increase in government spending.
  - C. To increase interest rates, thereby reducing aggregate demand and curbing inflationary pressures. **(CORRECT)**
  - D. To lower the discount rate to encourage banks to borrow more from the central bank.
- **Expected Answer**: To increase interest rates, thereby reducing aggregate demand and curbing inflationary pressures.
- **Explanation**: Contractionary policy aims to reduce inflationary pressure by raising interest rates, which discourages borrowing and investment. The other options describe expansionary policies or fiscal actions.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q5 [objective] [analysis | scenario | Topic: Monetary Policy Constraints]
- **Stem**: If a central bank is operating under a 'liquidity trap' scenario, what is the primary limitation of conventional monetary policy?
  - A. The public's demand for money becomes perfectly inelastic, preventing any change in the velocity of money.
  - B. Fiscal policy becomes completely ineffective because the government cannot borrow at lower rates.
  - C. Nominal interest rates are near zero, rendering further increases in the money supply ineffective at stimulating investment. **(CORRECT)**
  - D. Commercial banks are unwilling to lend despite having excess reserves due to extreme risk aversion.
- **Expected Answer**: Nominal interest rates are near zero, rendering further increases in the money supply ineffective at stimulating investment.
- **Explanation**: In a liquidity trap, nominal interest rates cannot fall below zero (the zero lower bound), meaning the central bank cannot further lower borrowing costs to stimulate the economy. The other options either describe credit crunches or misinterpret the nature of the liquidity trap.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q6 [objective] [comprehension | process | Topic: Monetary Policy Tools]
- **Stem**: When the central bank engages in open market operations to purchase government securities, what is the primary immediate effect on the banking system's liquidity?
  - A. The required reserve ratio is lowered to stimulate credit creation.
  - B. The interest on excess reserves is eliminated to incentivize lending.
  - C. The discount rate decreases to encourage interbank lending.
  - D. The monetary base increases as commercial bank reserves rise. **(CORRECT)**
- **Expected Answer**: The monetary base increases as commercial bank reserves rise.
- **Explanation**: Purchasing securities injects cash into the banking system, directly increasing commercial bank reserves held at the central bank, which expands the monetary base. The other options describe different policy tools (discount rate, reserve requirements, or interest on reserves) rather than the mechanism of open market purchases.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q7 [objective] [comprehension | conceptual | Topic: Fiscal Multipliers]
- **Stem**: How does the 'multiplier effect' influence the effectiveness of government spending during a recession?
  - A. It limits the effectiveness of fiscal policy by forcing the central bank to raise interest rates.
  - B. It ensures that the government budget remains balanced by generating additional tax revenue.
  - C. It reduces the total impact of fiscal policy by causing an immediate increase in the price level.
  - D. It amplifies the initial increase in aggregate demand through successive rounds of consumption spending. **(CORRECT)**
- **Expected Answer**: It amplifies the initial increase in aggregate demand through successive rounds of consumption spending.
- **Explanation**: The multiplier effect posits that an initial injection of government spending leads to a larger final increase in national income because the recipients of that spending consume a portion of it, creating further income for others. The other options misidentify the multiplier as a limiting factor or a budgetary tool.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q8 [objective] [analysis | comparison | Topic: Policy Implementation]
- **Stem**: Which of the following describes the 'time lag' associated with discretionary fiscal policy compared to monetary policy?
  - A. Fiscal policy typically has a longer implementation lag due to the legislative process required for budget changes. **(CORRECT)**
  - B. Monetary policy has a longer implementation lag because central banks must wait for parliamentary approval.
  - C. Fiscal policy has a shorter impact lag because government spending directly enters the circular flow of income.
  - D. Both policies have identical implementation lags because they are controlled by the same executive branch.
- **Expected Answer**: Fiscal policy typically has a longer implementation lag due to the legislative process required for budget changes.
- **Explanation**: Fiscal policy requires legislative action (budgeting, voting), which is slow, whereas monetary policy can be adjusted quickly by a central bank committee. The other options incorrectly reverse or equate these institutional realities.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-03 [PASSED | 100/100 | heuristic_based] — Multi-Section Learning Objective Coverage on 6-Section Genetics Doc
- **Requested / Generated**: 8 -> 8 | **Distractors Clean**: 8/8 | **Explanations Clean**: 5/8 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [objective] [analysis | cause_effect | Topic: DNA Structure]
- **Stem**: Why do DNA regions with higher Guanine-Cytosine (GC) content exhibit higher thermal melting temperatures (Tm) compared to Adenine-Thymine (AT) rich regions?
  - A. GC pairs form a left-handed helix that is more stable than the right-handed AT helix.
  - B. GC pairs require DNA primase to stabilize the strands during the melting process.
  - C. GC pairs are held together by three hydrogen bonds, whereas AT pairs are held by two. **(CORRECT)**
  - D. GC pairs are held together by two hydrogen bonds, whereas AT pairs are held by three.
- **Expected Answer**: GC pairs are held together by three hydrogen bonds, whereas AT pairs are held by two.
- **Explanation**: The thermal stability of DNA is directly proportional to the number of hydrogen bonds between base pairs; GC pairs possess three hydrogen bonds while AT pairs possess only two, requiring more thermal energy to disrupt the GC-rich regions.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q2 [objective] [knowledge | definition | Topic: Genetic Code and Translation]
- **Stem**: Which component or mechanism translates mature mRNA codons into polypeptide chains using tRNA anticodons?
  - A. Epistasis
  - B. Ribosomes **(CORRECT)**
  - C. Structure
  - D. Mutations
- **Expected Answer**: Ribosomes
- **Explanation**: Ribosomes is responsible for this action: Ribosomes translate mature mRNA codons into polypeptide chains using tRNA anticodons. Unlike Mutations and Epistasis, Ribosomes directly accounts for this concept within Genetic Code and Translation.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q3 [objective] [comprehension | process | Topic: Transcription and Post-Transcriptional Processing]
- **Stem**: Which event initiates the sequence of Transcription and Post-Transcriptional Processing?
  - A. Translate mature mRNA codons into polypeptide chains using tRNA anticodons
  - B. RNA polymerase transcribes a template DNA strand into pre-mRNA without requiring a primer **(CORRECT)**
  - C. Not a multiple of three shift the downstream reading frame (frameshift mutation), altering almost every subsequent amino acid
  - D. Consists of two antiparallel polynucleotide strands wound in a right-handed double helix
- **Expected Answer**: RNA polymerase transcribes a template DNA strand into pre-mRNA without requiring a primer
- **Explanation**: Transcription and Post-Transcriptional Processing begins when RNA polymerase transcribes a template DNA strand into pre-mRNA without requiring a primer. The remaining choices describe actions that occur at different stages of the sequence.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q4 [objective] [knowledge | process | Topic: Post-Transcriptional Processing]
- **Stem**: Which of the following describes the sequence of maturation modifications required for eukaryotic pre-mRNA before nuclear export?
  - A. Addition of a 5' 7-methylguanosine cap, addition of a 3' poly-A tail, and spliceosomal removal of introns. **(CORRECT)**
  - B. Addition of a 5' poly-A tail, addition of a 3' 7-methylguanosine cap, and spliceosomal removal of exons.
  - C. Addition of a 3' 7-methylguanosine cap, addition of a 5' poly-A tail, and spliceosomal removal of exons.
  - D. Addition of a 3' 7-methylguanosine cap, addition of a 5' poly-A tail, and spliceosomal removal of introns.
- **Expected Answer**: Addition of a 5' 7-methylguanosine cap, addition of a 3' poly-A tail, and spliceosomal removal of introns.
- **Explanation**: Eukaryotic pre-mRNA processing follows a specific order: a 5' cap (7-methylguanosine) is added, a 3' poly-A tail is added, and introns are removed via the spliceosome to ligate the exons.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q5 [objective] [analysis | comparison | Topic: Mutations]
- **Stem**: How does a frameshift mutation differ from a missense mutation in its effect on protein synthesis?
  - A. Frameshift mutations are always silent, while missense mutations always result in a truncated protein.
  - B. Frameshift mutations alter the reading frame for all subsequent codons, while missense mutations alter only a single amino acid codon. **(CORRECT)**
  - C. Frameshift mutations introduce a premature stop codon, while missense mutations only occur in non-coding introns.
  - D. Frameshift mutations change the wobble nucleotide, while missense mutations shift the entire downstream reading frame.
- **Expected Answer**: Frameshift mutations alter the reading frame for all subsequent codons, while missense mutations alter only a single amino acid codon.
- **Explanation**: A frameshift mutation (insertion/deletion not divisible by 3) changes the grouping of nucleotides into codons for the entire sequence downstream, whereas a missense mutation is a point mutation that changes only one specific codon.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q6 [objective] [application | process | Topic: Transcription and Post-Transcriptional Processing]
- **Stem**: In Transcription and Post-Transcriptional Processing, which stage proceeds immediately after RNA polymerase transcribes a template DNA strand into pre-mRNA without requiring a primer?
  - A. In eukaryotes, pre-mRNA undergoes three maturation modifications before nuclear export: addition of a 5' 7-methylguanosine cap, addition of a 3' poly-A tail, and spliceosomal removal of non-coding introns while ligating coding exons **(CORRECT)**
  - B. Consists of two antiparallel polynucleotide strands wound in a right-handed double helix
  - C. RNA polymerase transcribes a template DNA strand into pre-mRNA without requiring a primer
  - D. Not a multiple of three shift the downstream reading frame (frameshift mutation), altering almost every subsequent amino acid
- **Expected Answer**: In eukaryotes, pre-mRNA undergoes three maturation modifications before nuclear export: addition of a 5' 7-methylguanosine cap, addition of a 3' poly-A tail, and spliceosomal removal of non-coding introns while ligating coding exons
- **Explanation**: In the ordered pathway of Transcription and Post-Transcriptional Processing, in eukaryotes, pre-mRNA undergoes three maturation modifications before nuclear export. The remaining choices describe actions that occur at different stages of the sequence.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q7 [objective] [comprehension | comparison | Topic: Replication Mechanics]
- **Stem**: During semiconservative replication, what is the functional distinction between the leading and lagging strands?
  - A. The leading strand contains the original parental strand, while the lagging strand contains only newly synthesized material.
  - B. The leading strand requires RNA primers, while the lagging strand is synthesized without any primer intervention.
  - C. The leading strand is synthesized continuously, while the lagging strand is synthesized discontinuously via Okazaki fragments. **(CORRECT)**
  - D. The leading strand is synthesized in the 3'-to-5' direction, while the lagging strand is synthesized in the 5'-to-3' direction.
- **Expected Answer**: The leading strand is synthesized continuously, while the lagging strand is synthesized discontinuously via Okazaki fragments.
- **Explanation**: DNA polymerase III can only extend chains in the 5'-to-3' direction; therefore, the leading strand is synthesized continuously toward the replication fork, while the lagging strand must be synthesized in short, discontinuous segments known as Okazaki fragments.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q8 [objective] [knowledge | definition | Topic: DNA Structure and Complementary Base Pairing]
- **Stem**: In DNA Structure and Complementary Base Pairing, which concept is defined as consists of two antiparallel polynucleotide strands wound in a right-handed double helix?
  - A. Deoxyribonucleic acid (DNA) **(CORRECT)**
  - B. Amino Acid
  - C. Mutations Alter
  - D. Ribosomes
- **Expected Answer**: Deoxyribonucleic acid (DNA)
- **Explanation**: Deoxyribonucleic acid (DNA) is defined as consists of two antiparallel polynucleotide strands wound in a right-handed double helix. Unlike Amino Acid and Ribosomes, Deoxyribonucleic acid (DNA) directly accounts for this concept within DNA Structure and Complementary Base Pairing.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-04 [PASSED | 100/100 | heuristic_based] — Question Originality (Avoiding Verbatim Sentence Copying)
- **Requested / Generated**: 6 -> 6 | **Distractors Clean**: 6/6 | **Explanations Clean**: 4/6 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [objective] [application | process | Topic: Stage 1: Glycolysis and Pyruvate Processing]
- **Stem**: In Stage 1: Glycolysis and Pyruvate Processing, which stage proceeds immediately after **Glycolysis** occurs in the cytosol and does not require molecular oxygen?
  - A. **Glycolysis** occurs in the cytosol and does not require molecular oxygen
  - B. **Pyruvate Oxidation** takes place in the mitochondrial matrix **(CORRECT)**
  - C. Absent, anaerobic fermentation regenerates NAD+ from NADH so glycolysis can continue producing 2 net ATP per glucose
  - D. **Oxidative Phosphorylation** occurs across the inner mitochondrial membrane via the Electron Transport Chain (ETC) and chemiosmosis driven by ATP synthase
- **Expected Answer**: **Pyruvate Oxidation** takes place in the mitochondrial matrix
- **Explanation**: In the ordered pathway of Stage 1: Glycolysis and Pyruvate Processing, **Pyruvate Oxidation** takes place in the mitochondrial matrix follows immediately afterward. The remaining choices describe actions that occur at different stages of the sequence.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q2 [objective] [application | problem_solving | Topic: Stage 3 & 4: Citric Acid Cycle and Oxidative Phosphorylation]
- **Stem**: In Stage 3 & 4: Citric Acid Cycle and Oxidative Phosphorylation, which quantitative value accurately completes this relationship: "Citric Acid Cycle features Cellular Location: Mitochondrial matrix; Net ATP Yield per Glucose: _____; Reduced Electron Carriers: 6 NADH, 2 FADH₂"?
  - A. 28 ATP
  - B. 0 ATP
  - C. 2 ATP **(CORRECT)**
  - D. 4 ATP
- **Expected Answer**: 2 ATP
- **Explanation**: The source establishes the quantitative value 2 ATP for this relationship (Citric Acid Cycle features Cellular Location: Mitochondrial matrix; Net ATP Yield per Glucose: 2 ATP; Reduced Electron Carriers: 6 NADH, 2 FADH₂). This holds because Stage 3 & 4: Citric Acid Cycle and Oxidative Phosphorylation establishes that specific relationship, whereas the incorrect options describe distinct mechanisms.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q3 [objective] [comprehension | application | Topic: Stage 1: Glycolysis and Pyruvate Processing]
- **Stem**: In Stage 1: Glycolysis and Pyruvate Processing, which statement accurately describes Exponentiation Operator (**) (Glycolysis** occurs)?
  - A. **Glycolysis** occurs in the cytosol and does not require molecular oxygen **(CORRECT)**
  - B. **Pyruvate Oxidation** takes place in the mitochondrial matrix
  - C. **Oxidative Phosphorylation** occurs across the inner mitochondrial membrane via the Electron Transport Chain (ETC) and chemiosmosis driven by ATP synthase
  - D. Absent, anaerobic fermentation regenerates NAD+ from NADH so glycolysis can continue producing 2 net ATP per glucose
- **Expected Answer**: **Glycolysis** occurs in the cytosol and does not require molecular oxygen
- **Explanation**: Exponentiation Operator (**) operates in this way because **Glycolysis** occurs in the cytosol and does not require molecular oxygen, whereas the other choices describe distinct behaviors.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q4 [objective] [comprehension | conceptual | Topic: Oxidative Phosphorylation]
- **Stem**: Which statement accurately describes the metabolic role of oxygen during aerobic cellular respiration?
  - A. Oxygen acts as the primary electron donor to initiate the Citric Acid Cycle.
  - B. Oxygen is required to convert pyruvate into Acetyl-CoA in the mitochondrial matrix.
  - C. Oxygen serves as the terminal electron acceptor in the electron transport chain. **(CORRECT)**
  - D. Oxygen is consumed during glycolysis to facilitate the splitting of glucose.
- **Expected Answer**: Oxygen serves as the terminal electron acceptor in the electron transport chain.
- **Explanation**: Oxygen acts as the terminal electron acceptor in the electron transport chain, combining with electrons and protons to form water. It is not involved in glycolysis or pyruvate oxidation.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q5 [objective] [analysis | cause_effect | Topic: Fermentation vs Aerobic Respiration]
- **Stem**: What is the primary metabolic purpose of fermentation in the absence of oxygen?
  - A. To facilitate the transport of pyruvate into the mitochondrial matrix.
  - B. To oxidize glucose completely into carbon dioxide and water.
  - C. To regenerate NAD+ from NADH so that glycolysis can continue. **(CORRECT)**
  - D. To increase the net ATP yield per glucose molecule beyond 32 ATP.
- **Expected Answer**: To regenerate NAD+ from NADH so that glycolysis can continue.
- **Explanation**: The text states that when oxygen is absent, fermentation regenerates NAD+ from NADH, allowing glycolysis to continue producing its net 2 ATP per glucose.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q6 [objective] [knowledge | process | Topic: Citric Acid Cycle]
- **Stem**: Which set of molecules represents the total output of the Citric Acid Cycle per single molecule of glucose?
  - A. 4 ATP, 2 NADH, 6 FADH2, and 2 CO2
  - B. 6 ATP, 2 NADH, 4 FADH2, and 2 CO2
  - C. 2 ATP, 6 NADH, 2 FADH2, and 4 CO2 **(CORRECT)**
  - D. 2 ATP, 2 NADH, 2 FADH2, and 6 CO2
- **Expected Answer**: 2 ATP, 6 NADH, 2 FADH2, and 4 CO2
- **Explanation**: The text explicitly lists the output of the Citric Acid Cycle per glucose molecule (two turns) as 2 ATP (or GTP), 6 NADH, 2 FADH2, and 4 CO2.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-05 [PASSED | 100/100 | automatically_verified] — Quantitative Physics Calculation & Reasoning Assessment
- **Requested / Generated**: 6 -> 6 | **Distractors Clean**: 6/6 | **Explanations Clean**: 4/6 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [objective] [application | problem_solving | Topic: Linear Circuits and Ohm's Law]
- **Stem**: Which formal expression mathematically models Linear Circuits and Ohm's Law?
  - A. R_eq = 1 / R1 + 1 / R2
  - B. KE = 0.5 * m * v² (measured in Joules)
  - C. V = I * R **(CORRECT)**
  - D. R = V² / R
- **Expected Answer**: V = I * R
- **Explanation**: Linear Circuits and Ohm's Law is formally expressed as V = I * R. The alternative choices misrepresent the mathematical scaling, exponent, or operator relationship.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q2 [objective] [comprehension | conceptual | Topic: Series Circuits]
- **Stem**: In a series circuit containing two resistors, R1 and R2, which statement accurately describes the electrical behavior of the system?
  - A. The voltage across R1 is always identical to the voltage across R2.
  - B. The total equivalent resistance is calculated as the reciprocal sum of the individual resistances.
  - C. The current flowing through R1 is identical to the current flowing through R2. **(CORRECT)**
  - D. The current flowing through R1 is different from the current flowing through R2.
- **Expected Answer**: The current flowing through R1 is identical to the current flowing through R2.
- **Explanation**: In a series circuit, the current is constant throughout all elements. The reciprocal sum formula applies only to parallel circuits, and voltage is only identical across branches in parallel circuits, not series resistors.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q3 [objective] [knowledge | definition | Topic: Parallel Circuits]
- **Stem**: Which condition must be met for the reciprocal equivalent resistance formula (1 / R_eq = 1 / R1 + 1 / R2) to be valid?
  - A. The resistors must be arranged in a series configuration.
  - B. The current must be identical through both resistors.
  - C. The voltage across the resistors must be zero.
  - D. The resistors must be arranged in a parallel configuration. **(CORRECT)**
- **Expected Answer**: The resistors must be arranged in a parallel configuration.
- **Explanation**: The reciprocal sum formula is the defining characteristic of equivalent resistance in parallel circuits. Series circuits use the additive formula (R1 + R2), and identical current is a property of series, not parallel, circuits.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q4 [objective] [analysis | cause_effect | Topic: Electrical Power]
- **Stem**: How does the power dissipation of a resistor change if the voltage across it is doubled while the resistance remains constant?
  - A. The power dissipation increases by a factor of four. **(CORRECT)**
  - B. The power dissipation decreases by a factor of four.
  - C. The power dissipation remains unchanged.
  - D. The power dissipation increases by a factor of two.
- **Expected Answer**: The power dissipation increases by a factor of four.
- **Explanation**: Power is defined as P = V^2 / R. If voltage V is doubled (2V), the new power becomes (2V)^2 / R = 4V^2 / R, which is four times the original power. Linear or inverse relationships are incorrect based on the squared voltage term.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q5 [objective] [application | problem_solving | Topic: Work-Energy Theorem]
- **Stem**: If a 4 kg block is accelerated from rest to a final speed of 5 m/s, what is the net mechanical work performed on the block according to the Work-Energy Theorem?
  - A. 25 Joules
  - B. 100 Joules
  - C. 200 Joules
  - D. 50 Joules **(CORRECT)**
- **Expected Answer**: 50 Joules
- **Explanation**: The Work-Energy Theorem states that net work equals the change in kinetic energy. Since the block starts from rest (KE_initial = 0), the work equals the final kinetic energy: 0.5 * 4 kg * (5 m/s)^2 = 50 J. Other values fail to account for the correct mass and velocity squared relationship.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q6 [objective] [application | problem_solving | Topic: Translational Kinetic Energy and Work-Energy Theorem]
- **Stem**: Which formal expression mathematically models Kinetic Energy?
  - A. KE = 0.5 * m * v² (measured in Joules) **(CORRECT)**
  - B. V = I * R
  - C. R_eq = 1 / R1 + 1 / R2
  - D. R = V² / R
- **Expected Answer**: KE = 0.5 * m * v² (measured in Joules)
- **Explanation**: Kinetic Energy is formally expressed as KE = 0.5 * m * v² (measured in Joules). The alternative choices misrepresent the mathematical scaling, exponent, or operator relationship.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-06 [PASSED | 100/100 | heuristic_based] — Difficulty Level Calibration (Easy vs Advanced Cognitive Profile)
- **Requested / Generated**: 6 -> 6 | **Distractors Clean**: 6/6 | **Explanations Clean**: 6/6 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [objective] [analysis | classification | Topic: Synaptic Transmission Classifications]
- **Stem**: All of the following belong to Synapses EXCEPT which one?
  - A. Resting membrane potential **(CORRECT)**
  - B. Electrical Synapses
  - C. Two structural
  - D. Functional types: Chemical Synapses
- **Expected Answer**: Resting membrane potential
- **Explanation**: Two structural, Functional types: Chemical Synapses, Electrical Synapses belong to Synapses, whereas Resting membrane potential does not belong to this group. Unlike Two structural and Functional types: Chemical Synapses, Resting membrane potential directly accounts for this concept within Synaptic Transmission Classifications.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q2 [objective] [analysis | conceptual | Topic: Action Potential Kinetics]
- **Stem**: Which mechanism is responsible for the relative refractory period observed during the action potential?
  - A. The immediate activation of the sodium-potassium ATPase pump to restore ionic balance.
  - B. The rapid closure of voltage-gated potassium channels immediately following the depolarization phase.
  - C. The complete inactivation of voltage-gated sodium channels preventing any further depolarization.
  - D. The delayed closure of voltage-gated potassium channels causing membrane hyperpolarization. **(CORRECT)**
- **Expected Answer**: The delayed closure of voltage-gated potassium channels causing membrane hyperpolarization.
- **Explanation**: The relative refractory period occurs during hyperpolarization (undershoot) because delayed Kv channel closure pulls the potential to -80 mV, requiring a stronger stimulus to reach threshold. Option 0 is incorrect because it describes the absolute refractory state; Option 1 is incorrect because Kv channels are open, not closed; Option 3 is incorrect because the pump is not the primary driver of the undershoot.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q3 [objective] [comprehension | conceptual | Topic: Neuronal Membrane Architecture and Resting Potential]
- **Stem**: Which statement best explains the underlying concept of Resting membrane potential?
  - A. Nav channels undergo fast ball-and-chain inactivation while delayed voltage-gated potassium channels (Kv) open, allowing K+ efflux that restores negative intracellular voltage
  - B. Voltage-gated sodium channels (Nav) open rapidly once membrane voltage crosses -55 mV, causing inward Na+ influx that drives membrane potential toward +30 mV
  - C. The soma (metabolic cell body), dendrites (branched receiving processes), and the axon (efferent cable conducting action potentials)
  - D. The steady transmembrane electrical potential difference across an unstimulated neuron's plasma membrane, averaging -70 mV relative to the extracellular fluid **(CORRECT)**
- **Expected Answer**: The steady transmembrane electrical potential difference across an unstimulated neuron's plasma membrane, averaging -70 mV relative to the extracellular fluid
- **Explanation**: By definition, Resting membrane potential refers to the steady transmembrane electrical potential difference across an unstimulated neuron's plasma membrane, averaging -70 mV relative to the extracellular fluid. This holds because Neuronal Membrane Architecture and Resting Potential establishes that specific relationship, whereas the incorrect options describe distinct mechanisms.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q4 [objective] [comprehension | conceptual | Topic: Action Potential Stages and Ion Channel Kinetics]
- **Stem**: What best characterizes Depolarization Phase within Action Potential Stages and Ion Channel Kinetics?
  - A. Nav channels undergo fast ball-and-chain inactivation while delayed voltage-gated potassium channels (Kv) open, allowing K+ efflux that restores negative intracellular voltage
  - B. Delayed closure of Kv channels briefly carries membrane potential to -80 mV, creating a relative refractory period during which only suprathreshold stimuli can trigger firing
  - C. The steady transmembrane electrical potential difference across an unstimulated neuron's plasma membrane, averaging -70 mV relative to the extracellular fluid
  - D. Voltage-gated sodium channels (Nav) open rapidly once membrane voltage crosses -55 mV, causing inward Na+ influx that drives membrane potential toward +30 mV **(CORRECT)**
- **Expected Answer**: Voltage-gated sodium channels (Nav) open rapidly once membrane voltage crosses -55 mV, causing inward Na+ influx that drives membrane potential toward +30 mV
- **Explanation**: By definition, Depolarization Phase refers to voltage-gated sodium channels (Nav) open rapidly once membrane voltage crosses -55 mV, causing inward Na+ influx that drives membrane potential toward +30 mV. This holds because Action Potential Stages and Ion Channel Kinetics establishes that specific relationship, whereas the incorrect options describe distinct mechanisms.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q5 [objective] [application | comparison | Topic: Synaptic Transmission]
- **Stem**: What is a distinct functional advantage of electrical synapses compared to chemical synapses?
  - A. The capacity for bidirectional current flow and near-zero synaptic latency. **(CORRECT)**
  - B. The integration of complex excitatory and inhibitory synaptic inputs.
  - C. The presence of synaptic plasticity for long-term signal modification.
  - D. The ability to facilitate signal amplification through neurotransmitter release.
- **Expected Answer**: The capacity for bidirectional current flow and near-zero synaptic latency.
- **Explanation**: Electrical synapses allow bidirectional flow and have latency under 0.2 ms, unlike chemical synapses which are unidirectional and have a 0.5-2.0 ms delay. Options 0, 2, and 3 describe advantages specific to chemical synapses, not electrical ones.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q6 [objective] [comprehension | cause_effect | Topic: Neuronal Membrane Architecture]
- **Stem**: How does the sodium-potassium ATPase pump contribute to the maintenance of the resting membrane potential?
  - A. It consumes two ATP molecules to transport four sodium ions out of the cell.
  - B. It facilitates passive diffusion of ions to reach a steady state of zero millivolts.
  - C. It exports three sodium ions and imports two potassium ions to establish an electrochemical gradient. **(CORRECT)**
  - D. It imports three sodium ions and exports two potassium ions to maintain electrical neutrality.
- **Expected Answer**: It exports three sodium ions and imports two potassium ions to establish an electrochemical gradient.
- **Explanation**: The pump actively maintains the resting potential by exporting 3 Na+ and importing 2 K+ against their gradients, consuming 1 ATP per cycle. Option 0 is incorrect because the ion directions are reversed; Option 2 is incorrect because the pump is active, not passive; Option 3 is incorrect because the stoichiometry and energy consumption are wrong.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-07 [PASSED | 100/100 | heuristic_based] — Distractor Plausibility, Structural Balance & Anti-Boilerplate Check
- **Requested / Generated**: 6 -> 6 | **Distractors Clean**: 6/6 | **Explanations Clean**: 4/6 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [objective] [application | application | Topic: Quicksort and Randomized Partitioning]
- **Stem**: Which concrete scenario best exemplifies Quicksort and Randomized Partitioning?
  - A. Disadvantages of Quicksort include O(N²) worst-case quadratic time complexity on adversarial sorted inputs when deterministic first-element pivot choice is used, as well as instability by default
  - B. Advantages of Merge Sort include guaranteed O(N log N) worst-case runtime, full stability on equal keys, and natural suitability for sequential external disk sorting
  - C. Disadvantages of Merge Sort include requiring O(N) auxiliary array space during merging and slightly higher constant-factor overhead than in-place quicksort on small caches
  - D. Advantages of Quicksort include tight in-place O(log N) expected stack space, cache-friendly sequential memory scans, and fastest average constant factors in practice **(CORRECT)**
- **Expected Answer**: Advantages of Quicksort include tight in-place O(log N) expected stack space, cache-friendly sequential memory scans, and fastest average constant factors in practice
- **Explanation**: Because advantages of Quicksort include tight in-place O(log N) expected stack space, cache-friendly sequential memory scans, and fastest average constant factors in practice demonstrates the mechanism of Quicksort and Randomized Partitioning in practice, it.
- **Audit Flags**: `explanation:tautological_low_novel_information:2`

#### Q2 [objective] [comprehension | conceptual | Topic: Merge Sort and Divide-and-Conquer Strategy]
- **Stem**: Within Merge Sort and Divide-and-Conquer Strategy, which description accurately characterizes Time complexity of Merge Sort?
  - A. Include requiring O(N) auxiliary array space during merging and slightly higher constant-factor overhead than in-place quicksort on small caches
  - B. Include tight in-place O(log N) expected stack space, cache-friendly sequential memory scans, and fastest average constant factors in practice
  - C. Theta(N log N) in the best, average, and worst cases **(CORRECT)**
  - D. Include guaranteed O(N log N) worst-case runtime, full stability on equal keys, and natural suitability for sequential external disk sorting
- **Expected Answer**: Theta(N log N) in the best, average, and worst cases
- **Explanation**: Time complexity of Merge Sort is theta(N log N) in the best, average, and worst cases. This holds because Merge Sort and Divide-and-Conquer Strategy establishes that specific relationship, whereas the incorrect options describe distinct mechanisms.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q3 [objective] [analysis | comparison | Topic: Comparison of Sorting Algorithms]
- **Stem**: When comparing the auxiliary space requirements of Merge Sort and Insertion Sort, which statement accurately reflects their memory usage?
  - A. Merge Sort requires O(N log N) auxiliary space, whereas Insertion Sort requires O(log N) auxiliary space.
  - B. Merge Sort requires O(1) auxiliary space, whereas Insertion Sort requires O(N) auxiliary space.
  - C. Merge Sort requires O(log N) auxiliary space, whereas Insertion Sort requires O(N) auxiliary space.
  - D. Merge Sort requires O(N) auxiliary space, whereas Insertion Sort requires O(1) auxiliary space. **(CORRECT)**
- **Expected Answer**: Merge Sort requires O(N) auxiliary space, whereas Insertion Sort requires O(1) auxiliary space.
- **Explanation**: According to the comparison table, Merge Sort is characterized by O(N) auxiliary space due to the merge process, while Insertion Sort operates in-place with O(1) auxiliary space. Other options misidentify the complexity classes provided in the document.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q4 [objective] [comprehension | conceptual | Topic: Quicksort and Randomized Partitioning]
- **Stem**: Which characteristic accurately applies to Quicksort and Randomized Partitioning?
  - A. Advantages of Quicksort include tight in-place O(log N) expected stack space, cache-friendly sequential memory scans, and fastest average constant factors in practice
  - B. Disadvantages of Merge Sort include requiring O(N) auxiliary array space during merging and slightly higher constant-factor overhead than in-place quicksort on small caches
  - C. Advantages of Merge Sort include guaranteed O(N log N) worst-case runtime, full stability on equal keys, and natural suitability for sequential external disk sorting
  - D. Disadvantages of Quicksort include O(N²) worst-case quadratic time complexity on adversarial sorted inputs when deterministic first-element pivot choice is used, as well as instability by default **(CORRECT)**
- **Expected Answer**: Disadvantages of Quicksort include O(N²) worst-case quadratic time complexity on adversarial sorted inputs when deterministic first-element pivot choice is used, as well as instability by default
- **Explanation**: Quicksort and Randomized Partitioning is characterized by disadvantages of Quicksort include O(N²) worst-case quadratic time complexity on adversarial sorted inputs when deterministic first-element pivot choice is used, as well as instability by default. The alternative descriptions refer to distinct features elsewhere in Quicksort and Randomized Partitioning rather than Quicksort and Randomized Partitioning.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q5 [objective] [analysis | cause_effect | Topic: Quicksort Partitioning]
- **Stem**: What is the primary cause of Quicksort exhibiting O(N^2) worst-case time complexity when using a deterministic first-element pivot?
  - A. The requirement to maintain stability during the partition phase.
  - B. Adversarial sorted inputs that prevent effective partitioning. **(CORRECT)**
  - C. Excessive auxiliary space usage exceeding O(log N).
  - D. The overhead associated with recursive calls on small arrays.
- **Expected Answer**: Adversarial sorted inputs that prevent effective partitioning.
- **Explanation**: The text identifies that Quicksort's O(N^2) worst-case complexity occurs on adversarial sorted inputs when a deterministic first-element pivot is chosen. Other options are irrelevant to the cause of the quadratic runtime or misrepresent the algorithm's properties.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q6 [objective] [comprehension | conceptual | Topic: Merge Sort Strategy]
- **Stem**: Which specific attribute of Merge Sort makes it particularly advantageous for processing data stored on external disks?
  - A. Its inherent lack of stability during the merging process.
  - B. Its capacity to achieve O(N^2) worst-case time complexity.
  - C. Its ability to perform sorting with O(1) auxiliary space.
  - D. Its natural suitability for sequential external disk sorting. **(CORRECT)**
- **Expected Answer**: Its natural suitability for sequential external disk sorting.
- **Explanation**: The document explicitly states that Merge Sort is advantageous due to its natural suitability for sequential external disk sorting. The other options are either factually incorrect (O(1) space, O(N^2) worst-case) or contradict the document (Merge Sort is stable).
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-08 [PASSED | 100/100 | automatically_verified] — Single Defensible Answer Key & Explanation Consistency Check
- **Requested / Generated**: 5 -> 5 | **Distractors Clean**: 5/5 | **Explanations Clean**: 4/5 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [objective] [comprehension | process | Topic: Steady-State Kinetics]
- **Stem**: What is the clinical significance of the 4 to 5 elimination half-life rule in pharmacokinetics?
  - A. It determines the time required to reach steady-state plasma concentration **(CORRECT)**
  - B. It defines the total volume of distribution for a specific drug
  - C. It calculates the exact fraction of the dose that undergoes first-pass metabolism
  - D. It establishes the maximum dose allowed for intravenous administration
- **Expected Answer**: It determines the time required to reach steady-state plasma concentration
- **Explanation**: The document states that repeated dosing at fixed intervals reaches steady-state plasma concentration after approximately 4 to 5 elimination half-lives.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q2 [objective] [application | problem_solving | Topic: Pharmacokinetic Calculations]
- **Stem**: Which variable is required to calculate the elimination half-life using the provided pharmacokinetic formula?
  - A. The time taken to reach 100% bioavailability
  - B. The initial dose administered orally
  - C. The percentage of gut absorption
  - D. The apparent volume of distribution **(CORRECT)**
- **Expected Answer**: The apparent volume of distribution
- **Explanation**: The formula t_1/2 = (0.693 * Vd) / CL requires the apparent volume of distribution (Vd) and systemic clearance (CL). The other options are related to absorption or bioavailability, not the half-life calculation.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q3 [objective] [analysis | analytical | Topic: Clearance and Half-Life]
- **Stem**: How does an increase in systemic clearance (CL) affect the elimination half-life of a drug, assuming volume of distribution (Vd) remains constant?
  - A. The elimination half-life decreases **(CORRECT)**
  - B. The elimination half-life reaches steady-state faster
  - C. The elimination half-life remains unchanged
  - D. The elimination half-life increases
- **Expected Answer**: The elimination half-life decreases
- **Explanation**: Based on the formula t_1/2 = (0.693 * Vd) / CL, clearance is in the denominator. Therefore, an increase in CL results in a smaller t_1/2 value.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q4 [objective] [knowledge | definition | Topic: Elimination Half-Life]
- **Stem**: If a drug follows first-order elimination kinetics, what does the plasma elimination half-life represent?
  - A. The time interval required for the plasma concentration to reduce by 50 percent **(CORRECT)**
  - B. The duration needed for the drug to reach a steady-state plasma concentration
  - C. The fraction of the administered dose that reaches systemic circulation
  - D. The total volume of distribution divided by the systemic clearance rate
- **Expected Answer**: The time interval required for the plasma concentration to reduce by 50 percent
- **Explanation**: The document defines plasma elimination half-life specifically as the time required for plasma drug concentration to decrease by 50 percent during first-order elimination.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q5 [objective] [comprehension | cause_effect | Topic: Bioavailability and Administration]
- **Stem**: Which factor primarily accounts for the difference in bioavailability between intravenous and oral drug administration?
  - A. The necessity of reaching steady-state concentration via repeated dosing
  - B. The variation in systemic arterial circulation volume between patients
  - C. The difference in elimination half-life during first-order kinetics
  - D. The requirement for hepatic first-pass metabolism in oral administration **(CORRECT)**
- **Expected Answer**: The requirement for hepatic first-pass metabolism in oral administration
- **Explanation**: Intravenous administration achieves 100% bioavailability (F=1.0) because it bypasses the gut and liver, whereas oral drugs are subject to incomplete gut absorption and hepatic first-pass metabolism, which reduces the fraction reaching systemic circulation.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-09 [PASSED | 96/100 | rubric_based] — Meaningful Rationale Explanations (Non-Tautological Why)
- **Requested / Generated**: 6 -> 6 | **Distractors Clean**: 6/6 | **Explanations Clean**: 5/6 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [objective] [analysis | cause_effect | Topic: Monopoly Pricing Elasticity]
- **Stem**: Why does a profit-maximizing monopolist avoid operating on the inelastic portion (|Ed| < 1) of its demand curve?
  - A. The firm lacks the pricing power necessary to influence quantity demanded in the inelastic range.
  - B. The firm would face zero economic profit due to the high number of competitors in the market.
  - C. Marginal revenue is positive, but total costs exceed total revenue at these output levels.
  - D. Marginal revenue is negative, meaning total revenue would increase by reducing production and raising prices. **(CORRECT)**
- **Expected Answer**: Marginal revenue is negative, meaning total revenue would increase by reducing production and raising prices.
- **Explanation**: In the inelastic region, marginal revenue is negative (MR = P * (1 + 1/Ed)). By raising prices, the monopolist increases revenue while simultaneously lowering production costs, thereby increasing profit.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q2 [objective] [application | analytical | Topic: Demand Elasticity Revenue]
- **Stem**: If a firm observes that its price elasticity of demand (|Ed|) is 2.5, how will a price increase affect the firm's total revenue?
  - A. Total revenue will remain unchanged because the percentage change in price equals the percentage change in quantity.
  - B. Total revenue will increase because the firm is operating in the inelastic portion of its demand curve.
  - C. Total revenue will decrease because the quantity demanded falls by a larger percentage than the price increase. **(CORRECT)**
  - D. Total revenue will increase because the price increase outweighs the reduction in quantity demanded.
- **Expected Answer**: Total revenue will decrease because the quantity demanded falls by a larger percentage than the price increase.
- **Explanation**: When |Ed| > 1, demand is elastic, meaning quantity demanded is highly responsive to price changes. A price increase in an elastic region causes a more than proportional decrease in quantity demanded, leading to a net decline in total revenue.
- **Audit Flags**: `explanation:internally_contradictory_reasoning`

#### Q3 [objective] [knowledge | definition | Topic: Production Costs and Short-Run Supply]
- **Stem**: In Production Costs and Short-Run Supply, which concept is defined as the incremental cost of producing one additional unit: MC = dTC / dQ?
  - A. Percentage Change
  - B. Price Elasticity
  - C. Marginal Cost (MC) **(CORRECT)**
  - D. Competition Features
- **Expected Answer**: Marginal Cost (MC)
- **Explanation**: Marginal Cost (MC) is defined as the incremental cost of producing one additional unit: MC = dTC / dQ. Unlike Percentage Change and Competition Features, Marginal Cost (MC) directly accounts for this concept within Production Costs and Short-Run Supply.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q4 [objective] [comprehension | comparison | Topic: Market Structure Comparison]
- **Stem**: Based on the Market Structures Overview, which characteristic distinguishes Monopolistic Competition from Perfect Competition?
  - A. The existence of positive long-run economic profit in Monopolistic Competition compared to zero in Perfect Competition.
  - B. The degree of pricing power, which is high in Monopolistic Competition and zero in Perfect Competition.
  - C. The presence of product differentiation in Monopolistic Competition versus identical products in Perfect Competition. **(CORRECT)**
  - D. The number of firms, which is restricted to a few dominant players in Monopolistic Competition.
- **Expected Answer**: The presence of product differentiation in Monopolistic Competition versus identical products in Perfect Competition.
- **Explanation**: According to the table, Perfect Competition features identical (homogeneous) products, whereas Monopolistic Competition features differentiated products. Both structures result in zero long-run economic profit.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q5 [objective] [comprehension | analytical | Topic: Market Structures Overview]
- **Stem**: In the Market Structures Overview table, what is the Pricing Power corresponding to Perfect Competition?
  - A. Slight
  - B. High (price maker)
  - C. High strategic interdependence
  - D. Price taker (Zero) **(CORRECT)**
- **Expected Answer**: Price taker (Zero)
- **Explanation**: Market Structures Overview directly maps Perfect Competition to "Price taker (Zero)" for Pricing Power, whereas the remaining choices belong to contrasting rows or criteria.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q6 [objective] [comprehension | analytical | Topic: Market Structures Overview]
- **Stem**: In the Market Structures Overview table, what is the Long-Run Economic Profit corresponding to Oligopoly?
  - A. Positive possible
  - B. Possible if barriers persist **(CORRECT)**
  - C. Homogeneous or differentiated
  - D. High strategic interdependence
- **Expected Answer**: Possible if barriers persist
- **Explanation**: Market Structures Overview directly maps Oligopoly to "Possible if barriers persist" for Long-Run Economic Profit, whereas the remaining choices belong to contrasting rows or criteria.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-10 [PASSED | 100/100 | automatically_verified] — Low-Redundancy 15-Question Exam Without Near-Duplicate Stems
- **Requested / Generated**: 15 -> 15 | **Distractors Clean**: 15/15 | **Explanations Clean**: 9/15 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [objective] [analysis | analytical | Topic: Phosphorus Cycle and Eutrophication Dynamics]
- **Stem**: Suppose the step where in freshwater lakes, phosphorus frequently serves as the primary limiting nutrient for phytoplankton growth is blocked during 5. Phosphorus Cycle and Eutrophication Dynamics. Which downstream event would be directly prevented from occurring next?
  - A. Advantages of constructed riparian wetlands include intercepting dissolved phosphate and nitrate before tributary discharge **(CORRECT)**
  - B. Deforestation lowers watershed transpiration, increases peak storm hydrograph discharge, and accelerates topsoil erosion across steep catchments
  - C. Assimilation: Plant roots absorb ammonium (NH₄+) and nitrate (NO3-) to synthesize amino acids, proteins, and nucleic acids
  - D. In freshwater lakes, phosphorus frequently serves as the primary limiting nutrient for phytoplankton growth
- **Expected Answer**: Advantages of constructed riparian wetlands include intercepting dissolved phosphate and nitrate before tributary discharge
- **Explanation**: Because stage 3 (advantages of constructed riparian wetlands include intercepting dissolved phosphate and nitrate before tributary discharge) depends directly on completion of the preceding stage, blocking it halts this step next. The remaining choices describe actions that occur at different stages of the sequence.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q2 [objective] [application | scenario | Topic: Restoration Monitoring]
- **Stem**: Which scenario best illustrates the concept of hysteresis in ecosystem restoration?
  - A. A forest recovers faster after windthrow than it does after glacial retreat.
  - B. A lake remains in a turbid state even after phosphorus loading is reduced below the original tipping point. **(CORRECT)**
  - C. A species shifts its foraging timing to avoid competition with a sympatric species.
  - D. A population grows logistically until it reaches its environmental carrying capacity.
- **Expected Answer**: A lake remains in a turbid state even after phosphorus loading is reduced below the original tipping point.
- **Explanation**: Hysteresis refers to the phenomenon where an ecosystem does not return to its original state immediately upon the reversal of the stressor. Option 1 describes succession rates; Option 2 describes logistic growth; Option 3 describes character displacement.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q3 [objective] [comprehension | conceptual | Topic: Island Biogeography and Conservation Corridor Design]
- **Stem**: Which characteristic accurately applies to 9. Island Biogeography and Conservation Corridor Design?
  - A. Advantages of constructed riparian wetlands include intercepting dissolved phosphate and nitrate before tributary discharge
  - B. Plant roots absorb ammonium (NH₄+) and nitrate (NO3-) to synthesize amino acids, proteins, and nucleic acids
  - C. Lowers watershed transpiration, increases peak storm hydrograph discharge, and accelerates topsoil erosion across steep catchments
  - D. Advantages of wildlife corridors include rescuing inbreeding-depressed populations and permitting climate-tracking range shifts **(CORRECT)**
- **Expected Answer**: Advantages of wildlife corridors include rescuing inbreeding-depressed populations and permitting climate-tracking range shifts
- **Explanation**: Island Biogeography and Conservation Corridor Design is characterized by advantages of wildlife corridors include rescuing inbreeding-depressed populations and permitting climate-tracking range shifts. The alternative descriptions refer to distinct features elsewhere in Island Biogeography and Conservation Corridor Design rather than 9. Island Biogeography and Conservation Corridor Design.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q4 [objective] [knowledge | definition | Topic: Nitrogen Cycle Transformations]
- **Stem**: What is the primary function of the nitrogenase enzyme complex in the nitrogen cycle?
  - A. It reduces nitrate into gaseous N2 and nitrous oxide.
  - B. It converts atmospheric dinitrogen into ammonia. **(CORRECT)**
  - C. It oxidizes ammonia to nitrate in aerobic soil conditions.
  - D. It mineralizes organic nitrogen from detritus into ammonium.
- **Expected Answer**: It converts atmospheric dinitrogen into ammonia.
- **Explanation**: Nitrogenase is the enzyme used by diazotrophic bacteria to fix atmospheric N2 into NH3. Option 0 describes nitrification; Option 1 describes ammonification; Option 3 describes denitrification.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q5 [objective] [analysis | scenario | Topic: Hydrological Cycle and Watershed Fluxes]
- **Stem**: Suppose Deforestation becomes non-functional or inhibited in Hydrological Cycle and Watershed Fluxes. Which consequence would most directly follow?
  - A. Impaired ability to advantage of constructed riparian wetlands include intercepting dissolved phosphate and nitrate before tributary discharge
  - B. Impaired ability to plant roots absorb ammonium (NH₄+) and nitrate (NO3-) to synthesize amino acids, proteins, and nucleic acids
  - C. Impaired ability to anaerobic Pseudomonas bacteria reduce nitrate back into gaseous N₂ and nitrous oxide (N2O), closing the atmospheric cycle
  - D. Impaired ability to lower watershed transpiration, increases peak storm hydrograph discharge, and accelerates topsoil erosion across steep catchments **(CORRECT)**
- **Expected Answer**: Impaired ability to lower watershed transpiration, increases peak storm hydrograph discharge, and accelerates topsoil erosion across steep catchments
- **Explanation**: Because Deforestation normally lowers watershed transpiration, increases peak storm hydrograph discharge, and accelerates topsoil erosion across steep catchments, inhibiting it directly disrupts this function.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q6 [objective] [knowledge | definition | Topic: Energy Flow and Trophic Architecture in Ecosystems]
- **Stem**: In Energy Flow and Trophic Architecture in Ecosystems, which concept is defined as measures total photosynthetic carbon fixation per unit area and time, whereas net primary productivity (NPP) equals GPP minus autotrophic respiration (NPP = GPP - R_a)?
  - A. Nitrogen Fixation
  - B. Ammonification
  - C. Denitrification
  - D. Gross primary productivity (GPP) **(CORRECT)**
- **Expected Answer**: Gross primary productivity (GPP)
- **Explanation**: Gross primary productivity (GPP) is defined as measures total photosynthetic carbon fixation per unit area and time, whereas net primary productivity (NPP) equals GPP minus autotrophic respiration (NPP = GPP - R_a). Unlike Nitrogen Fixation and Denitrification, Gross primary productivity (GPP) directly accounts for this concept within Energy Flow and Trophic Architecture in Ecosystems.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q7 [objective] [application | process | Topic: Carbon Cycle and Oceanic Carbonate Buffering]
- **Stem**: In 3. Carbon Cycle and Oceanic Carbonate Buffering, which stage proceeds immediately after atmospheric carbon dioxide (CO2) exchanges dynamically with terrestrial biomass through photosynthesis and cellular respiration, and with surface oceans through air-sea gas diffusion?
  - A. Nitrogen Fixation: Diazotrophic bacteria such as Rhizobium convert inert atmospheric dinitrogen (N2) into ammonia (NH3) using the oxygen-sensitive nitrogenase enzyme complex
  - B. Nitrification: Chemoautotrophic bacteria oxidize ammonia sequentially to nitrite (NO2-) via Nitrosomonas and then to nitrate (NO3-) via Nitrobacter under aerobic soil conditions
  - C. Dissolved oceanic CO₂ reacts with water to form carbonic acid (H2CO3), which dissociates sequentially into bicarbonate (HCO3-) and carbonate (CO₃²⁻) ions **(CORRECT)**
  - D. Atmospheric carbon dioxide (CO2) exchanges dynamically with terrestrial biomass through photosynthesis and cellular respiration, and with surface oceans through air-sea gas diffusion
- **Expected Answer**: Dissolved oceanic CO₂ reacts with water to form carbonic acid (H2CO3), which dissociates sequentially into bicarbonate (HCO3-) and carbonate (CO₃²⁻) ions
- **Explanation**: In the ordered pathway of 3. Carbon Cycle and Oceanic Carbonate Buffering, dissolved oceanic CO₂ reacts with water to form carbonic acid (H2CO3), which dissociates sequentially into bicarbonate (HCO3-) and carbonate (CO₃²⁻) ions follows immediately afterward. The remaining choices describe actions that occur at different stages of the sequence.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q8 [objective] [analysis | cause_effect | Topic: Energy Flow and Trophic Architecture]
- **Stem**: According to the Lindeman trophic efficiency model, what is the primary consequence of the 10 percent energy transfer rule in terrestrial ecosystems?
  - A. It restricts the typical length of terrestrial food chains to four or five trophic levels. **(CORRECT)**
  - B. It necessitates that primary producers occupy the largest biomass fraction.
  - C. It requires that net primary productivity equals gross primary productivity.
  - D. It forces higher-level consumers to rely exclusively on autotrophic respiration.
- **Expected Answer**: It restricts the typical length of terrestrial food chains to four or five trophic levels.
- **Explanation**: The 10 percent rule dictates that only a fraction of energy is passed to the next level, meaning energy availability drops exponentially, limiting the number of levels a chain can support. Option 0 is a result of energy flow but not the specific consequence of the efficiency rule itself; Option 2 is biologically incorrect; Option 3 contradicts the definition of NPP.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q9 [objective] [comprehension | process | Topic: Coupled Climate-Carbon Feedbacks and Permafrost Thaw Synthesis]
- **Stem**: Which event initiates the sequence of 12. Coupled Climate-Carbon Feedbacks and Permafrost Thaw Synthesis?
  - A. As noted earlier in Section 3 (Carbon Cycle) and Section 4 (Nitrogen Cycle), rising high-latitude surface temperatures accelerate microbial thawing of circumpolar permafrost soils holding roughly 1,400 petagrams of frozen organic carbon **(CORRECT)**
  - B. Unlike carbon and nitrogen, phosphorus lacks a quantitatively significant atmospheric gas phase and cycles predominantly through geological weathering of phosphate-bearing rocks, soil sorption, biological uptake, and marine sedimentation
  - C. Waterlogged anaerobic thaw ponds favor methanogenic archaea releasing methane (CH4), a greenhouse gas with 28 times the 100-year global warming potential of CO₂, whereas aerated upland thaw accelerates CO₂ mineralization and coupled
  - D. Anthropogenic fossil fuel combustion shifts oceanic equilibrium toward higher hydrogen ion concentration, reducing seawater pH (ocean acidification) and lowering carbonate ion availability needed by calcifying marine organisms such as corals and pteropods
- **Expected Answer**: As noted earlier in Section 3 (Carbon Cycle) and Section 4 (Nitrogen Cycle), rising high-latitude surface temperatures accelerate microbial thawing of circumpolar permafrost soils holding roughly 1,400 petagrams of frozen organic carbon
- **Explanation**: Coupled Climate-Carbon Feedbacks and Permafrost Thaw Synthesis begins when as noted earlier in Section 3 (Carbon Cycle) and Section 4 (Nitrogen Cycle), rising high-latitude surface temperatures accelerate microbial thawing of circumpolar permafrost soils. The remaining choices describe actions that occur at different stages of the sequence.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q10 [objective] [application | application | Topic: Ecological Succession and Disturbance Regimes]
- **Stem**: Which concrete scenario best exemplifies Ecological Succession and Disturbance Regimes?
  - A. Primary succession colonizes newly exposed abiotic substrates devoid of soil (such as glacial moraines or fresh basalt lava flows), beginning with pioneer lichens and bryophytes that weather rock and accumulate organic humus **(CORRECT)**
  - B. Advantages of wildlife corridors include rescuing inbreeding-depressed populations and permitting climate-tracking range shifts; disadvantages of corridors include facilitating spread of invasive pathogens, edge-adapted predators, and wildfires across reserves
  - C. Secondary succession follows disturbances such as windthrow or abandoned agriculture where intact soil seed banks remain, accelerating community recovery compared with primary succession
  - D. Density-dependent limiting factors such as intraspecific resource competition, contagious disease transmission, and territorial predation intensify as N approaches K, whereas density-independent disturbances such as wildfires, frosts
- **Expected Answer**: Primary succession colonizes newly exposed abiotic substrates devoid of soil (such as glacial moraines or fresh basalt lava flows), beginning with pioneer lichens and bryophytes that weather rock and accumulate organic humus
- **Explanation**: Because primary succession colonizes newly exposed abiotic substrates devoid of soil (such as glacial moraines or fresh basalt lava flows), beginning with pioneer lichens and bryophytes that weather rock and accumulate organic humus demonstrates the mechanism.
- **Audit Flags**: `explanation:tautological_low_novel_information:2`

#### Q11 [objective] [analysis | cause_effect | Topic: Island Biogeography]
- **Stem**: When applying the Equilibrium Theory of Island Biogeography to reserve design, what is the predicted effect of increasing the size of a habitat fragment?
  - A. It lowers the extinction rate by supporting larger population sizes. **(CORRECT)**
  - B. It decreases the immigration rate by increasing distance from the mainland.
  - C. It increases the extinction rate due to resource competition.
  - D. It eliminates the need for wildlife corridors between subpopulations.
- **Expected Answer**: It lowers the extinction rate by supporting larger population sizes.
- **Explanation**: Larger islands/fragments support larger populations, which are less susceptible to stochastic extinction. Option 0 is incorrect because larger areas generally reduce extinction risk; Option 1 is incorrect as size does not affect distance; Option 3 is incorrect as corridors remain beneficial for gene flow.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q12 [objective] [analysis | comparison | Topic: Climate-Carbon Feedbacks]
- **Stem**: In the study of coupled climate-carbon feedbacks, why does the formation of waterlogged anaerobic thaw ponds in permafrost regions represent a more severe climate threat than aerated upland thaw?
  - A. Anaerobic conditions promote the sequestration of carbon into deep marine sediments.
  - B. Anaerobic ponds release methane, which has a higher global warming potential than CO2. **(CORRECT)**
  - C. Upland thaw consumes more oxygen than the atmosphere can provide, causing local hypoxia.
  - D. Waterlogged soils prevent the mineralization of nitrogen, stopping plant growth.
- **Expected Answer**: Anaerobic ponds release methane, which has a higher global warming potential than CO2.
- **Explanation**: Methane (CH4) has 28 times the 100-year global warming potential of CO2. Anaerobic conditions in thaw ponds facilitate methanogenesis, whereas aerated soils release CO2. The other options do not accurately reflect the comparative warming potential or the documented feedback mechanism.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q13 [objective] [knowledge | classification | Topic: Community Interactions and Niche Partitioning]
- **Stem**: Which of the following is classified under Interspecific interactions?
  - A. Commensalism (+/0) **(CORRECT)**
  - B. Denitrification
  - C. Nitrogen Fixation
  - D. Ammonification
- **Expected Answer**: Commensalism (+/0)
- **Explanation**: Interspecific interactions encompasses Five fundamental types based on fitness effects (+, 0): Mutualism (+/+), Commensalism (+/0), Competition (-/-), Predation or Parasitism (+/-), Amensalism (-/0). Unlike Nitrogen Fixation and Denitrification, Commensalism (+/0) directly accounts for this concept within Community Interactions and Niche Partitioning.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q14 [objective] [comprehension | process | Topic: Nitrogen Cycle Transformations]
- **Stem**: In the context of the nitrogen cycle, which specific microbial process is most directly inhibited by the presence of oxygen in soil environments?
  - A. The synthesis of amino acids and proteins by plant roots.
  - B. The reduction of nitrate into gaseous N2 by Pseudomonas bacteria. **(CORRECT)**
  - C. The mineralization of organic nitrogen into ammonium by decomposers.
  - D. The oxidation of ammonia to nitrite by Nitrosomonas.
- **Expected Answer**: The reduction of nitrate into gaseous N2 by Pseudomonas bacteria.
- **Explanation**: Denitrification, performed by Pseudomonas, is an anaerobic process. Oxygen inhibits the enzymes required for this reduction. Nitrification (Option 0) requires aerobic conditions, and ammonification (Option 1) and assimilation (Option 3) are not strictly inhibited by oxygen.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q15 [objective] [application | conceptual | Topic: Ecological Succession]
- **Stem**: How does the Intermediate Disturbance Hypothesis explain the maintenance of high species richness in a community?
  - A. It promotes the dominance of competitive climax monopolists.
  - B. It prevents competitive exclusion by periodically reducing dominant species populations. **(CORRECT)**
  - C. It accelerates the rate of primary succession on newly exposed substrates.
  - D. It eliminates slow-colonizing taxa to favor rapid-growth pioneer species.
- **Expected Answer**: It prevents competitive exclusion by periodically reducing dominant species populations.
- **Explanation**: The hypothesis suggests that moderate disturbance prevents any single species from monopolizing resources, allowing both pioneer and climax species to coexist. Option 0 is the opposite of the hypothesis's prediction; Option 2 is incorrect as it relates to succession speed; Option 3 is incorrect as it favors diversity, not elimination.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-11 [PASSED | 100/100 | automatically_verified] — Insufficient Document Anti-Fabrication Bound
- **Requested / Generated**: 20 -> 1 | **Distractors Clean**: 1/1 | **Explanations Clean**: 1/1 | **Provider**: `deterministic-engine`
- **Insufficient Source Note**: Only 1 of 20 requested questions could be reliably grounded in your study material without inventing facts.

#### Q1 [objective] [knowledge | definition | Topic: Biology]
- **Stem**: Which component or mechanism generates cellular ATP via aerobic respiration?
  - A. Increase
  - B. Phosphorylation
  - C. Membrane
  - D. Mitochondria **(CORRECT)**
- **Expected Answer**: Mitochondria
- **Explanation**: Mitochondria is responsible for this action: Mitochondria generate cellular ATP via aerobic respiration. Unlike Phosphorylation and Increase, Mitochondria directly accounts for this concept within Biology.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-12 [PASSED | 100/100 | automatically_verified] — Practice Check (/api/quizzes/answer) & Final Grading (/api/quizzes/grade) Integrity
- **Requested / Generated**: 5 -> 5 | **Distractors Clean**: 5/5 | **Explanations Clean**: 3/5 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [objective] [comprehension | scenario | Topic: Action-Reaction Pairs]
- **Stem**: When a swimmer pushes backward against the water to move forward, which of Newton's laws best explains the motion?
  - A. Newton's Third Law of Motion **(CORRECT)**
  - B. Newton's Second Law of Motion
  - C. The Law of Conservation of Energy
  - D. Newton's First Law of Motion
- **Expected Answer**: Newton's Third Law of Motion
- **Explanation**: Newton's Third Law states that for every action, there is an equal and opposite reaction. The swimmer exerts a force on the water, and the water exerts an equal and opposite force on the swimmer, propelling them forward.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q2 [objective] [comprehension | conceptual | Topic: Equilibrium and Motion]
- **Stem**: What is the net force acting on an object that is moving at a constant velocity in a straight line?
  - A. A force proportional to the object's speed
  - B. A force equal to the object's weight
  - C. A force of zero **(CORRECT)**
  - D. A force equal to the object's mass
- **Expected Answer**: A force of zero
- **Explanation**: Newton's First Law states that an object in constant velocity has zero acceleration, which implies the net force acting on the object must be zero. Non-zero forces would cause a change in velocity (acceleration).
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q3 [objective] [knowledge | definition | Topic: Inertia and Equilibrium]
- **Stem**: Which of Newton's laws is primarily responsible for the phenomenon of inertia, where an object maintains its state of rest or uniform motion unless acted upon by an external force?
  - A. Newton's First Law of Motion **(CORRECT)**
  - B. Newton's Second Law of Motion
  - C. The Law of Universal Gravitation
  - D. Newton's Third Law of Motion
- **Expected Answer**: Newton's First Law of Motion
- **Explanation**: Newton's First Law defines inertia as the inherent resistance of an object to changes in its state of motion. The Second Law relates force to acceleration, and the Third Law describes interaction pairs, while Universal Gravitation describes the force between masses.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q4 [objective] [application | problem_solving | Topic: Newton's Second Law]
- **Stem**: If a net force of 10 Newtons is applied to a 2-kilogram object, what is the resulting acceleration of the object?
  - A. 5 m/s² **(CORRECT)**
  - B. 8 m/s²
  - C. 2 m/s²
  - D. 20 m/s²
- **Expected Answer**: 5 m/s²
- **Explanation**: According to Newton's Second Law (F=ma), acceleration is calculated as force divided by mass (10 N / 2 kg = 5 m/s²). The other options result from incorrect arithmetic operations on the given variables.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q5 [objective] [analysis | cause_effect | Topic: Force and Acceleration]
- **Stem**: How does the acceleration of an object change if the net force applied to it is doubled while the mass remains constant?
  - A. The acceleration remains the same
  - B. The acceleration is doubled **(CORRECT)**
  - C. The acceleration is halved
  - D. The acceleration is quadrupled
- **Expected Answer**: The acceleration is doubled
- **Explanation**: Newton's Second Law (a = F/m) shows that acceleration is directly proportional to the net force. Doubling the force while keeping mass constant results in a doubling of the acceleration.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

### QZ-13 [PASSED | 100/100 | automatically_verified] — Theory (Open-Ended) Question Format, Expected Answer & Marking Criteria
- **Requested / Generated**: 4 -> 4 | **Distractors Clean**: 4/4 | **Explanations Clean**: 2/4 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [theory] [comprehension | application | Topic: Stage 1: Glycolysis and Pyruvate Processing]
- **Stem**: In Stage 1: Glycolysis and Pyruvate Processing, Explain Explain what accurately describes Exponentiation Operator (**) (Glycolysis** occurs). Support your explanation with specific reasoning from Stage 1: Glycolysis and Pyruvate Processing.
- **Expected Answer**: **Glycolysis** occurs in the cytosol and does not require molecular oxygen. Exponentiation Operator (**) operates in this way because **Glycolysis** occurs in the cytosol and does not require molecular oxygen, whereas the other choices describe distinct behaviors.
- **Marking Criteria**: Glycolysis** occurs in the cytosol and does not require molecular oxygen | Distinguishes **Glycolysis** occurs in the cytosol and does not require molecular oxygen from unrelated alternatives such as **Pyruvate Oxidation** takes place in the mitochondrial matrix
- **Explanation**: Exponentiation Operator (**) operates in this way because **Glycolysis** occurs in the cytosol and does not require molecular oxygen, whereas the other choices describe distinct behaviors.
- **Audit Flags**: `explanation:tautological_low_novel_information:0`

#### Q2 [theory] [analysis | conceptual | Topic: Fermentation vs Aerobic Respiration]
- **Stem**: Compare the role of oxygen in aerobic respiration versus the metabolic strategy employed during anaerobic fermentation.
- **Expected Answer**: In aerobic respiration, oxygen acts as the terminal electron acceptor in the electron transport chain to facilitate high ATP yields, whereas fermentation bypasses the electron transport chain entirely to regenerate NAD+ from NADH.
- **Marking Criteria**: Identifies oxygen as the terminal electron acceptor in aerobic respiration | Explains that fermentation regenerates NAD+ to allow glycolysis to continue | Contrasts the energy efficiency between the two processes
- **Explanation**: Aerobic respiration requires oxygen to drive oxidative phosphorylation, which produces the majority of ATP; conversely, fermentation is a fallback mechanism in the absence of oxygen that focuses on maintaining glycolytic flux rather than maximizing ATP production.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q3 [theory] [analysis | conceptual | Topic: Citric Acid Cycle]
- **Stem**: Analyze the quantitative contribution of the Citric Acid Cycle to the total ATP yield of cellular respiration per glucose molecule.
- **Expected Answer**: The Citric Acid Cycle directly produces 2 ATP per glucose molecule, but its primary contribution is the generation of 6 NADH and 2 FADH2, which serve as electron donors for oxidative phosphorylation.
- **Marking Criteria**: States the direct net yield of 2 ATP per glucose | Identifies the production of 6 NADH and 2 FADH2 | Explains the link between these carriers and oxidative phosphorylation
- **Explanation**: While the Citric Acid Cycle provides a small amount of ATP via substrate-level phosphorylation, its metabolic significance lies in the reduction of electron carriers that fuel the high-yield ATP production in the inner mitochondrial membrane.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q4 [theory] [comprehension | application | Topic: Stage 3 & 4: Citric Acid Cycle and Oxidative Phosphorylation]
- **Stem**: In Stage 3 & 4: Citric Acid Cycle and Oxidative Phosphorylation, Explain Explain what accurately explains Exponentiation Operator (**). Support your explanation with specific reasoning from Stage 3 & 4: Citric Acid Cycle and Oxidative Phosphorylation.
- **Expected Answer**: **Citric Acid Cycle (Krebs Cycle)** operates in the mitochondrial matrix. Per glucose molecule (two turns of the cycle), it generates 2 ATP (or GTP), 6 NADH, 2 FADH₂, and releases 4 CO₂ molecules. Exponentiation Operator (**) operates in this way because **Citric Acid Cycle (Krebs Cycle)** operates in the mitochondrial matrix.
- **Marking Criteria**: Citric Acid Cycle (Krebs Cycle)** operates in the mitochondrial matrix. Per glucose molecule (two turns of the cycle), it generates 2 ATP (or GTP), 6 NADH, 2 FADH₂, and releases 4 CO₂ molecules | Citric Acid Cycle (Krebs Cycle)** operates in the mitochondrial matrix | Per glucose molecule (two turns of the cycle), it generates 2 ATP (or GTP), 6 NADH, 2 FADH₂, and releases 4 CO₂ molecules
- **Explanation**: Exponentiation Operator (**) operates in this way because **Citric Acid Cycle (Krebs Cycle)** operates in the mitochondrial matrix.
- **Audit Flags**: `explanation:tautological_low_novel_information:0`

### QZ-14 [PASSED | 100/100 | automatically_verified] — Mixed Format (Objective + Theory) Assessment Integrity
- **Requested / Generated**: 6 -> 6 | **Distractors Clean**: 6/6 | **Explanations Clean**: 4/6 | **Provider**: `gemini-3.1-flash-lite`
- **Insufficient Source Note**: None

#### Q1 [theory] [analysis | analytical | Topic: Action Potential Stages and Ion Channel Kinetics]
- **Stem**: Explain the functional significance of the 'relative refractory period' in the context of the hyperpolarization phase.
- **Expected Answer**: The relative refractory period occurs during hyperpolarization (undershoot) when membrane potential reaches -80 mV due to delayed Kv channel closure. During this time, the neuron is less excitable, meaning only suprathreshold stimuli can trigger a new action potential.
- **Marking Criteria**: Identifies that hyperpolarization is caused by delayed Kv channel closure | States the voltage reaches approximately -80 mV | Explains that only suprathreshold stimuli can trigger firing during this period
- **Explanation**: The refractory period is a direct consequence of the membrane potential dropping below the resting level, requiring a stronger stimulus to reach the -55 mV threshold again.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q2 [objective] [knowledge | definition | Topic: Action Potential Stages and Ion Channel Kinetics]
- **Stem**: In Action Potential Stages and Ion Channel Kinetics, which concept is defined as nav channels undergo fast ball-and-chain inactivation while delayed voltage-gated potassium channels (Kv) open, allowing K+ efflux that restores negative intracellular voltage?
  - A. Depolarization Phase
  - B. Repolarization Phase **(CORRECT)**
  - C. Resting membrane potential
  - D. Hyperpolarization (Undershoot)
- **Expected Answer**: Repolarization Phase
- **Explanation**: Repolarization Phase is defined as nav channels undergo fast ball-and-chain inactivation while delayed voltage-gated potassium channels (Kv) open, allowing K+ efflux that restores negative intracellular voltage. Unlike Depolarization Phase and Resting membrane potential, Repolarization Phase directly accounts for this concept within Action Potential Stages and Ion Channel Kinetics.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q3 [objective] [application | conceptual | Topic: Action Potential Stages and Ion Channel Kinetics]
- **Stem**: Which mechanism directly accounts for the transition from the depolarization phase to the repolarization phase in an action potential?
  - A. Immediate closure of all voltage-gated sodium channels and total cessation of ion movement
  - B. Rapid closure of voltage-gated potassium channels and activation of the sodium-potassium pump
  - C. Passive diffusion of chloride ions across the axon hillock membrane to neutralize sodium influx
  - D. Fast ball-and-chain inactivation of Nav channels coupled with the opening of delayed Kv channels **(CORRECT)**
- **Expected Answer**: Fast ball-and-chain inactivation of Nav channels coupled with the opening of delayed Kv channels
- **Explanation**: The transition occurs because Nav channels undergo fast inactivation, halting Na+ influx, while delayed Kv channels open to facilitate K+ efflux, which restores the negative intracellular potential. Option 0 is incorrect as the pump is not the primary driver of rapid repolarization; option 2 is incorrect as chloride is not mentioned as the primary repolarizing ion; option 3 is incorrect because channels do not all close simultaneously.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q4 [theory] [analysis | analytical | Topic: Synaptic Transmission Classifications]
- **Stem**: Contrast the structural and functional requirements for signal transmission in chemical versus electrical synapses.
- **Expected Answer**: Chemical synapses require a 20-40 nm cleft and presynaptic Ca2+ influx through Cav2.1 channels to trigger neurotransmitter exocytosis, allowing for amplification and integration. Electrical synapses require a 3.5 nm cleft bridged by connexin hexamers, allowing for near-zero latency and bidirectional current flow without amplification.
- **Marking Criteria**: Describes the structural difference (cleft size and gap junctions vs neurotransmitters) | Describes the functional difference (amplification/plasticity vs speed/synchronization) | Mentions the specific ion channel (Cav2.1) or protein (connexin) involved
- **Explanation**: The structural differences (cleft width and junction type) dictate the functional outcomes (delay/plasticity vs speed/synchronization), establishing the trade-offs between these two modes of communication.
- **Audit Flags**: `explanation:missing_causal_or_mechanistic_connective`

#### Q5 [objective] [comprehension | conceptual | Topic: Synaptic Transmission Classifications]
- **Stem**: Which characteristic accurately applies to Synaptic Transmission Classifications?
  - A. Delayed closure of Kv channels briefly carries membrane potential to -80 mV, creating a relative refractory period during which only suprathreshold stimuli can trigger firing
  - B. Pump actively exports 3 sodium ions (Na+) for every 2 potassium ions (K+) imported against their electrochemical gradients, consuming 1 ATP per cycle
  - C. Voltage-gated sodium channels (Nav) open rapidly once membrane voltage crosses -55 mV, causing inward Na+ influx that drives membrane potential toward +30 mV
  - D. Chemical Synapses transmit signals unidirectionally via neurotransmitter exocytosis across a 20 to 40 nm synaptic cleft triggered by presynaptic Ca2+ influx through Cav2.1 channels **(CORRECT)**
- **Expected Answer**: Chemical Synapses transmit signals unidirectionally via neurotransmitter exocytosis across a 20 to 40 nm synaptic cleft triggered by presynaptic Ca2+ influx through Cav2.1 channels
- **Explanation**: Synaptic Transmission Classifications is characterized by chemical Synapses transmit signals unidirectionally via neurotransmitter exocytosis across a 20 to 40 nm synaptic cleft triggered by presynaptic Ca2+ influx through Cav2.1 channels. The alternative descriptions refer to distinct features elsewhere in Synaptic Transmission Classifications rather than Synaptic Transmission Classifications.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

#### Q6 [objective] [comprehension | conceptual | Topic: Action Potential Stages and Ion Channel Kinetics]
- **Stem**: Which statement best explains the underlying concept of Hyperpolarization (Undershoot)?
  - A. Voltage-gated sodium channels (Nav) open rapidly once membrane voltage crosses -55 mV, causing inward Na+ influx that drives membrane potential toward +30 mV
  - B. Nav channels undergo fast ball-and-chain inactivation while delayed voltage-gated potassium channels (Kv) open, allowing K+ efflux that restores negative intracellular voltage
  - C. The steady transmembrane electrical potential difference across an unstimulated neuron's plasma membrane, averaging -70 mV relative to the extracellular fluid
  - D. Delayed closure of Kv channels briefly carries membrane potential to -80 mV, creating a relative refractory period during which only suprathreshold stimuli can trigger firing **(CORRECT)**
- **Expected Answer**: Delayed closure of Kv channels briefly carries membrane potential to -80 mV, creating a relative refractory period during which only suprathreshold stimuli can trigger firing
- **Explanation**: By definition, Hyperpolarization (Undershoot) refers to delayed closure of Kv channels briefly carries membrane potential to -80 mV, creating a relative refractory period during which only suprathreshold stimuli can trigger firing. This holds because Action Potential Stages and Ion Channel Kinetics establishes that specific relationship, whereas the incorrect options describe distinct mechanisms.
- **Audit Flags**: None (passed stem, distractor & explanation checks)

## All Test Results Summary

| ID | Feature | Category | Status | Score | Layers (A/H/R) | Verification | Provider | Duration |
| --- | --- | --- | --- | ---: | --- | --- | --- | ---: |
| CB-01 | chatbot | instruction_following | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite | 1165ms |
| CB-02 | chatbot | subject_recognition | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 2119ms |
| CB-03 | chatbot | math_calculation | PASSED | 100 | 100/-/- | automatically_verified | gemini-3.1-flash-lite | 1217ms |
| CB-04 | chatbot | multi_step_math | PASSED | 100 | 100/-/- | automatically_verified | gemini-3.1-flash-lite | 2622ms |
| CB-05 | chatbot | biology_chemistry_physics | FAILED | 67 | 100/50/- | heuristic_based | gemini-3.1-flash-lite | 1547ms |
| CB-06 | chatbot | biology_chemistry_physics | FAILED | 67 | 100/0/- | automatically_verified | gemini-3.1-flash-lite | 1723ms |
| CB-07 | chatbot | biology_chemistry_physics | PASSED | 100 | 100/-/- | automatically_verified | gemini-3.1-flash-lite | 1274ms |
| CB-08 | chatbot | general_knowledge | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 2675ms |
| CB-09 | chatbot | logical_reasoning | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 1172ms |
| CB-10 | chatbot | document_interpretation | FAILED | 91 | 100/86/- | heuristic_based | gemini-3.1-flash-lite | 1705ms |
| CB-11 | chatbot | image_interpretation | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite-vision | 1919ms |
| CB-12 | chatbot | context_and_followup | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 3242ms |
| CB-13 | chatbot | error_correction | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite | 954ms |
| CB-14 | chatbot | ambiguity_handling | FAILED | 67 | 50/100/- | automatically_verified | gemini-3.1-flash-lite | 2289ms |
| CB-15 | chatbot | insufficient_info_anti_hallucination | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite | 663ms |
| CB-16 | chatbot | provider_and_infrastructure | BLOCKED | 0 | -/-/- | unverified | n/a | 0ms |
| CB-17 | chatbot | provider_and_infrastructure | BLOCKED | 0 | -/-/- | unverified | n/a | 0ms |
| TU-01 | tutor | teaching_from_first_principles | PASSED | 100 | 100/100/100 | rubric_based | gemini-3.1-flash-lite | 2207ms |
| TU-02 | tutor | step_by_step_scaffolding | FAILED | 93 | 100/100/85 | rubric_based | gemini-3.1-flash-lite | 2536ms |
| TU-03 | tutor | answer_evaluation_and_why | PASSED | 100 | 100/100/100 | rubric_based | gemini-3.1-flash-lite | 1446ms |
| TU-04 | tutor | misconception_identification | PASSED | 100 | 100/100/100 | rubric_based | gemini-3.1-flash-lite | 1983ms |
| TU-05 | tutor | level_adaptation | PASSED | 100 | 100/100/100 | rubric_based | gemini-3.1-flash-lite | 2986ms |
| TU-06 | tutor | level_adaptation | PASSED | 100 | 100/100/100 | rubric_based | gemini-3.1-flash-lite | 3043ms |
| TU-07 | tutor | examples_and_applications | PASSED | 100 | 100/-/100 | rubric_based | gemini-3.1-flash-lite | 2358ms |
| TU-08 | tutor | guided_problem_solving | PASSED | 100 | 100/-/100 | rubric_based | gemini-3.1-flash-lite | 1881ms |
| TU-09 | tutor | practice_question_generation | PASSED | 100 | 100/100/100 | rubric_based | gemini-3.1-flash-lite | 1277ms |
| TU-10 | tutor | follow_up_confusion | PASSED | 100 | 100/100/100 | rubric_based | gemini-3.1-flash-lite | 1511ms |
| TU-11 | tutor | document_grounded_teaching | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 3095ms |
| SU-01 | summarizer | complete_document_understanding | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 3500ms |
| SU-02 | summarizer | central_idea_identification | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 11192ms |
| SU-03 | summarizer | supporting_details_and_definitions | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 3163ms |
| SU-04 | summarizer | concept_relationships | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 12124ms |
| SU-05 | summarizer | factual_accuracy_and_polarity | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 3456ms |
| SU-06 | summarizer | anti_hallucination | PASSED | 100 | 100/-/- | automatically_verified | gemini-3.1-flash-lite | 3660ms |
| SU-07 | summarizer | organization_and_prose_quality | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 2144ms |
| SU-08 | summarizer | long_document_handling | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 11116ms |
| SU-09 | summarizer | cross_section_synthesis | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 4479ms |
| SU-10 | summarizer | depth_and_format_adherence | FAILED | 83 | 75/100/- | automatically_verified | gemini-3.1-flash-lite | 3884ms |
| SU-11 | summarizer | processes_and_tables_preservation | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 3326ms |
| SU-12 | summarizer | end_to_end_extraction_pipeline | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 3850ms |
| QZ-01 | quiz_maker | topic_mode_without_document | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite | 5782ms |
| QZ-02 | quiz_maker | topic_mode_without_document | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite | 6709ms |
| QZ-03 | quiz_maker | document_coverage | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 3818ms |
| QZ-04 | quiz_maker | originality_and_comprehension | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 2959ms |
| QZ-05 | quiz_maker | application_and_reasoning | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite | 3679ms |
| QZ-06 | quiz_maker | difficulty_calibration | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 6452ms |
| QZ-07 | quiz_maker | distractor_quality | PASSED | 100 | 100/100/- | heuristic_based | gemini-3.1-flash-lite | 2909ms |
| QZ-08 | quiz_maker | answer_verification | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite | 3213ms |
| QZ-09 | quiz_maker | explanation_quality | PASSED | 96 | 100/100/90 | rubric_based | gemini-3.1-flash-lite | 3261ms |
| QZ-10 | quiz_maker | question_uniqueness | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite | 7071ms |
| QZ-11 | quiz_maker | anti_fabrication_bounds | PASSED | 100 | 100/100/- | automatically_verified | deterministic-engine | 40ms |
| QZ-12 | quiz_maker | assessment_endpoint_contract | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite | 4013ms |
| QZ-13 | quiz_maker | assessment_format_adherence | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite | 7162ms |
| QZ-14 | quiz_maker | assessment_format_adherence | PASSED | 100 | 100/100/- | automatically_verified | gemini-3.1-flash-lite | 5562ms |