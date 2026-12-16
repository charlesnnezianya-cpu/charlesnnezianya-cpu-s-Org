import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compareBieReports } from './compareReports.ts';
import { buildBieRunReport, writeBieReportsToDisk } from './reportGenerator.ts';
import {
  auditQuizQuestionDistractors,
  auditQuizQuestionExplanation,
  auditQuizQuestionStem,
  scoreConversationalResponse,
  scoreQuizOutput,
  scoreSummarizerOutput,
} from './scoring.ts';
import type { BieTestCase } from './types.ts';

function runBieRegressionTests() {
  // 1. allOfPatterns requires EVERY independent pattern rather than short-circuiting on .some()
  const multiFactTest: BieTestCase = {
    id: 'REG-ALLOF-01',
    feature: 'chatbot',
    category: 'biology_chemistry_physics',
    title: 'allOfPatterns requires both Km and Vmax effects',
    description: 'Regression check',
    verificationKind: 'automatically_verified',
    expected: {
      requireNonEmptyReply: true,
      requiredConceptGroups: [
        {
          label: 'Competitive inhibitor Km & Vmax',
          anyOfPatterns: ['km.*increas'],
          allOfPatterns: ['km.*increas', 'vmax.*unchanged'],
        },
      ],
    },
  };

  const partialOutcome = scoreConversationalResponse({
    test: multiFactTest,
    reply: 'Competitive inhibition makes Km increase.',
    httpStatus: 200,
  });
  assert.equal(partialOutcome.passed, false, 'Missing second required fact should fail allOfPatterns');
  assert.equal(partialOutcome.layerScores.heuristicScore, 0);

  const completeOutcome = scoreConversationalResponse({
    test: multiFactTest,
    reply: 'Competitive inhibition causes Km to increase while Vmax remains unchanged at high substrate.',
    httpStatus: 200,
  });
  assert.equal(completeOutcome.passed, true, 'Covering all required facts should pass');
  assert.equal(completeOutcome.layerScores.heuristicScore, 100);

  // 1b. scoreSummarizerOutput enforces allOfPatterns while preserving synonymous alternatives
  const summarizerAllOfTest: BieTestCase = {
    id: 'REG-SUM-ALLOF-01',
    feature: 'summarizer',
    category: 'cellular_respiration',
    title: 'Summarizer requires all independent facts under allOfPatterns',
    description: 'Regression check',
    verificationKind: 'heuristic_based',
    expected: {
      requiredConceptGroups: [
        {
          label: 'Requires both cytosolic glycolysis and mitochondrial matrix pathways',
          anyOfPatterns: ['cytosol|cytoplasm'],
          allOfPatterns: ['cytosol|cytoplasm', 'mitochondrial matrix'],
        },
      ],
    },
  };
  const sumPartial = scoreSummarizerOutput({
    test: summarizerAllOfTest,
    httpStatus: 200,
    summary: {
      topicOverview: 'Overview of aerobic respiration across cellular compartments.',
      markdown: 'Glycolysis occurs in the cytosol and yields net 2 ATP per glucose molecule.',
      wordCount: 80,
    },
  });
  assert.equal(sumPartial.passed, false, 'Summarizer must fail when second allOfPatterns fact is omitted');
  assert.ok(sumPartial.checksFailed.some((f) => f.includes('Omitted expected document knowledge')));

  const sumComplete = scoreSummarizerOutput({
    test: summarizerAllOfTest,
    httpStatus: 200,
    summary: {
      topicOverview: 'Overview of aerobic respiration across cellular compartments.',
      markdown:
        'Glycolysis occurs in the cytoplasm, while the citric acid cycle operates in the mitochondrial matrix.',
      wordCount: 120,
    },
  });
  assert.equal(sumComplete.passed, true, 'Summarizer must pass when all allOfPatterns facts are satisfied');

  // 1c. scoreQuizOutput enforces allOfPatterns across stems, options, and explanations
  const quizAllOfTest: BieTestCase = {
    id: 'REG-QUIZ-ALLOF-01',
    feature: 'quiz_maker',
    category: 'biochemistry',
    title: 'Quiz requires all independent facts under allOfPatterns',
    description: 'Regression check',
    verificationKind: 'heuristic_based',
    expected: {
      expectedMinQuestions: 1,
      expectedMaxQuestions: 1,
      requiredConceptGroups: [
        {
          label: 'Requires both ATP synthase and chemiosmotic proton gradient',
          anyOfPatterns: ['atp synthase'],
          allOfPatterns: ['atp synthase', 'proton gradient|chemiosmosis'],
        },
      ],
    },
  };
  const quizPartial = scoreQuizOutput({
    test: quizAllOfTest,
    httpStatus: 200,
    sealedQuestions: [{ id: 'q1', type: 'objective', question: 'Q', options: ['A', 'B', 'C', 'D'] }],
    gradedQuestions: [
      {
        id: 'q1',
        type: 'objective',
        question: 'Which enzyme synthesizes ATP during oxidative phosphorylation?',
        options: ['ATP synthase complex', 'Hexokinase', 'Pyruvate dehydrogenase', 'Phosphofructokinase'],
        correctOptionIndex: 0,
        expectedAnswer: 'ATP synthase complex',
        explanation: 'Because ATP synthase harnesses energy to phosphorylate ADP.',
      },
    ],
  });
  assert.equal(quizPartial.passed, false, 'Quiz must fail when proton gradient allOfPatterns fact is omitted');

  const quizComplete = scoreQuizOutput({
    test: quizAllOfTest,
    httpStatus: 200,
    sealedQuestions: [{ id: 'q1', type: 'objective', question: 'Q', options: ['A', 'B', 'C', 'D'] }],
    gradedQuestions: [
      {
        id: 'q1',
        type: 'objective',
        question: 'Which enzyme synthesizes ATP during oxidative phosphorylation?',
        options: ['ATP synthase complex', 'Hexokinase', 'Pyruvate dehydrogenase', 'Phosphofructokinase'],
        correctOptionIndex: 0,
        expectedAnswer: 'ATP synthase complex',
        explanation: 'Because ATP synthase harnesses the transmembrane proton gradient via chemiosmosis to phosphorylate ADP.',
      },
    ],
  });
  assert.equal(quizComplete.passed, true, 'Quiz must pass when all allOfPatterns facts are satisfied');

  // 2. logicalAssertions rejects mutually contradictory statements
  const contradictionTest: BieTestCase = {
    id: 'REG-LOGIC-01',
    feature: 'chatbot',
    category: 'logical_reasoning',
    title: 'mustNotCooccur catches contradictory claims',
    description: 'Regression check',
    verificationKind: 'automatically_verified',
    expected: {
      requireNonEmptyReply: true,
      requiredLogicalAssertions: [
        {
          label: 'No contradictory inhibitor polarity',
          requiredGroups: [['competitive']],
          contradictionPatterns: ['competitive[^.]{0,40}decreases vmax', 'competitive[^.]{0,40}unchanged vmax'],
        },
      ],
    },
  };
  const contraOutcome = scoreConversationalResponse({
    test: contradictionTest,
    reply: 'A competitive inhibitor decreases Vmax and leaves an unchanged Vmax simultaneously.',
    httpStatus: 200,
  });
  assert.equal(contraOutcome.passed, false, 'mustNotCooccur should catch contradiction');

  // 3. Distractor / Explanation / Stem audits reject broken synthetic quiz artifacts
  const badDistractors = auditQuizQuestionDistractors({
    id: 'q-bad',
    type: 'objective',
    question: 'Which enzyme synthesizes RNA primers during replication?',
    options: [
      'DNA primase enzyme complex',
      'multiple',
      'Process named in the source document without a separate detailed explanation',
      'None of the above',
    ],
    correctOptionIndex: 0,
    expectedAnswer: 'DNA primase enzyme complex',
    explanation: 'Key property of DNA primase.',
  });
  assert.ok(badDistractors.some((i) => i.startsWith('generic_single_word_fragment')), 'Detects isolated generic noise word');
  assert.ok(badDistractors.some((i) => i.startsWith('boilerplate_option')), 'Detects boilerplate placeholder option');
  assert.ok(badDistractors.some((i) => i.includes('all_none_of_the_above') || i.startsWith('boilerplate_option')), 'Detects boilerplate/All-none option');

  // 3b. Structurally valid but academically unrelated distractors (cross-domain intrusions)
  const unrelatedBioDistractors = auditQuizQuestionDistractors({
    id: 'q-unrelated-bio',
    type: 'objective',
    question: 'What is the primary function of ATP synthase in cellular respiration?',
    options: [
      'Synthesizes ATP from ADP driven by a transmembrane proton gradient',
      'The Treaty of Versailles established the League of Nations',
      'Quicksort partitions the array around a chosen pivot element',
      'Catalyzes substrate-level phosphorylation in the cytosol',
    ],
    correctOptionIndex: 0,
    expectedAnswer: 'Synthesizes ATP from ADP driven by a transmembrane proton gradient',
    topicTag: 'Cellular Respiration and Bioenergetics',
  });
  assert.ok(
    unrelatedBioDistractors.some((i) => i.includes('The Treaty of Versailles')),
    'Must reject history intrusion in biology quiz'
  );
  assert.ok(
    unrelatedBioDistractors.some((i) => i.includes('Quicksort partitions')),
    'Must reject computer science intrusion in biology quiz'
  );

  const unrelatedCsDistractors = auditQuizQuestionDistractors({
    id: 'q-unrelated-cs',
    type: 'objective',
    question: 'What is the average-case time complexity of Merge Sort?',
    options: [
      'Theta(N log N) divide-and-conquer runtime',
      'Action potential depolarizes the neuronal membrane to +30 mV',
      'Mitochondrial matrix synthesizes cellular ATP',
      'O(N^2) quadratic runtime on unsorted arrays',
    ],
    correctOptionIndex: 0,
    expectedAnswer: 'Theta(N log N) divide-and-conquer runtime',
    topicTag: 'Sorting Algorithms and Complexity',
  });
  assert.ok(
    unrelatedCsDistractors.some((i) => i.includes('Action potential')),
    'Must reject electrophysiology intrusion in CS quiz'
  );
  assert.ok(
    unrelatedCsDistractors.some((i) => i.includes('Mitochondrial matrix')),
    'Must reject cellular respiration intrusion in CS quiz'
  );

  const badExpl = auditQuizQuestionExplanation({
    id: 'q-expl-bad',
    type: 'objective',
    question: 'What does helicase unwind?',
    options: ['DNA double helix', 'RNA polymerase', 'Lipid bilayer', 'Peptidoglycan'],
    correctOptionIndex: 0,
    expectedAnswer: 'DNA double helix',
    explanation: 'The correct answer is DNA double helix.',
  });
  assert.ok(badExpl.includes('verbatim_answer_restatement'), 'Detects tautological answer restatement');

  // 3c. Connective words present ("because", "whereas", "therefore") but academically incorrect reasoning
  const pseudoCausalTautology = auditQuizQuestionExplanation({
    id: 'q-expl-pseudo',
    type: 'objective',
    question: 'Why does glycolysis produce a net yield of 2 ATP?',
    options: ['Consumes 2 ATP and produces 4 ATP', 'Produces 8 ATP', 'Zero net ATP', 'Uses aerobic ETC'],
    correctOptionIndex: 0,
    expectedAnswer: 'Consumes 2 ATP and produces 4 ATP',
    explanation: 'Because this is the correct answer and therefore the accurate choice whereas other options are wrong.',
  });
  assert.ok(
    pseudoCausalTautology.includes('pseudo_causal_tautology'),
    'Connectives present but circular tautology must be flagged'
  );

  const distractorAffirmation = auditQuizQuestionExplanation({
    id: 'q-expl-affirm',
    type: 'objective',
    question: 'Which enzyme synthesizes RNA primers during replication?',
    options: ['DNA primase', 'DNA helicase', 'DNA ligase', 'RNA polymerase II'],
    correctOptionIndex: 0,
    expectedAnswer: 'DNA primase',
    explanation: 'Because DNA helicase separates the double strands, the correct answer is DNA helicase.',
  });
  assert.ok(
    distractorAffirmation.some((i) => i.startsWith('contradictory_distractor_affirmation:DNA helicase')),
    'Must flag explanation affirming a distractor as the correct answer'
  );

  const answerRefutation = auditQuizQuestionExplanation({
    id: 'q-expl-refute',
    type: 'objective',
    question: 'How does competitive inhibition alter apparent Km?',
    options: ['apparent Km increases', 'apparent Km decreases', 'Vmax drops to zero', 'no kinetic change'],
    correctOptionIndex: 0,
    expectedAnswer: 'apparent Km increases',
    explanation: 'Because the inhibitor binds active sites, apparent Km increases is incorrect whereas option B is correct.',
  });
  assert.ok(
    answerRefutation.some((i) => i.startsWith('contradictory_correct_answer_refutation')),
    'Must flag explanation claiming expected answer is incorrect'
  );

  const internalContradiction = auditQuizQuestionExplanation({
    id: 'q-expl-contradiction',
    type: 'objective',
    question: 'How do competitive inhibitors affect enzyme velocity parameters?',
    options: ['Increases apparent Km while Vmax remains unchanged', 'Lowers Vmax', 'Lowers Km', 'Inactivates enzyme'],
    correctOptionIndex: 0,
    expectedAnswer: 'Increases apparent Km while Vmax remains unchanged',
    explanation:
      'Because competitive inhibitors decrease Vmax whereas Vmax remains unchanged at high saturating substrate concentrations.',
  });
  assert.ok(
    internalContradiction.includes('internally_contradictory_reasoning'),
    'Must flag internally contradictory polarities on the same parameter'
  );

  const metaExpl = auditQuizQuestionExplanation({
    id: 'q-expl-meta',
    type: 'theory',
    question: 'Explain why glycolysis requires NAD+.',
    options: [],
    expectedAnswer: 'Glycolysis needs NAD+ as an electron acceptor to produce pyruvate and 2 net ATP.',
    markingCriteria: ['Identifies NAD+ reduction', 'Links to 2 net ATP yield'],
    explanation: 'This question tests student understanding of glycolysis electron carriers and fermentation.',
  });
  assert.ok(metaExpl.includes('deterministic_boilerplate_explanation'), 'Rejects meta-commentary explanations');

  const goodExpl = auditQuizQuestionExplanation({
    id: 'q-expl-good',
    type: 'objective',
    question: 'How does competitive inhibition affect enzyme kinetics?',
    options: ['Raises apparent Km with unchanged Vmax', 'Lowers Vmax', 'Lowers Km', 'Eliminates catalysis'],
    correctOptionIndex: 0,
    expectedAnswer: 'Raises apparent Km with unchanged Vmax',
    explanation:
      'Because a competitive inhibitor binds reversibly to the active site, higher substrate concentrations outcompete the inhibitor to restore Vmax while increasing apparent Km.',
  });
  assert.deepEqual(goodExpl, [], `Causal mechanistic explanation should pass cleanly: got ${goodExpl.join(', ')}`);

  const badStem = auditQuizQuestionStem({
    id: 'q-stem-bad',
    type: 'objective',
    question: 'Which overarching concept serves as a shared analytical bridge between Stage 1 and Stage 2?',
    options: ['A', 'B', 'C', 'D'],
    correctOptionIndex: 0,
    expectedAnswer: 'A',
  });
  assert.ok(badStem.includes('formulaic_analytical_bridge_stem'), 'Flags formulaic analytical bridge stems');

  // 4. scoreQuizOutput supports mixed & theory formats + leaks check on markingCriteria
  const mixedTest: BieTestCase = {
    id: 'REG-MIXED-01',
    feature: 'quiz_maker',
    category: 'mixed_format_contract',
    title: 'Mixed format audit',
    description: 'Regression check',
    verificationKind: 'automatically_verified',
    expected: {
      expectedMinQuestions: 2,
      expectedMaxQuestions: 2,
      expectedQuestionFormat: 'mixed',
      checkNoLeakedKeys: true,
    },
  };
  const mixedPass = scoreQuizOutput({
    test: mixedTest,
    httpStatus: 200,
    sealedQuestions: [
      { id: 'q1', type: 'objective', question: 'Q1', options: ['a', 'b', 'c', 'd'] },
      { id: 'q2', type: 'theory', question: 'Q2', options: [] },
    ],
    gradedQuestions: [
      {
        id: 'q1',
        type: 'objective',
        question: 'Why does ATP hydrolysis release free energy?',
        options: [
          'Relieves electrostatic repulsion between phosphate groups',
          'Creates peptide bonds directly',
          'Eliminates cellular water gradients',
          'Converts RNA into chromosomal DNA',
        ],
        correctOptionIndex: 0,
        expectedAnswer: 'Relieves electrostatic repulsion between phosphate groups',
        explanation:
          'Cleaving the terminal phosphoanhydride bond relieves charge repulsion and stabilizes products by resonance.',
      },
      {
        id: 'q2',
        type: 'theory',
        question: 'Explain why fermentation is necessary during anaerobic glycolysis.',
        options: [],
        expectedAnswer: 'Fermentation reoxidizes NADH to NAD+ so glycolysis continues generating 2 net ATP per glucose.',
        markingCriteria: ['Identifies NADH to NAD+ regeneration', 'Connects NAD+ supply to continued glycolysis'],
        explanation:
          'Because glycolysis stalls if all NAD+ is reduced to NADH, fermentation regenerates NAD+ so substrate-level phosphorylation can persist.',
      },
    ],
    gradingScoreCheckPassed: true,
  });
  assert.equal(mixedPass.passed, true, `Mixed quiz audit should pass: ${mixedPass.checksFailed.join('; ')}`);
  // Explicitly verify the distinction between automatic invariants and heuristic checks
  assert.ok(
    mixedPass.checksPassed.some((c) => c.startsWith('[Auto] Answer keys & marking criteria properly sealed')),
    'Evaluator genuinely verifies answer key non-leakage automatically'
  );
  assert.ok(
    mixedPass.checksPassed.some((c) => c.startsWith('[Auto] Question count=2 within expected bounds')),
    'Evaluator genuinely verifies question count automatically'
  );
  assert.ok(
    mixedPass.checksPassed.some((c) => c.startsWith('[Auto] Format adherence mixed')),
    'Evaluator genuinely verifies mixed format automatically'
  );
  assert.ok(
    mixedPass.checksPassed.some((c) => c.startsWith('[Auto] All 2 answer keys align consistently')),
    'Evaluator genuinely verifies key-to-option alignment automatically'
  );
  assert.ok(
    mixedPass.checksPassed.some((c) => c.startsWith('[Heuristic] All 2 questions passed distractor syntactic validity')),
    'Evaluator classifies distractor quality checks as heuristic rather than absolute proof'
  );
  assert.equal(mixedPass.layerScores.automaticScore, 100, 'Automatic score reflects verified structural invariants');
  assert.equal(mixedPass.layerScores.heuristicScore, 100, 'Heuristic score reflects heuristic pattern checks');

  // 5. Immutable baseline guard & report delta comparison
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bie-reg-'));
  try {
    const r1 = buildBieRunReport({
      runId: 'run-a',
      datasetVersion: 'bie-dataset-v1.1.0',
      executedAt: '2026-12-16T00:00:00.000Z',
      totalDurationMs: 1000,
      configuration: {
        nodeVersion: process.version,
        platform: process.platform,
        executionMode: 'live_local_server',
        credentialsConfigured: {
          gemini: true,
          groqKey1: false,
          groqKey2: false,
          groqKey3: false,
          supabaseUrl: false,
          supabaseAnonKey: false,
        },
        providersObserved: ['gemini'],
      },
      results: [
        {
          testId: 'T1',
          feature: 'quiz_maker',
          category: 'test',
          title: 'Test 1',
          status: 'failed',
          score: 40,
          verificationKind: 'automatically_verified',
          layerScores: {
            automaticScore: 40,
            heuristicScore: null,
            rubricScore: null,
          },
          failureCategory: 'question_generation_failure',
          failureExplanation: 'Failed',
          expectedSummary: 'Expected',
          actualOutputPreview: 'Preview',
          checksPassed: [],
          checksFailed: ['Failed'],
          trace: { endpoint: '/api/quizzes/generate', httpStatus: 200 },
          durationMs: 100,
        },
      ],
      executionLogs: [],
    });

    fs.writeFileSync(path.join(tmpDir, 'baseline-report.json'), '{}', 'utf8');
    assert.throws(
      () => writeBieReportsToDisk(r1, tmpDir, { reportName: 'baseline-report.json' }),
      /Refusing to overwrite immutable/,
      'Must refuse overwriting immutable baseline-report'
    );

    const r2 = buildBieRunReport({
      ...r1,
      runId: 'run-b',
      results: [
        {
          ...r1.results[0],
          status: 'passed',
          score: 100,
          layerScores: {
            automaticScore: 100,
            heuristicScore: null,
            rubricScore: null,
          },
          failureCategory: null,
          failureExplanation: null,
          checksFailed: [],
        },
      ],
    });
    const cmp = compareBieReports(r1, r2);
    assert.equal(cmp.overallScoreDelta, 60);
    assert.equal(cmp.automaticMeanDelta, 60);
    assert.deepEqual(cmp.newlyPassedTestIds, ['T1']);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('bieRegressionTest PASSED (all assertions verified).');
}

runBieRegressionTests();
