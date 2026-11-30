import assert from 'node:assert/strict';
import {
  analyzeDocumentIntelligence,
  chunkDocumentText,
  extractKeywords,
  extractMatchingStructuredHighlights,
  normalizeText,
  retrieveRelevantPassages,
  segmentParagraphs,
} from './documentEngine.ts';
import {
  buildLatentTopicModel,
  extractStructuredTablesAndCleanText,
  extractYakeKeyphrases,
  segmentUnitsByTopicDepth,
} from './cognitiveNlp.ts';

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

  console.log('[DocumentEngine Test Suite] Overall Status: ALL TESTS PASSED SUCCESSFULLY');
  return true;
}

runDocumentEngineTests();


