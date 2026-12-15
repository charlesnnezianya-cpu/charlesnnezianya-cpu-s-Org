import assert from 'node:assert/strict';
import {
  analyzeDocumentIntelligence,
  chunkDocumentText,
  extractKeywords,
  extractMatchingStructuredHighlights,
  normalizeText,
  retrieveRelevantPassages,
  segmentParagraphs,
  smartSentenceSplit,
} from './documentEngine.ts';
import {
  buildLatentTopicModel,
  extractStructuredTablesAndCleanText,
  extractYakeKeyphrases,
  segmentUnitsByTopicDepth,
} from './cognitiveNlp.ts';
import { reconstructKnowledgeHierarchy } from './condensationEngine.ts';
import {
  UniversalVisualPlanner,
  StructuredEducationalRenderer,
} from './universalVisualEngine.ts';
import { COS_102_PROBLEM_SOLVING_DOC } from './cos102TestFixture.ts';

function runDocumentEngineTests() {
  console.log('[DocumentEngine Test Suite] Starting validation tests...');

  // 1. Text Normalization Test
  const rawInput = '  Hello   World! \r\n\r\n  This is a \u0000test document.  ';
  const normalized = normalizeText(rawInput);
  const normPass = normalized === 'Hello World!\n\nThis is a test document.';
  assert.ok(normPass, 'Normalization should clean control characters and whitespace');
  console.log(`Test 1 [Text Normalization]: PASS (Result: "${normalized}")`);

  // 2. Paragraph Segmentation Test
  const multiPara = 'Paragraph one here.\n\nParagraph two here.\n\n\nParagraph three here.';
  const paras = segmentParagraphs(multiPara);
  const paraPass =
    paras.length === 3 &&
    paras[0] === 'Paragraph one here.' &&
    paras[2] === 'Paragraph three here.';
  assert.ok(paraPass);
  console.log(`Test 2 [Paragraph Segmentation]: PASS (Count: ${paras.length})`);

  // 3. Chunk Boundaries & Overlap Test
  const docText =
    '[Page 1]\nPhotosynthesis is the process used by plants to convert light energy into chemical energy.\n\n[Page 2]\nThe Calvin cycle is part of photosynthesis that occurs in the stroma of chloroplasts.';
  const chunks = chunkDocumentText('doc-101', 'user-abc', docText, 120, 30);
  const chunkPass = chunks.length >= 2 && chunks[0].pageNumber === 1 && chunks[1].pageNumber === 2;
  assert.ok(chunkPass);
  console.log(`Test 3 [Chunk Boundaries & Page Preservation]: PASS (Chunks created: ${chunks.length})`);

  // 4. Keyword Extraction Test
  const kwText = 'Mitochondria produce adenosine triphosphate (ATP) through cellular respiration.';
  const keywords = extractKeywords(kwText, 5);
  const kwPass =
    keywords.includes('mitochondria') ||
    keywords.includes('adenosine') ||
    keywords.includes('triphosphate');
  assert.ok(kwPass);
  console.log(`Test 4 [Keyword Extraction]: PASS (Keywords: ${keywords.join(', ')})`);

  // 5. Retrieval Relevance Test
  const sampleChunks = [
    {
      documentId: 'doc-101',
      userId: 'user-abc',
      pageNumber: 1,
      chunkPosition: 0,
      originalText:
        'Mitochondria are known as the powerhouses of the cell, generating ATP via cellular respiration.',
      keywords: ['mitochondria', 'powerhouses', 'cell', 'atp', 'respiration'],
    },
    {
      documentId: 'doc-101',
      userId: 'user-abc',
      pageNumber: 2,
      chunkPosition: 1,
      originalText:
        'Ribosomes synthesize proteins by translating messenger RNA sequences.',
      keywords: ['ribosomes', 'synthesize', 'proteins', 'mrna'],
    },
  ];
  const results = retrieveRelevantPassages(
    'What do mitochondria generate?',
    sampleChunks,
    'user-abc',
    'doc-101',
    1
  );
  assert.ok(results.length === 1 && results[0].chunk.documentId === 'doc-101' && results[0].score > 0);
  console.log(
    `Test 5 [Retrieval Relevance]: PASS (Matched text: "${results[0].chunk.originalText.slice(0, 30)}...")`
  );

  // 6. Empty Documents & Malformed Input Test
  const emptyChunks = chunkDocumentText('doc-102', 'user-abc', '   ');
  const emptyResults = retrieveRelevantPassages('', [], 'user-abc');
  assert.ok(emptyChunks.length === 0 && emptyResults.length === 0);
  console.log('Test 6 [Empty Documents & Malformed Input]: PASS');

  // 7. User / Document Isolation Test
  const isolatedResults = retrieveRelevantPassages(
    'mitochondria',
    sampleChunks,
    'unauthorized-user-xyz',
    'doc-101',
    5
  );
  assert.equal(isolatedResults.length, 0);
  console.log('Test 7 [User / Document Authorization Isolation]: PASS');

  // 8. Unified Document Intelligence Profile + Content-Hash Caching + Structured Highlights
  const richScienceDoc = `[Page 1]
## Classical Mechanics & Forces
Momentum is defined as the product of mass and velocity of a moving body.
Newton's Second Law states that F = ma, where F is net force in N, m is mass in kg, and a is acceleration in m/s^2.
Types of forces include gravitational force, frictional force, and normal force.
Increased friction causes greater thermal energy dissipation during sliding motion.

[Page 2]
## Work and Kinetic Energy
Kinetic Energy: KE = 0.5mv^2, where m is object mass in kg and v is speed in m/s.
Unlike static friction, kinetic friction opposes the ongoing relative motion of surfaces in contact.`;

  const profileA = analyzeDocumentIntelligence(richScienceDoc, {
    title: 'Mechanics Lecture',
  });
  const profileB = analyzeDocumentIntelligence(richScienceDoc, {
    title: 'Mechanics Lecture',
  });

  assert.strictEqual(
    profileA,
    profileB,
    'analyzeDocumentIntelligence must return identical cached profile for unchanged text'
  );
  assert.equal(profileA.subjectArea, 'Physics');
  assert.ok(profileA.definitions.some((d) => d.term === 'Momentum'));
  assert.ok(profileA.formulas.some((f) => f.expressionOrStructure.includes('F = ma')));
  assert.ok(profileA.classifications.length >= 1, 'Should extract classification list');
  assert.ok(profileA.causeEffects.length >= 1, 'Should extract cause-effect link');
  assert.ok(profileA.distinctions.length >= 1, 'Should extract contrast distinction');

  const highlights = extractMatchingStructuredHighlights(
    [
      {
        id: 'doc-phys-1',
        userId: 'user-abc',
        title: 'Mechanics Lecture',
        type: 'PDF',
        extractedText: richScienceDoc,
      },
    ],
    'What is the formula for Kinetic Energy KE?',
    2
  );
  assert.ok(
    highlights.some((h) => h.includes('KE = 0.5mv²')),
    'Structured highlight helper should surface matching formula cleanly'
  );
  console.log('Test 8 [Unified Intelligence Profile, Caching & RAG Highlights]: PASS');

  // 9. Structured Table Extraction (Markdown Pipe & TSV)
  const tableDoc = `## Economic Policy Instruments
Table 1: Macroeconomic Policy Comparison
| Instrument | Authority | Primary Mechanism |
| --- | --- | --- |
| Monetary Policy | Central Bank | Open market operations and policy rate |
| Fiscal Policy | Legislature | Public spending and taxation rates |`;
  const { tables, proseSafeText } = extractStructuredTablesAndCleanText(tableDoc, (line) =>
    line.startsWith('## ') ? line.replace(/^##\s+/, '') : null
  );
  assert.equal(tables.length, 1, 'Should extract Markdown table cleanly');
  assert.equal(tables[0].headers.length, 3);
  assert.equal(tables[0].rows.length, 2);
  assert.ok(!proseSafeText.includes('| --- |'), 'Separator pipes should not pollute proseSafeText');
  assert.ok(proseSafeText.includes('Central Bank'), 'Prose conversion must retain table facts');
  console.log('Test 9 [Structured Markdown & Tabular Extraction]: PASS');

  // 10. YAKE Statistical Keyphrase Extraction
  const yakeText = `Quantum entanglement links particle states instantaneously across arbitrary spatial separations.
When observers measure entangled photons, spin correlations violate Bell inequalities predictably.
Quantum computing leverages quantum entanglement and quantum superposition for exponential parallelism.`;
  const yakePhrases = extractYakeKeyphrases(yakeText, 6);
  assert.ok(
    yakePhrases.some((p) => /quantum entanglement/i.test(p)),
    `YAKE must extract multi-word domain phrase (got: ${yakePhrases.join(', ')})`
  );
  console.log('Test 10 [Statistical YAKE Keyphrase Extraction]: PASS');

  // 11. Deterministic NMF Topic Modeling & TextTiling Depth Segmentation
  const topicUnits = [
    'Microeconomics analyzes individual consumer utility and household demand curves across competitive markets.',
    'Price elasticity of demand measures how quantity demanded responds to relative changes in market price.',
    'Marginal utility diminishes as consumers consume additional units of identical economic goods.',
    'Organic chemistry examines covalent carbon bonding, functional groups, and stereochemical isomerism.',
    'Nucleophilic substitution reactions replace leaving groups on saturated tetrahedral carbon atoms cleanly.',
    'Aromatic benzene rings stabilize delocalized pi electrons across conjugated planar orbitals.',
    'Constitutional jurisprudence interprets fundamental civil liberties and judicial review doctrines.',
    'Separation of powers divides legislative, executive, and judicial authority across public institutions.',
    'Procedural due process requires impartial adjudication and fair notice before rights deprivation.',
  ].map((text) => ({
    text,
    formattedText: text,
    tokens: new Set(text.toLowerCase().match(/[a-z]{3,}/g) || []),
  }));
  const nmf = buildLatentTopicModel(topicUnits, 3);
  assert.equal(nmf.numTopics, 3, 'NMF should build K=3 deterministic latent topics');
  assert.equal(nmf.unitVectors.length, topicUnits.length);
  const segments = segmentUnitsByTopicDepth(topicUnits, nmf);
  assert.ok(
    segments.length >= 2,
    `TextTiling + NMF should detect topic shifts cleanly (segments: ${segments.length})`
  );
  console.log('Test 11 [Deterministic NMF Topic Model & TextTiling Segmentation]: PASS');

  // 12. Sentence Boundary Integrity with Scientific Units & Acronyms
  const bioUnitsText =
    'Normal fasting blood glucose is 5.5 mmol/L. It also stimulates cellular uptake of carbohydrates. Cellular energy is stored in ATP. Mitochondria synthesize ATP efficiently.';
  const sentences = smartSentenceSplit(bioUnitsText);
  assert.equal(sentences.length, 4, 'Must split into exactly 4 sentences without swallowing periods at mmol/L. or ATP.');
  assert.ok(sentences[0].includes('5.5 mmol/L.'), 'Sentence 1 must retain 5.5 mmol/L.');
  assert.ok(sentences[1].startsWith('It also'), 'Sentence 2 must begin with It also');
  console.log('Test 12 [Sentence Boundary Integrity & Scientific Units]: PASS');

  // 13. Subtopic Non-Promotion & Heading Hierarchy Preservation
  const hierarchicalText = `[Page 1]
# Computer Systems Architecture
## Central Processing Unit
The CPU executes instructions through fetch-decode-execute cycles.
### Arithmetic Logic Unit
The ALU performs integer arithmetic and bitwise logic operations.
### Control Unit
The control unit coordinates instruction flow and bus signals.

## Memory Hierarchy
Registers provide the fastest access times inside the processor die.`;

  const hierProfile = analyzeDocumentIntelligence(hierarchicalText, {
    title: 'Computer Architecture Notes',
  });
  const hierarchy = reconstructKnowledgeHierarchy(hierProfile);
  assert.equal(hierarchy.topics.length, 2, 'Must have exactly 2 main topics (CPU and Memory Hierarchy)');
  const cpuTopic = hierarchy.topics.find((t) => t.heading.includes('Central Processing Unit'));
  assert.ok(cpuTopic, 'CPU must be a main topic');
  assert.ok(cpuTopic.subtopics.length >= 2, 'ALU and Control Unit must be subtopics under CPU, not promoted to root topics');
  console.log('Test 13 [Subtopic Non-Promotion & Knowledge Hierarchy]: PASS');

  // 14. Document Title Resolution (Meaningful Filename vs Generic Filename)
  const genericDoc = `[Page 1]
# Introduction to Database Systems
Relational database management systems organize data into structured tables with primary and foreign keys.`;
  const genericProfile = analyzeDocumentIntelligence(genericDoc, {
    title: 'untitled_document.pdf',
  });
  assert.equal(genericProfile.title, 'Introduction to Database Systems', 'Generic filename should resolve to document title banner');

  const namedDoc = `[Page 1]
## Light Reactions
Photosynthesis converts solar photons into chemical energy.`;
  const namedProfile = analyzeDocumentIntelligence(namedDoc, {
    title: 'Photosynthesis_Lecture_02.pdf',
  });
  assert.equal(namedProfile.title, 'Photosynthesis Lecture 02', 'Meaningful filename must not be replaced by subsection heading');
  console.log('Test 14 [Document Title Resolution]: PASS');

  // 15. Space-Aligned PDF Comparison Table Parsing
  const rawSpaceTable = `Comparing Classical Mechanics and Special Relativity
Aspect              Classical Mechanics          Special Relativity
Space and Time      Absolute and independent     Relative spacetime continuum
Speed of Light      Variable across frames       Invariant c in all inertial frames
Mass                Constant invariant scalar    Relativistic energy-momentum`;
  const { tables: parsedTables } = extractStructuredTablesAndCleanText(rawSpaceTable);
  assert.ok(parsedTables.length >= 1, 'Must detect multi-space aligned comparison table');
  assert.equal(parsedTables[0].headers.length, 3, 'Must extract 3 column headers');
  assert.ok(parsedTables[0].rows.length >= 3, 'Must extract all comparison rows');
  console.log('Test 15 [Multi-Space Aligned Table Extraction]: PASS');

  // 16. Universal Visual Relevance (Discipline-Aware Selection)
  const osSpec = UniversalVisualPlanner.planVisual(
    'What is an operating system and how does a kernel schedule processes?',
    'Computer Science'
  );
  assert.notEqual(osSpec.visualSubType, 'computer_motherboard', 'OS kernel question must not plan a motherboard');
  const osSvg = StructuredEducationalRenderer.renderSvg(osSpec);
  assert.ok(!osSvg.includes('LGA Socket') && !osSvg.includes('DDR5 Memory DIMM'), 'OS visual must not render motherboard hardware components');

  const moboSpec = UniversalVisualPlanner.planVisual(
    'Describe the computer motherboard components, CPU socket, PCIe slots, and VRM.',
    'Computer Hardware'
  );
  assert.equal(moboSpec.visualSubType, 'computer_motherboard', 'Explicit motherboard prompt must plan motherboard');
  const moboSvg = StructuredEducationalRenderer.renderSvg(moboSpec);
  assert.ok(moboSvg.includes('CPU SOCKET') || moboSvg.includes('VRM HEATSINK'), 'Motherboard prompt must render motherboard SVG');
  console.log('Test 16 [Universal Visual Relevance & Anti-Hardware Slop]: PASS');

  // 17. COS 102 Multi-Section Problem Solving, Numbered Steps Non-Fragmentation, Binary Preservation & Python Concepts
  {
    const cosProfile = analyzeDocumentIntelligence(COS_102_PROBLEM_SOLVING_DOC, {
      title: 'COS 102: Problem Solving in Computing',
    });
    const kr = cosProfile.knowledgeRepresentation;
    assert.ok(kr, 'KnowledgeRepresentation must be populated');
    assert.equal(cosProfile.subjectArea, 'Computer Science');

    // Full readable text must preserve late Python operators and binary literals
    assert.ok(kr.fullReadableText.includes('10 // 3'), 'Must preserve Python floor division example');
    assert.ok(kr.fullReadableText.includes('1110') && kr.fullReadableText.includes('1111'), 'Must preserve binary literals 1110 and 1111');

    // Sequential 1..7 numbered process steps must NOT fragment into 7 root sections
    const krHeadings = kr.sections.map((s) => s.heading);
    assert.ok(
      !krHeadings.some((h) => /^Identify the problem/i.test(h) || /^Evaluate and review/i.test(h)),
      `Numbered 1..7 problem-solving steps must not split into top-level sections: ${krHeadings.join(', ')}`
    );
    assert.ok(
      kr.sections.some((s) => /Python Operators/i.test(s.heading)),
      'Closing Python section must be retained in knowledgeRepresentation.sections'
    );

    // 7-step process must retain all 7 ordered steps
    const sevenStepProc = cosProfile.processes.find((p) => /Seven-Step/i.test(p.heading) || p.steps.length >= 7);
    assert.ok(sevenStepProc && sevenStepProc.steps.length >= 7, `Expected 7-step process intact, got ${sevenStepProc?.steps.length ?? 0}`);

    // 2-entity comparison table (Criterion | Algorithms | Heuristics) must be extracted
    assert.ok(
      cosProfile.tables.some((t) => /Algorithms/i.test(t.headers.join(' ')) && /Heuristics/i.test(t.headers.join(' ')) && t.rows.length >= 4),
      'Must extract 2-entity Algorithms vs Heuristics comparison table'
    );

    // Programming concepts (Python //, **, %, ==, binary) must be extracted
    assert.ok(
      cosProfile.programmingConcepts.some((pc) => /\/\/|\*\*|%|floor division/i.test(`${pc.codeOrExpression || ''} ${pc.explanation}`)),
      'Must extract Python operator concepts cleanly'
    );

    // Advantages & Disadvantages for Flowcharts and Pseudocode must be preserved with distinct polarities
    assert.ok(
      cosProfile.advantagesDisadvantages.some((a) => /flowchart/i.test(a.topic) && a.kind === 'advantage') &&
        cosProfile.advantagesDisadvantages.some((a) => /flowchart/i.test(a.topic) && a.kind === 'disadvantage'),
      'Must extract both advantages and disadvantages for Flowcharts'
    );
    assert.ok(
      cosProfile.advantagesDisadvantages.some((a) => /pseudocode/i.test(a.topic) && a.kind === 'advantage') &&
        cosProfile.advantagesDisadvantages.some((a) => /pseudocode/i.test(a.topic) && a.kind === 'disadvantage'),
      'Must extract both advantages and disadvantages for Pseudocode'
    );
    console.log('Test 17 [COS 102 Full Comprehension, Step Integrity, Advantages/Disadvantages & Python Extraction]: PASS');
  }

  console.log('[DocumentEngine Test Suite] Overall Status: ALL TESTS PASSED SUCCESSFULLY');
  return true;
}

runDocumentEngineTests();


