import assert from 'node:assert/strict';
import {
  buildAssessmentBlueprint,
  evaluateMathFormula,
  generateGroundedQuizQuestions,
  shuffleAssessmentQuestions,
  shuffleQuestionOptions,
} from './quizEngine.ts';
import { parseAiQuizBatch } from './hybridIntelligenceEngine.ts';
import { COS_102_PROBLEM_SOLVING_DOC } from './cos102TestFixture.ts';

function runQuizEngineTests() {
  console.log('[QuizEngine Test Suite] Starting intelligent deterministic quiz & exam verification...');

  const multiSectionBioDoc = `[Page 1]
## Light-Dependent Reactions
Chlorophyll is defined as the primary photosynthetic pigment that absorbs red and blue wavelengths inside thylakoid membranes.
Photosystem II captures light photons at 680 nm to split water molecules into oxygen gas, protons, and electrons.
First, Photosystem II absorbs photons and initiates electron flow along plastoquinone.
Next, cytochrome b6f pumps protons into the thylakoid lumen to establish a chemiosmotic gradient.
Finally, ATP synthase converts ADP and inorganic phosphate into ATP inside the stroma.

[Page 2]
## The Calvin Cycle
The Calvin cycle refers to the light-independent biochemical pathway that fixes carbon dioxide into three-carbon sugars.
RuBisCO catalyzes carbon fixation by attaching atmospheric carbon dioxide to ribulose bisphosphate.
Unlike light-dependent reactions, the Calvin cycle occurs in the chloroplast stroma and does not directly require photons.
Types of photosynthetic pigments include chlorophyll a, chlorophyll b, and carotenoids.
High light intensity leads to increased electron transport rate up to the enzyme saturation point.

[Page 3]
## Cellular Respiration & Energetics
Glycolysis breaks down one glucose molecule into two pyruvate molecules inside the cytoplasm.
Mitochondria generate cellular ATP through oxidative phosphorylation across the inner mitochondrial membrane.
Aerobic Respiration Reaction: C6H12O6 + 6O2 -> 6CO2 + 6H2O
Kinetic Energy: KE = 0.5mv^2, where m is particle mass in kg and v is velocity in m/s.`;

  // 1. Multi-template rich generation + zero generic placeholders + clean academic topicTag (never Page N)
  const practiceQuestions = generateGroundedQuizQuestions(multiSectionBioDoc, 10, 'intermediate', {
    assessmentMode: 'practice',
    title: 'Plant Bioenergetics',
  });
  assert.equal(practiceQuestions.length, 10, 'Should generate 10 grounded questions');

  const forbiddenPlaceholders = [
    'Primary Process',
    'Secondary Mechanism',
    'Structural Variant',
    'Control Parameter',
    'Core Subject Principles',
    'which concept relates to:',
  ];

  for (const q of practiceQuestions) {
    assert.ok(Array.isArray(q.options) && q.options.length === 4, `Question ${q.number} must have 4 options`);
    assert.equal(new Set(q.options).size, 4, `Question ${q.number} options must be unique`);
    assert.ok(
      typeof q.correctOptionIndex === 'number' &&
        q.correctOptionIndex >= 0 &&
        q.correctOptionIndex <= 3,
      `Question ${q.number} must have valid correctOptionIndex`
    );
    assert.equal(q.expectedAnswer, q.options[q.correctOptionIndex]);
    assert.ok(
      typeof q.topicTag === 'string' &&
        q.topicTag.trim().length >= 3 &&
        !/\bPage\s+\d+\b/i.test(q.topicTag),
      `Expected clean academic section topicTag without Page N, got "${q.topicTag}"`
    );
    assert.ok(
      q.cognitiveBand === 'knowledge' ||
        q.cognitiveBand === 'comprehension' ||
        q.cognitiveBand === 'application' ||
        q.cognitiveBand === 'analysis',
      `Question ${q.number} must specify valid cognitiveBand, got "${q.cognitiveBand}"`
    );
    assert.ok(
      typeof q.questionCategory === 'string' && q.questionCategory.length > 0,
      `Question ${q.number} must specify questionCategory`
    );
    for (const banned of forbiddenPlaceholders) {
      assert.ok(
        !q.question.includes(banned) && !q.options.some((o) => o.includes(banned)),
        `Must never emit generic placeholder "${banned}"`
      );
    }
  }
  console.log('Test 1 [Multi-Template Grounding, Clean Topic Tags & Zero Fake Placeholders]: PASS');

  // 2. Exam Mode distributes questions across multiple academic sections & builds blueprint
  const examQuestions = generateGroundedQuizQuestions(multiSectionBioDoc, 6, 'mixed', {
    assessmentMode: 'exam',
    title: 'Bioenergetics Midterm',
  });
  assert.equal(examQuestions.length, 6);
  const examTopics = new Set(examQuestions.map((q) => q.topicTag));
  assert.ok(
    examTopics.has('Light-Dependent Reactions') &&
      examTopics.has('The Calvin Cycle') &&
      examTopics.has('Cellular Respiration & Energetics'),
    `Exam mode must distribute across Light-Dependent Reactions, The Calvin Cycle, and Cellular Respiration & Energetics (got ${Array.from(examTopics).join(', ')})`
  );
  const blueprint = buildAssessmentBlueprint(examQuestions);
  assert.equal(blueprint.totalQuestions, 6);
  assert.ok(blueprint.topics.length >= 3, 'Blueprint should summarize all covered exam sections');
  assert.equal(
    blueprint.cognitiveMix.knowledge +
      blueprint.cognitiveMix.comprehension +
      blueprint.cognitiveMix.application +
      blueprint.cognitiveMix.analysis,
    6
  );
  console.log('Test 2 [Exam Mode Multi-Section Distribution & Blueprint]: PASS');

  // 3. Cognitive difficulty differentiation (easy favors recall vs advanced favors application/analysis)
  const easyQuestions = generateGroundedQuizQuestions(multiSectionBioDoc, 5, 'easy', {
    assessmentMode: 'practice',
  });
  const advancedQuestions = generateGroundedQuizQuestions(multiSectionBioDoc, 5, 'advanced', {
    assessmentMode: 'practice',
  });
  assert.notEqual(
    JSON.stringify(easyQuestions.map((q) => q.question)),
    JSON.stringify(advancedQuestions.map((q) => q.question)),
    'Easy and Advanced difficulties should prioritize different cognitive question types'
  );
  const advancedHigherOrderCount = advancedQuestions.filter(
    (q) => q.cognitiveBand === 'application' || q.cognitiveBand === 'analysis'
  ).length;
  assert.ok(
    advancedHigherOrderCount >= 3,
    `Advanced difficulty must prioritize application/analysis bands (got ${advancedHigherOrderCount}/5)`
  );
  assert.ok(
    advancedQuestions.some((q) =>
      /(equation|comparison|immediately after|direct consequence|factor of four|doubles|non-functional|blocked|EXCEPT|most directly responsible|calculate|value)/i.test(
        q.question
      )
    ),
    'Advanced difficulty should emphasize application, quantitative reasoning, sequence, scenario, or distinction questions'
  );
  console.log('Test 3 [Cognitive Difficulty Calibration (Easy vs Advanced)]: PASS');

  // 4. Short 2-sentence document stays strictly grounded and avoids over-generation
  const shortDoc =
    'Mitochondria generate cellular ATP through aerobic respiration inside eukaryotic cells. Glycolysis breaks down glucose into pyruvate inside the cytoplasm.';
  const shortQuestions = generateGroundedQuizQuestions(shortDoc, 25, 'intermediate');
  assert.ok(
    shortQuestions.length >= 1 && shortQuestions.length < 10,
    `Short 2-sentence doc should cap gracefully (got ${shortQuestions.length})`
  );
  assert.ok(
    shortQuestions.every((q) => !(q.options || []).includes('Core Subject Principles')),
    'Short doc must use domain-relevant distractors rather than generic fillers'
  );
  console.log(`Test 4 [Short Document Honest Grounding (${shortQuestions.length} questions)]: PASS`);

  // 5. Thin / ungrounded topic stub refuses to fabricate questions
  assert.deepEqual(
    generateGroundedQuizQuestions('Study topic: Quantum Physics', 10, 'intermediate'),
    [],
    'Thin ungrounded topic strings must yield [] rather than fabricated questions'
  );
  assert.deepEqual(generateGroundedQuizQuestions('   ', 10, 'easy'), []);
  console.log('Test 5 [Empty / Ungrounded Input Refusal]: PASS');

  // 6. Deterministic recursive-descent mathematical evaluator
  assert.equal(evaluateMathFormula('0.5mv^2', { m: 4, v: 3 }), 18);
  assert.equal(evaluateMathFormula('F / A', { F: 100, A: 5 }), 20);
  assert.equal(evaluateMathFormula('sqrt(a^2 + b^2)', { a: 3, b: 4 }), 5);
  assert.equal(evaluateMathFormula('2*(x + 3) - y', { x: 4, y: 2 }), 12);
  assert.equal(evaluateMathFormula('F / 0', { F: 10 }), null, 'Division by zero must cleanly fail');
  console.log('Test 6 [Zero-Eval Deterministic Math Expression Evaluator]: PASS');

  // 7. Formula Calculation + Proportionality + Table Interpretation + Causal Chain + Full Classification
  const stemPhysicsAndDataDoc = `## Classical Mechanics & Pressure
Force is defined as any interaction capable of changing the motion of an object when unopposed.
Kinetic Energy: KE = 0.5mv^2, where m is mass in kg and v is velocity in m/s.
Hydrostatic Pressure: P = F / A, where F is normal force in N and A is cross-sectional area in m^2.
Ohms Law: V = I * R, where I is electric current in A and R is electrical resistance in ohm.

## Material Density Comparison
| Material | Density (kg/m3) | Melting Point (C) | State |
| --- | --- | --- | --- |
| Osmium | 22590 | 3033 | Solid |
| Gold | 19320 | 1064 | Solid |
| Iron | 7874 | 1538 | Solid |
| Aluminum | 2700 | 660 | Solid |

## Thermodynamic & Wave Phenomena
Types of heat transfer include conduction, convection, radiation, and latent phase advection.
Increasing thermal vibration causes rapid molecular collisions across the lattice.
Rapid molecular collisions lead to higher kinetic energy transfer along adjacent layers.
Higher kinetic energy transfer results in elevated surface temperature downstream.`;

  const physicsQuestions = generateGroundedQuizQuestions(stemPhysicsAndDataDoc, 18, 'mixed', {
    assessmentMode: 'exam',
    title: 'Applied Physics & Materials',
  });
  assert.ok(physicsQuestions.length >= 10, `Expected >= 10 questions, got ${physicsQuestions.length}`);

  const calcQ = physicsQuestions.find((q) => /calculate\s+(?:the\s+value\s+of\s+)?KE\b/i.test(q.question));
  assert.ok(calcQ, 'Should synthesize a deterministic numeric calculation question for KE = 0.5mv^2');
  const mMatch = calcQ.question.match(/\(m\)\s*=\s*(\d+(?:\.\d+)?)|\bm\s*=\s*(\d+(?:\.\d+)?)/);
  const vMatch = calcQ.question.match(/\(v\)\s*=\s*(\d+(?:\.\d+)?)|\bv\s*=\s*(\d+(?:\.\d+)?)/);
  const mVal = Number(mMatch?.[1] || mMatch?.[2]);
  const vVal = Number(vMatch?.[1] || vMatch?.[2]);
  assert.ok(mMatch && vMatch && Number.isFinite(mVal) && Number.isFinite(vVal), 'Calculation stem must display exact m and v inputs');
  const expectedKE = 0.5 * mVal * Math.pow(vVal, 2);
  const ansNum = parseFloat(calcQ.expectedAnswer || '');
  assert.ok(
    Math.abs(ansNum - expectedKE) < 1e-4,
    `Calculation answer (${ansNum}) must match independently recomputed ${expectedKE}`
  );
  assert.ok(
    /\bJ\b/.test(calcQ.expectedAnswer || ''),
    `Kinetic energy calculation answer should include J unit, got "${calcQ.expectedAnswer}"`
  );
  assert.ok(
    calcQ.options?.every((opt, i) => i === calcQ.correctOptionIndex || Math.abs(parseFloat(opt) - expectedKE) > 1e-3),
    'All distractors in numeric calculation must differ numerically from the true solution'
  );
  assert.ok(
    calcQ.explanation?.includes('='),
    'Calculation explanation must include explicit worked equation substitution'
  );
  console.log('Test 7 [Independent Numeric Formula Solving, Units & Distractor Verification]: PASS');

  const hasTableQ = physicsQuestions.some((q) =>
    /highest\s+Density|Material Density Comparison/i.test(q.question)
  );
  assert.ok(hasTableQ, 'Should synthesize verified table interpretation / ranking questions');

  const hasExceptOrMember = physicsQuestions.some((q) =>
    /classified under\s+heat transfer|belong to\s+heat transfer\s+EXCEPT/i.test(q.question)
  );
  assert.ok(hasExceptOrMember, 'Should test classification categories / EXCEPT exclusion cleanly');

  const hasChainOrCausal = physicsQuestions.some((q) =>
    /(multi-step pathway|intermediate mechanism|direct consequence|most directly responsible)/i.test(q.question)
  );
  assert.ok(hasChainOrCausal, 'Should generate multi-step causal or diagnostic reasoning questions');

  const invPropQ = physicsQuestions.find((q) =>
    /Hydrostatic Pressure/i.test(q.question) && /decreases to one-half/i.test(q.expectedAnswer || '')
  );
  assert.ok(
    invPropQ || physicsQuestions.some((q) => /proportional|quadruples|factor of/i.test(`${q.question} ${q.expectedAnswer}`)),
    'Should include proportionality / scaling analysis on algebraic equations'
  );
  console.log('Test 8 [Table Interpretation, Multi-Step Causal Chains, Classification EXCEPT & Proportionality]: PASS');

  // 9. Grammatical infinitive check after "Impaired ability to ..."
  const sfDoc = `## Cellular Organelles
Mitochondrion synthesizes cellular ATP molecules through aerobic oxidative phosphorylation.
Ribosome translates messenger RNA codons into polypeptide chains on rough membranes.
Lysosome breaks down worn cellular organelles using hydrolytic digestive enzymes.
Chloroplast captures solar light energy to produce glucose molecules via photosynthesis.`;
  const sfQuestions = generateGroundedQuizQuestions(sfDoc, 8, 'advanced', {
    title: 'Organelle Functions',
    assessmentMode: 'practice',
  });
  for (const q of sfQuestions) {
    for (const opt of q.options || []) {
      assert.ok(
        !/\bImpaired ability to (?:synthesizes|translates|breaks|captures|produces|catalyzes|converts|regulates)\b/i.test(
          opt
        ),
        `Option must use base infinitive after "Impaired ability to", got "${opt}"`
      );
    }
  }
  console.log('Test 9 [Scenario Infinitive Option Grammar Verification]: PASS');

  // 10. Zero Mechanical Cloze / Boilerplate Explanations + Shuffle Sync + Strict AI Batch Parsing
  const allGenerated = [...practiceQuestions, ...sfQuestions];
  for (const q of allGenerated) {
    assert.ok(
      !/accurately completes the principle/i.test(q.question),
      `Mechanical fill-in-the-blank prompt leaked: "${q.question}"`
    );
    assert.ok(
      !/^Key property of\b/i.test(q.explanation || '') &&
        !/Alternatives such as\b/i.test(q.explanation || ''),
      `Boilerplate explanation phrase leaked: "${q.explanation}"`
    );
    assert.ok(
      (q.explanation || '').trim().length >= 20,
      `Explanation should provide genuine reasoning, got "${q.explanation}"`
    );
    const shuffledOpts = shuffleQuestionOptions(q);
    assert.equal(
      shuffledOpts.options?.[shuffledOpts.correctOptionIndex ?? -1],
      shuffledOpts.expectedAnswer,
      'shuffleQuestionOptions must preserve expectedAnswer === options[correctOptionIndex]'
    );
  }
  const shuffledSet = shuffleAssessmentQuestions(practiceQuestions);
  for (const sq of shuffledSet) {
    assert.equal(
      sq.options?.[sq.correctOptionIndex ?? -1],
      sq.expectedAnswer,
      'shuffleAssessmentQuestions must preserve answer alignment across every item'
    );
  }

  const malformedBatchJson = JSON.stringify({
    questions: [
      {
        question: 'Which enzyme fixes atmospheric carbon dioxide during the Calvin cycle?',
        options: ['RuBisCO', 'ATP synthase', 'Cytochrome b6f', 'Pyruvate kinase'],
        explanation: 'RuBisCO catalyzes the carboxylation of ribulose bisphosphate inside the chloroplast stroma.',
      },
      {
        question: 'Which cellular compartment houses oxidative phosphorylation in eukaryotes?',
        options: ['Mitochondrial inner membrane', 'Golgi lumen', 'Lysosomal matrix', 'Peroxisome'],
        correctOptionIndex: 0,
        explanation: 'The electron transport chain and ATP synthase operate across the inner mitochondrial membrane.',
      },
    ],
  });
  const parsedBatch = parseAiQuizBatch(malformedBatchJson, 'Bioenergetics', 'comprehension');
  assert.equal(
    parsedBatch.length,
    1,
    'parseAiQuizBatch must reject AI items missing correctOptionIndex & correctAnswer instead of defaulting to index 0'
  );
  assert.equal(parsedBatch[0]?.expectedAnswer, 'Mitochondrial inner membrane');
  console.log('Test 10 [Zero Boilerplate, Shuffle Alignment & Strict AI Answer Verification]: PASS');

  // 11. COS 102 Late-Section Coverage (Python Operators + Binary + 2-Entity Table) & Option Parity
  {
    const cosQuestions = generateGroundedQuizQuestions(COS_102_PROBLEM_SOLVING_DOC, 20, 'mixed', {
      title: 'COS 102 Problem Solving',
      assessmentMode: 'exam',
    });
    assert.ok(cosQuestions.length >= 12, `Expected >= 12 COS 102 questions, got ${cosQuestions.length}`);

    const tagsAndText = cosQuestions.map((q) => `${q.topicTag} ${q.question} ${q.expectedAnswer}`).join('\n');
    assert.ok(
      /Python|floor division|modulo|exponentiation|relational comparison/i.test(tagsAndText),
      'COS 102 exam must cover late-document Python operators section instead of dropping closing pages'
    );
    assert.ok(
      cosQuestions.some(
        (q) => q.questionCategory === 'comparison' && /Algorithms|Heuristics/i.test(`${q.question} ${q.expectedAnswer}`)
      ),
      'COS 102 exam must include 2-entity Algorithms vs Heuristics comparison questions'
    );

    const danglingEndRe = /\b(?:a|an|the|of|to|in|on|at|by|for|with|from|into|between|such|both|each|every|all)\s*$/i;
    for (const q of cosQuestions) {
      assert.equal(q.options?.length, 4, `Question must have 4 options: ${q.question}`);
      assert.equal(new Set(q.options?.map((o) => o.toLowerCase())).size, 4, `Duplicate options in: ${q.question}`);
      assert.equal(
        q.options?.[q.correctOptionIndex ?? -1],
        q.expectedAnswer,
        `Answer index sync failed for: ${q.question}`
      );
      for (const opt of q.options || []) {
        assert.ok(
          !danglingEndRe.test(opt) || /(?:\/\/|\*\*|==|!=|<=|>=|%)/.test(opt),
          `Option must not end with dangling word/fragment: "${opt}" in "${q.question}"`
        );
        assert.ok(
          !/^primary process$|^secondary mechanism$/i.test(opt),
          `Placeholder distractor leaked: "${opt}"`
        );
      }
    }
    console.log(`Test 11 [COS 102 Full-Document Coverage, 2-Entity Table, Python Operators & Option Parity]: PASS (${cosQuestions.length} questions)`);
  }

  console.log('[QuizEngine Test Suite] Overall Status: ALL TESTS PASSED SUCCESSFULLY');
}

runQuizEngineTests();
