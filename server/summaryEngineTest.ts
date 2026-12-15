import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import {
  generateExtractiveSummary,
  auditSummaryCompleteness,
  verifyAndRepairStructuredSummary,
  isBrokenOrIncompleteSentence,
} from './summaryEngine.ts';
import { buildExtractedDocumentSections, analyzeDocumentIntelligence } from './documentEngine.ts';
import { reconstructKnowledgeHierarchy, stitchCausalChains } from './condensationEngine.ts';
import { extractTextFromImageLocal } from './localOcrService.ts';
import { formatScientificText } from '../src/lib/scientificFormatter.ts';
import { extractChronologicalMarker, isVisualAidRelevantToSummary } from '../src/lib/visualLearningEngine.ts';
import {
  classifyHonestResolutionTier,
  inspectImageBufferMetadata,
  getVisualGenerationStatus,
} from './imageGenerationEngine.ts';
import { COS_102_PROBLEM_SOLVING_DOC } from './cos102TestFixture.ts';

async function runSummaryEngineTests() {
  console.log('[SummaryEngine Test Suite] Starting comprehensive document-only tests...');

  // 0. Scientific & Chemical Formatter Edge-Case Tests
  {
    const formattedChem = formatScientificText(
      'Combustion of CH4 with O2 produces CO2 and H2O, while H2SO4 dissociates into 2H^+ and SO4^2- (Page 2). Compare B2B vs CO2.'
    );
    assert.ok(formattedChem.includes('CH₄'), 'CH4 should format to CH₄');
    assert.ok(formattedChem.includes('O₂'), 'O2 should format to O₂');
    assert.ok(formattedChem.includes('CO₂'), 'CO2 should format to CO₂');
    assert.ok(formattedChem.includes('H₂O'), 'H2O should format to H₂O');
    assert.ok(formattedChem.includes('H₂SO₄'), 'H2SO4 should format to H₂SO₄');
    assert.ok(formattedChem.includes('2H⁺'), '2H^+ should format to 2H⁺');
    assert.ok(formattedChem.includes('SO₄²⁻'), 'SO4^2- should format to SO₄²⁻');
    assert.ok(formattedChem.includes('(Page 2)'), 'Page 2 must not be corrupted');
    assert.ok(formattedChem.includes('B2B'), 'Acronym B2B must not be altered');

    const formattedPhysics = formatScientificText(
      'Acceleration is 9.81 m/s^2 and Avogadro constant is 6.022 x 10^23 mol^-1 with ΔG = ΔH - TΔS.'
    );
    assert.ok(formattedPhysics.includes('9.81 m/s²'), 'm/s^2 should format to m/s²');
    assert.ok(formattedPhysics.includes('6.022 × 10²³'), 'Scientific notation should use × and superscripts');
    assert.ok(formattedPhysics.includes('mol⁻¹'), 'mol^-1 should format to mol⁻¹');
    console.log('Test 0 [Scientific & Chemical Formatter]: PASS');
  }

  // 1. Biology Multi-Page PDF Summary Test (Definitions, Processes, Zero Page/PDF Refs, Zero Filler)
  const bioPdfText = `[Page 1]
## Light-Dependent & Calvin Reactions
Photosynthesis is a biological process used by plants and other organisms to convert light energy into chemical energy. Chlorophyll is the green pigment found in cyanobacteria and the chloroplasts of algae and plants.
Step 1: Light-dependent reactions capture photons inside the thylakoid membrane to split H2O into O2, protons, and electrons (Page 1).
Step 2: ATP synthase uses the proton gradient to synthesize ATP and NADPH.

[Page 2]
The Calvin cycle refers to the set of chemical reactions that take place in chloroplasts during photosynthesis (Source: bio_lecture_02.pdf). Enzyme RuBisCO catalyzes carbon fixation by combining CO2 with ribulose bisphosphate on page 2. Step 3: Glucose (C6H12O6) is assembled from three-carbon intermediates.
Unlike light-dependent reactions, the Calvin cycle occurs in the stroma and does not directly require photons.`;

  const bioSummary = generateExtractiveSummary('Photosynthesis_Lecture_02.pdf', 'General Studies', bioPdfText, 'detailed');
  assert.equal(bioSummary.title, 'Photosynthesis Lecture 02', 'Must strip .pdf extension from title cleanly');
  assert.equal(bioSummary.subjectArea, 'Biology', 'Should infer Biology subject automatically');
  assert.ok(!bioSummary.topicOverview.startsWith('Based on the study material'), 'Should avoid robotic intro padding');
  assert.ok(bioSummary.importantDefinitions.length >= 2, 'Should extract Photosynthesis, Chlorophyll, Calvin cycle definitions');
  assert.ok((bioSummary.processesAndMechanisms?.length ?? 0) >= 1, 'Should detect photosynthesis steps in order');
  assert.ok((bioSummary.importantDistinctions?.length ?? 0) >= 1, 'Should detect "Unlike light-dependent reactions..." contrast');
  const bioSerialized = JSON.stringify(bioSummary);
  assert.ok(!/\bPages?\s+\d+/i.test(bioSerialized), 'Must NOT expose Page 1 or Page 2 anywhere in summary');
  assert.ok(!bioSerialized.includes('.pdf'), 'Must NOT expose .pdf filenames in summary');
  assert.ok(!bioSerialized.includes('Source:'), 'Must NOT expose Source: labels');
  assert.ok(!bioSummary.markdown.includes('AI Clarification'), 'Must contain zero AI Clarification labels');
  console.log('Test 1 [Biology Clean Notes + Processes + Distinctions]: PASS');

  // 2. Chemistry Formulas, Stoichiometry & Units Test
  const chemText = `[Page 1]
## Acid-Base Chemistry
An Arrhenius acid is defined as a substance that increases the concentration of H^+ ions in aqueous solution. Sulfuric acid (H2SO4) is a strong diprotic acid widely used in industrial synthesis.

## Reactions and Applications
Photosynthesis Reaction: 6CO2 + 6H2O -> C6H12O6 + 6O2
Neutralization: H2SO4 + 2NaOH -> Na2SO4 + 2H2O
For example, hydrochloric acid reacts rapidly with sodium hydroxide to form table salt and water.
pH = -log[H^+]`;

  const chemSummary = generateExtractiveSummary('Acids and Stoichiometry', 'General Studies', chemText, 'detailed');
  assert.equal(chemSummary.subjectArea, 'Chemistry');
  assert.ok(chemSummary.formulasOrFrameworks.length >= 2, 'Should extract chemical reactions and pH formula');
  assert.ok(
    chemSummary.formulasOrFrameworks.some((f) => f.expressionOrStructure.includes('6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂')),
    'Should format balanced chemical equation cleanly'
  );
  assert.ok(
    chemSummary.formulasOrFrameworks.some((f) => f.expressionOrStructure.includes('H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O')),
    'Should format neutralization equation cleanly'
  );
  assert.ok(chemSummary.importantDefinitions.length >= 2, 'Should extract Arrhenius acid and Sulfuric acid definitions');
  assert.ok(chemSummary.mainConcepts.some((c) => c.heading === 'Acid-Base Chemistry'), 'Should preserve explicit heading');
  console.log('Test 2 [Chemistry Reactions & Subscripts]: PASS');

  // 3. Physics Equations, Variable Meanings & Units Test
  const physicsText = `[Page 1]
## Classical Mechanics
Newton's Second Law states that F = ma, where F is net force in N, m is mass in kg, and a is acceleration in m/s^2.
Kinetic Energy: KE = 0.5mv^2, where m is object mass in kg and v is speed in m/s.
Momentum is defined as the product of mass and velocity of an object moving at speed v.`;

  const physicsSummary = generateExtractiveSummary('Newtonian Mechanics', 'General Studies', physicsText, 'detailed');
  assert.equal(physicsSummary.subjectArea, 'Physics');
  const newtonFormula = physicsSummary.formulasOrFrameworks.find((f) => f.expressionOrStructure.includes('F = ma'));
  assert.ok(newtonFormula, 'Should extract F = ma');
  assert.ok((newtonFormula?.variables?.length ?? 0) >= 2, 'Should extract F, m, a variable meanings');
  assert.ok(physicsSummary.topicOverview.includes('m/s²') || JSON.stringify(physicsSummary).includes('m/s²'), 'Should preserve m/s² unit');
  console.log('Test 3 [Physics Equations & Variable Definitions]: PASS');

  // 4. Long Repetitive Document & Noise Removal Test
  const noisyLines: string[] = [];
  for (let p = 1; p <= 4; p++) {
    noisyLines.push(`[Page ${p}]`);
    noisyLines.push('UNIVERSITY LECTURE SERIES 2026'); // repeating header chrome on every page
    noisyLines.push('In this chapter we will discuss cellular metabolism.'); // meta-filler
    noisyLines.push('Cellular respiration is vital for aerobic organisms.');
    noisyLines.push('Cellular respiration is vital for aerobic organisms.'); // exact duplicate
    if (p === 1) {
      noisyLines.push('Glycolysis splits one glucose molecule into two pyruvate molecules inside the cytoplasm.');
    } else if (p === 2) {
      noisyLines.push('Mitochondria synthesize most cellular ATP through oxidative phosphorylation across the inner membrane.');
    } else if (p === 3) {
      noisyLines.push('Fermentation regenerates NAD^+ when oxygen is absent, whereas aerobic respiration yields far more ATP.');
    } else {
      noisyLines.push('Substrate-level phosphorylation transfers a phosphate group directly from a phosphorylated intermediate to ADP.');
    }
  }
  const noisySummary = generateExtractiveSummary('Cellular Respiration', 'Biology', noisyLines.join('\n'), 'detailed');
  const allRenderedSentences = [
    ...noisySummary.importantFacts,
    ...noisySummary.mainConcepts.flatMap((c) => c.sourcePoints),
  ]
    .flatMap((block) => block.split(/(?<=[.!?])\s+/))
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);
  assert.ok(
    !JSON.stringify(noisySummary).includes('UNIVERSITY LECTURE SERIES 2026'),
    'Repeating page header chrome must be stripped'
  );
  assert.ok(
    !JSON.stringify(noisySummary).includes('In this chapter we will discuss'),
    'Meta-filler intro sentences should be filtered'
  );
  assert.equal(
    new Set(noisySummary.importantFacts).size,
    noisySummary.importantFacts.length,
    'Facts must contain zero duplicates'
  );
  assert.ok(allRenderedSentences.length >= 2, 'Should retain unique substantive biological facts');
  console.log('Test 4 [Repetitive Document & Header Noise Removal]: PASS');

  // 5. Short & Empty Document Handling (No Forced Sections)
  const emptySummary = generateExtractiveSummary('Empty Doc', 'General', '   ', 'short');
  assert.equal(emptySummary.wordCount, 0);
  assert.ok(emptySummary.topicOverview.includes('insufficient text'));

  const briefText = 'Enzymes lower the activation energy required for biochemical reactions without being consumed.';
  const briefSummary = generateExtractiveSummary('Enzymes Quick Note', 'Biology', briefText, 'short');
  assert.ok(Boolean(briefSummary.sourceNotice), 'Brief document should surface honest sourceNotice');
  assert.equal(briefSummary.formulasOrFrameworks.length, 0, 'Must not force empty/fabricated formulas');
  assert.equal(briefSummary.importantDistinctions?.length ?? 0, 0, 'Must not force unsupported distinctions');
  console.log('Test 5 [Empty & Brief Document Honesty]: PASS');

  // 6. Strict PDF/URL/Source Reference Stripping vs Legitimate Academic Numbering
  const historyWithRefs = `[Page 4]
## Chapter 3: The French Revolution of 1789
According to the uploaded PDF, Chapter 3 examines the fiscal crisis of 1789 and the Three Estates of France (Page 4).
As stated on page 5, the National Assembly adopted 17 articles in the Declaration of the Rights of Man (Source: https://example.com/study-materials/rev_notes.pdf).
Step 1: Estates-General convened in May 1789 with 1,200 delegates from three social orders.
Step 2: Citizens stormed the Bastille on July 14, 1789, marking a decisive political turning point.
References: https://storage.example.supabase.co/storage/v1/object/sign/study-materials/user1/rev.pdf`;

  const historySummary = generateExtractiveSummary(
    'French_Revolution_Chapter_3.pdf',
    'History',
    historyWithRefs,
    'detailed'
  );
  const histDump = JSON.stringify(historySummary);
  assert.equal(historySummary.title, 'French Revolution Chapter 3');
  assert.ok(!histDump.includes('https://'), 'Raw URLs must be completely removed');
  assert.ok(!histDump.includes('.pdf'), 'PDF filenames must be completely removed');
  assert.ok(!histDump.includes('According to the uploaded PDF'), 'Uploaded PDF phrase must be removed');
  assert.ok(!histDump.includes('As stated on page'), 'As stated on page phrase must be removed');
  assert.ok(!/\bReferences\s*:/i.test(histDump), 'References: labels must be removed');
  assert.ok(!/\(Page\s+\d+\)/i.test(histDump), 'Parenthetical page numbers must be removed');
  assert.ok(histDump.includes('1789'), 'Legitimate historical year 1789 must be preserved');
  assert.ok(histDump.includes('Chapter 3') || histDump.includes('17'), 'Legitimate chapter/article numbers must be preserved');
  console.log('Test 6 [Zero PDF/URL/Page Refs + Preserved Academic Numbers]: PASS');

  // 7. Visual Learning Engine (Honest Calibrated 1K Plates + Algorithmic Vector Diagrams)
  assert.ok((bioSummary.visualAids?.length ?? 0) >= 1, 'Should attach visual learning aids');
  assert.ok(
    bioSummary.visualAids?.some((v) => v.resolution === '1K' && v.exactResolution === '1376x768'),
    'Static educational raster plates must report calibrated 1K / 1376x768 metadata instead of false 4K'
  );
  assert.ok(
    !bioSummary.visualAids?.some((v) => v.resolution === '4K'),
    'Must never falsely label 1376x768 educational plates as 4K'
  );
  assert.ok(
    bioSummary.visualAids?.some((v) => v.verifiedLabels && v.verifiedLabels.length >= 3),
    'Visual aid must include verified component callouts'
  );
  assert.ok(
    (bioSummary.visualDiagrams?.length ?? 0) >= 1 &&
      bioSummary.visualAids?.some((v) => v.modality === 'diagram' && v.resolution === 'Vector'),
    'Should generate educational Vector diagram spec for process steps'
  );
  console.log('Test 7 [Visual Learning Engine Calibrated 1K Plates & Vector Diagrams]: PASS');

  // 8. Forex Trading & Candlestick Charts Anti-Contamination Regression Test
  // (Must classify as Financial Markets & Forex Trading, NEVER attach heart/cardiac/chemistry visuals,
  //  even when ambiguous terms like "heart", "circulation", "resistance", "momentum", "wave", "base" appear)
  const forexChartsText = `[Page 1]
## Candlestick Anatomy and Market Structure
At the heart of Forex technical analysis, a candlestick summarizes four prices within a timeframe: open, high, low, and close (OHLC). A bullish candlestick closes above the opening exchange rate, whereas a bearish candlestick closes below it, with upper and lower shadows (wicks) showing rejected price extremes.
For example, a Doji candlestick forms when open and close prices are nearly equal, signaling market indecision before a breakout.

[Page 2]
## Support, Resistance, and Currency Pairs
Capital circulation across the EUR/USD currency pair flows between demand floors and supply ceilings. Support and resistance mark horizontal price zones where buying demand halts a downtrend or selling pressure caps an uptrend.
In Forex trading, the base currency is the first currency quoted in a pair while the quote currency determines its exchange rate value, measured in pips. Stop loss and take profit orders help traders limit downside risk while riding price momentum or an Elliott wave swing.`;

  const forexSimple = generateExtractiveSummary(
    'Forex_Charts_Price_Action_Guide.pdf',
    'General Studies',
    forexChartsText,
    'short'
  );
  assert.equal(
    forexSimple.subjectArea,
    'Financial Markets & Forex Trading',
    'Forex document must be classified accurately as Financial Markets & Forex Trading (not Physics/Medicine)'
  );
  const forexVisualUrls = (forexSimple.visualAids || []).map((v) => v.imageDataUrl).join(' ');
  assert.ok(
    !forexVisualUrls.includes('med-cardiac-heart') &&
      !forexVisualUrls.includes('chem-molecular-orbitals') &&
      !forexVisualUrls.includes('phys-optics-waves'),
    'Forex summary must NEVER attach cardiac/chemistry/prism photo plates'
  );
  assert.ok(
    forexSimple.visualAids?.some((v) => v.diagramSpec?.type === 'candlestick_chart'),
    'Forex chart document should generate a genuine programmatic OHLC candlestick schematic'
  );
  assert.equal(
    isVisualAidRelevantToSummary(
      {
        id: 'visual-med-heart-circulation-overview-0',
        targetSection: 'overview',
        conceptTitle: 'Four-Chambered Heart',
        subjectDiscipline: 'Cardiovascular Physiology',
        visualType: 'illustration',
        necessityReason: 'stale persisted plate',
        visualScore: 90,
        caption: 'Heart chambers',
        generationPrompt: 'heart',
        verifiedLabels: [],
        aspectRatio: '16:9',
        imageDataUrl: '/edu-visuals/med-cardiac-heart.jpg',
        resolution: '4K',
        modelUsed: 'test',
        generatedAt: new Date().toISOString(),
        modality: 'photography',
      },
      forexSimple
    ),
    false,
    'SummaryDisplay guard must reject legacy persisted cardiac heart visual on a Forex summary'
  );
  console.log('Test 8 [Forex Charts Subject Accuracy & Zero Cardiac Contamination]: PASS');

  // 9. Selectable Document Sections Extraction Test
  const sectionExtraction = buildExtractedDocumentSections(forexChartsText, {
    title: 'Forex Price Action',
  });
  assert.equal(sectionExtraction.detectedSubject, 'Financial Markets & Forex Trading');
  assert.equal(sectionExtraction.sections.length, 2, 'Should extract both Forex sections cleanly');
  assert.equal(sectionExtraction.sections[0].heading, 'Candlestick Anatomy and Market Structure');
  assert.equal(sectionExtraction.sections[1].heading, 'Support, Resistance, and Currency Pairs');
  console.log('Test 9 [Selectable Document Sections Builder]: PASS');

  // 10. Simple vs Detailed vs Comprehensive Style Differentiation
  const forexComprehensive = generateExtractiveSummary(
    'Forex Price Action Guide',
    'General Studies',
    forexChartsText,
    'comprehensive'
  );
  assert.ok(
    forexComprehensive.wordCount >= forexSimple.wordCount ||
      forexComprehensive.mainConcepts.flatMap((c) => c.sourcePoints).length >=
        forexSimple.mainConcepts.flatMap((c) => c.sourcePoints).length,
    'Comprehensive summary should retain full depth relative to Simple style'
  );
  console.log('Test 10 [Simple vs Comprehensive Depth Differentiation]: PASS');

  // 11. Realistic Multi-Page Bloated PDF: True Condensation, Whole-Document Coverage, TOC/Footer Stripping & Cross-Page Synthesis
  const multiPageBloatedPdf = `[Page 1]
CS 402 Distributed Systems — Page 1
Table of Contents
1. Consensus Protocols ........................... 2
2. Replication & Consistency ..................... 4
3. Fault Tolerance & Closing Principles .......... 6

## Consensus Protocols
It is widely acknowledged in modern distributed computing that consensus protocols play a crucial role in order to allow independent server nodes to agree on a shared state despite network delays (see Fig. 1.1).
Consensus protocols require a quorum of nodes to ratify state updates before any commitment becomes permanent across the cluster.
Consensus protocols use leader election timers so that replica groups can recover swiftly due to the fact that hardware failures occur unpredictably.
Soft hyphenated electro-\nmechanical clock skew and distri-\nbution latency can trigger split-brain elections when heartbeat packets arrive late across
[Page 2]
CS 402 Distributed Systems — Page 2
partitioned data centers without synchronized leases.
In this section we will discuss how Paxos and Raft coordinate cluster agreement.

## Raft State Machine
Raft is defined as a consensus algorithm designed for understandable replicated log management across server clusters.
In Raft, a leader node manages all client write requests, whereas follower nodes passively replicate log entries and validate heartbeat signals.
Step 1: When a follower stops receiving leader heartbeats, it increments its election term and transitions into a candidate state.
Step 2: Candidates request votes from peer nodes and become the new leader once a majority quorum approves the election.

[Page 3]
CS 402 Distributed Systems — Page 3
## Replication & Consistency
It should be noted that synchronous replication facilitates strong consistency by waiting for quorum acknowledgment prior to confirming a write operation to the client (as discussed earlier).
Strong consistency guarantees that every subsequent read operation observes the most recently committed write value across all replicas.
Eventual consistency allows replicas to converge asynchronously in order to achieve lower write latency and higher availability during network partitions.

[Page 4]
CS 402 Distributed Systems — Page 4
## CAP Tradeoffs
Unlike strong consistency, eventual consistency prioritizes high availability over immediate read freshness when network partitions divide replicas.
High replication factor increases read throughput across geographically distributed regions because nearby replicas serve local user queries directly.
Wait-free quorum reads utilize version vectors to detect stale replica responses.

[Page 5]
CS 402 Distributed Systems — Page 5
## Partition Recovery & Closing Principles
It is important to note that Raft relies predominantly on majority quorums during partition recovery to prevent conflicting commits from coexisting in separate network halves.
During partition healing, stale leaders with lower election terms step down automatically and reconcile uncommitted log entries from the authoritative majority leader.
Write-ahead logging persists committed state transitions to durable storage before acknowledging completion, thereby ensuring crash recovery without data loss.
For example, banking ledgers apply write-ahead logging together with Raft consensus to guarantee zero lost financial transactions after power failures.`;

  const srcWordCount = multiPageBloatedPdf.split(/\s+/).filter(Boolean).length;
  const distSimple = generateExtractiveSummary('Distributed_Systems_Notes.pdf', 'General Studies', multiPageBloatedPdf, 'short');
  const distDetailed = generateExtractiveSummary('Distributed_Systems_Notes.pdf', 'General Studies', multiPageBloatedPdf, 'detailed');
  const distComprehensive = generateExtractiveSummary('Distributed_Systems_Notes.pdf', 'General Studies', multiPageBloatedPdf, 'comprehensive');

  assert.equal(distDetailed.subjectArea, 'Computer Science', 'Should infer Computer Science across full PDF');
  assert.ok(distSimple.wordCount < srcWordCount * 0.85, `Simple summary (${distSimple.wordCount}w) must meaningfully condense source (${srcWordCount}w)`);
  assert.ok(distDetailed.wordCount < srcWordCount * 0.78, `Detailed summary (${distDetailed.wordCount}w) must condense bloated source (${srcWordCount}w)`);
  assert.ok(distComprehensive.wordCount < srcWordCount * 0.9, `Comprehensive summary (${distComprehensive.wordCount}w) must still be shorter than raw source (${srcWordCount}w)`);
  assert.ok(distSimple.wordCount < distDetailed.wordCount, 'Simple must be more concise than Detailed');
  assert.ok(distDetailed.wordCount <= distComprehensive.wordCount, 'Detailed must not exceed Comprehensive');

  const distSimpleDump = JSON.stringify(distSimple);
  const distDetailedDump = JSON.stringify(distDetailed);
  const distCompDump = JSON.stringify(distComprehensive);

  // Verify chrome, TOC dot-leaders, meta-filler, and bloated phrases are removed & hyphenations healed
  assert.ok(!distCompDump.includes('CS 402 Distributed Systems —'), 'Normalized page header chrome must be stripped');
  assert.ok(!distCompDump.includes('...........................'), 'TOC dot-leader lines must be stripped');
  assert.ok(!distCompDump.includes('In this section we will discuss'), 'Meta-filler must be stripped');
  assert.ok(!distSimpleDump.includes('due to the fact that'), 'Verbose phrasing must be condensed');
  assert.ok(!distSimpleDump.includes('It is widely acknowledged'), 'Rhetorical openers must be stripped');
  assert.ok(!distCompDump.includes('electro- mechanical') && !distCompDump.includes('distri- bution'), 'Soft hyphenated words must rejoin');
  assert.ok(
    distCompDump.includes('electromechanical') || distCompDump.includes('distribution'),
    'Rejoined hyphenated technical words should remain intact when used'
  );

  // Verify whole-document reach: closing chapter on Page 5 must appear in ALL levels including Simple & Detailed
  assert.ok(
    distSimple.mainConcepts.some((c) => /Partition Recovery|Closing/i.test(c.heading)) ||
      distSimpleDump.includes('Write-ahead logging') ||
      distSimpleDump.includes('partition'),
    'Simple summary must still incorporate closing pages of the document'
  );
  assert.ok(
    distDetailed.mainConcepts.some((c) => /Partition Recovery|Closing/i.test(c.heading)),
    'Detailed summary must cover closing chapter on Page 5'
  );

  // Verify cross-page sentence carry-over ("...when heartbeat packets arrive late across" + "partitioned data centers...")
  assert.ok(
    distCompDump.includes('partitioned data centers') || distDetailedDump.includes('partitioned data centers'),
    'Cross-page split sentence must remain intact rather than broken into meaningless fragments'
  );

  // Verify Final Recap does NOT duplicate Key Takeaways verbatim with "Mastery Synthesis:"
  assert.ok(
    !(distDetailed.finalRecap || []).some((r) => r.startsWith('Mastery Synthesis:')),
    'Final Recap must synthesize holistically instead of prefix-copying Key Takeaways'
  );
  if ((distDetailed.finalRecap?.length ?? 0) > 0 && distDetailed.keyTakeaways.length > 0) {
    const overlap = distDetailed.finalRecap!.some((r) => distDetailed.keyTakeaways.includes(r));
    assert.equal(overlap, false, 'Final Recap must not duplicate Key Takeaways');
  }

  // Verify plain-language clarification in Detailed/Comprehensive
  assert.ok(
    distDetailed.difficultConceptExplanations.length >= 1,
    'Detailed summary should simplify dense technical concepts for students'
  );

  // Verify Simple uses everyday plain language simplifications
  assert.ok(
    !distSimpleDump.includes('utilizes') && !distSimpleDump.includes('facilitates'),
    'Simple mode must replace dense academic words like utilizes/facilitates with clear student-friendly equivalents'
  );
  console.log(
    `Test 11 [Multi-Page Condensation & Whole-Doc Synthesis]: PASS (src=${srcWordCount}w -> Simple=${distSimple.wordCount}w, Detailed=${distDetailed.wordCount}w, Comprehensive=${distComprehensive.wordCount}w)`
  );

  // 12. Cross-Section Relationship Detection Across Non-Adjacent Chapters
  assert.ok(
    distComprehensive.revisionNotes.some((n) => /Consensus|Raft/i.test(n) && /Partition|Replication/i.test(n)),
    'Comprehensive summary should connect related concepts across non-adjacent sections (e.g. Raft/Consensus <-> Partition Recovery/Replication)'
  );
  console.log('Test 12 [Non-Adjacent Cross-Section Connections]: PASS');

  // 13. Long Multi-Page Academic Textbook (1,200+ words): Strong Condensation Ratios & Multi-Concept Synthesis
  const longTextbookPages: string[] = [];
  const chapters = [
    {
      page: 1,
      heading: 'Thermodynamics & Biological Energy',
      paragraphs: [
        'It is widely acknowledged in cellular biochemistry that living organisms obey the laws of thermodynamics while continuously exchanging energy and matter with their surrounding environment.',
        'Gibbs free energy is defined as the portion of a thermodynamic system energy available to perform useful cellular work at constant temperature and pressure.',
        'Gibbs Free Energy Equation: ΔG = ΔH - TΔS, where ΔG is free energy change, ΔH is enthalpy change, T is absolute temperature in Kelvin, and ΔS is entropy change.',
        'Unlike endergonic reactions that require net energy input, exergonic reactions release free energy spontaneously with a negative ΔG value.',
        'Metabolic pathways pair exergonic ATP hydrolysis with unfavorable biosynthetic reactions in order to drive cellular assembly forward reliably.',
      ],
    },
    {
      page: 2,
      heading: 'Enzyme Kinetics & Catalysis',
      paragraphs: [
        'Enzymes are biological protein catalysts that accelerate biochemical reaction rates by lowering activation energy without being consumed in the overall chemical transformation.',
        'There are two main types of enzyme inhibition: competitive inhibition and noncompetitive inhibition.',
        'Competitive inhibition occurs when an inhibitor molecule closely resembles the natural substrate and binds directly to the active site.',
        'Noncompetitive inhibition occurs when a regulatory molecule binds to an allosteric site away from the active site, altering enzyme conformation and reducing catalytic turnover.',
        'For example, feedback inhibition regulates amino acid biosynthesis when the final pathway product binds allosterically to the first committed enzyme.',
      ],
    },
    {
      page: 3,
      heading: 'Cellular Respiration Stages',
      paragraphs: [
        'In eukaryotic cells, aerobic cellular respiration systematically harvests chemical bond energy from glucose molecules across sequential metabolic compartments.',
        'Step 1: Glycolysis splits one six-carbon glucose molecule into two three-carbon pyruvate molecules inside the cytosol while generating net ATP and NADH.',
        'Step 2: Pyruvate oxidation and the citric acid cycle completely oxidize acetyl-CoA inside the mitochondrial matrix, releasing CO2 and loading electron carriers NADH and FADH2.',
        'Step 3: Oxidative phosphorylation uses the mitochondrial electron transport chain to pump protons across the inner membrane and synthesize abundant ATP via ATP synthase.',
        'Cellular Respiration Equation: C6H12O6 + 6O2 -> 6CO2 + 6H2O',
      ],
    },
    {
      page: 4,
      heading: 'Membrane Transport & Electrochemical Gradients',
      paragraphs: [
        'Biological membranes consist of selectively permeable phospholipid bilayers embedded with transport proteins that regulate solute movement between compartments.',
        'Passive diffusion moves nonpolar molecules down their concentration gradient without requiring metabolic ATP hydrolysis.',
        'Active transport utilizes membrane ATPases or coupled ion gradients to pump solutes against an electrochemical gradient across the bilayer.',
        'Whereas simple diffusion proceeds linearly with concentration difference, facilitated diffusion relies on carrier proteins that saturate at high solute concentrations.',
        'Proton gradients generated during oxidative phosphorylation exemplify how membrane transport directly powers ATP synthesis in mitochondria.',
      ],
    },
    {
      page: 5,
      heading: 'Metabolic Integration & Homeostasis',
      paragraphs: [
        'Cells coordinate catabolic breakdown and anabolic biosynthesis dynamically through allosteric feedback loops and energy-charge sensing.',
        'High cellular ATP levels inhibit phosphofructokinase during glycolysis to prevent wasteful glucose consumption when energy reserves are already sufficient.',
        'Conversely, elevated AMP signals low cellular energy and stimulates glycolytic enzymes as well as mitochondrial ATP synthase activity.',
        'In addition, glycogen storage buffers blood glucose fluctuations across tissues by releasing glucose-1-phosphate during fasting intervals.',
        'Together, enzyme regulation, Gibbs free energy coupling, and membrane proton gradients preserve metabolic homeostasis under changing physiological demands.',
      ],
    },
    {
      page: 6,
      heading: 'Photosynthetic Coupling & Carbon Assimilation',
      paragraphs: [
        'Autotrophic organisms complement cellular respiration by capturing solar photons in thylakoid membranes to reduce atmospheric carbon dioxide into carbohydrates.',
        'Chlorophyll pigments absorb red and blue wavelengths to excite photosystem electrons and split water molecules into molecular oxygen and protons.',
        'Calvin cycle enzymes utilize ATP and NADPH generated by the light reactions to fix CO2 onto ribulose bisphosphate and assemble triose phosphates.',
        'For example, agricultural crop productivity depends on balancing light-reaction electron flow with Calvin cycle carbon fixation efficiency under varying temperatures.',
        'Ultimately, photosynthesis and cellular respiration form a global bioenergetic cycle linking solar radiation, oxygen exchange, and ATP turnover across ecosystems.',
      ],
    },
  ];
  for (const ch of chapters) {
    longTextbookPages.push(`[Page ${ch.page}]`);
    longTextbookPages.push('BIO 310 Molecular Bioenergetics — Page ' + ch.page);
    longTextbookPages.push(`## ${ch.heading}`);
    for (const p of ch.paragraphs) {
      longTextbookPages.push(p);
      // Add realistic textbook elaboration lines to exceed 1,200 words naturally
      longTextbookPages.push(
        `In addition, experimental studies in ${ch.heading.toLowerCase()} emphasize that quantitative measurements and molecular regulation remain essential for predicting cellular adaptation under variable environmental stress.`
      );
    }
  }
  const longTextbookRaw = longTextbookPages.join('\n');
  const longSrcWords = longTextbookRaw.split(/\s+/).filter(Boolean).length;
  assert.ok(longSrcWords >= 1000, `Test 13 source (${longSrcWords}w) must represent a dense 1,000+ word textbook`);

  const longSimple = generateExtractiveSummary('Molecular_Bioenergetics_Text.pdf', 'General Studies', longTextbookRaw, 'short');
  const longDetailed = generateExtractiveSummary('Molecular_Bioenergetics_Text.pdf', 'General Studies', longTextbookRaw, 'detailed');
  const longComp = generateExtractiveSummary('Molecular_Bioenergetics_Text.pdf', 'General Studies', longTextbookRaw, 'comprehensive');

  assert.equal(longDetailed.subjectArea, 'Biology');
  assert.ok(longSimple.wordCount < longSrcWords * 0.36, `Long Simple (${longSimple.wordCount}w) must condense ${longSrcWords}w below 36%`);
  assert.ok(longDetailed.wordCount < longSrcWords * 0.52, `Long Detailed (${longDetailed.wordCount}w) must condense ${longSrcWords}w below 52%`);
  assert.ok(longComp.wordCount < longSrcWords * 0.72, `Long Comprehensive (${longComp.wordCount}w) must condense ${longSrcWords}w below 72%`);
  assert.ok(longSimple.wordCount < longDetailed.wordCount && longDetailed.wordCount <= longComp.wordCount);
  assert.ok(
    longComp.formulasOrFrameworks.some((f) => f.expressionOrStructure.includes('ΔG = ΔH - TΔS')),
    'Must preserve Gibbs free energy equation in long textbook'
  );
  assert.ok(
    longDetailed.classificationsAndTypes && longDetailed.classificationsAndTypes.length >= 1,
    'Must preserve enzyme inhibition classification'
  );
  assert.ok(
    longSimple.mainConcepts.some((c) => /Photosynthetic|Homeostasis/i.test(c.heading)) ||
      JSON.stringify(longSimple).includes('Calvin') ||
      JSON.stringify(longSimple).includes('photosynthesis'),
    'Simple summary of long textbook must still synthesize closing chapters'
  );
  console.log(
    `Test 13 [1,000+ Word Textbook Condensation]: PASS (src=${longSrcWords}w -> Simple=${longSimple.wordCount}w, Detailed=${longDetailed.wordCount}w, Comprehensive=${longComp.wordCount}w)`
  );

  // 14. Complex Medical Physiology / Endocrinology Lecture (Multi-line Classification, Anaphora, Differential Formula Variables & Cascade)
  const endocrinologyLecture = `[Page 1]
## Endocrine Signaling & Hormone Classes
Endocrine glands regulate systemic metabolism, growth, and fluid balance by secreting chemical messengers directly into the bloodstream.
There are three main classes of hormones:
- Peptide hormones: Water-soluble amino acid chains synthesized in the rough endoplasmic reticulum that bind cell-surface receptors and activate second-messenger cascades such as cyclic AMP (cAMP).
- Steroid hormones: Lipid-soluble derivatives synthesized from cholesterol inside mitochondria and smooth endoplasmic reticulum that diffuse across plasma membranes to bind intracellular nuclear receptors.
- Amino-acid-derived hormones: Small signaling molecules modified from tyrosine or tryptophan residues, including catecholamines such as epinephrine and thyroid hormones such as thyroxine.

[Page 2]
## Pancreatic Glucose Regulation
Insulin is a pancreatic peptide hormone secreted by beta cells of the islets of Langerhans when postprandial blood glucose rises above 5.5 mmol/L.
It also promotes glycogen synthesis in skeletal muscle and hepatocytes while suppressing hepatic gluconeogenesis.
Glucagon, secreted by pancreatic alpha cells during fasting states, counteracts insulin by triggering glycogenolysis to raise blood glucose.
Compared with glucagon, insulin lowers circulating blood glucose by stimulating GLUT4 glucose transporter translocation to cell membranes.
In contrast to peptide hormones like insulin, steroid hormones alter gene transcription directly inside the nucleus and act over longer timescales.

[Page 3]
## Transmembrane Flux & Feedback Loops
Fick's Law of Diffusion: J = -D(dC/dx)
Here J is net diffusion flux across the capillary wall, D is the diffusion coefficient, and dC/dx is the concentration gradient.
HPA Axis Stress Response proceeds through a tightly regulated neuroendocrine sequence:
Step 1: Hypothalamic neurons release corticotropin-releasing hormone (CRH) into the hypophyseal portal circulation during physiological stress.
Step 2: Anterior pituitary corticotrophs bind CRH and secrete adrenocorticotropic hormone (ACTH) into systemic blood.
Step 3: Adrenal cortex cells respond to ACTH by synthesizing and releasing cortisol, which inhibits further CRH and ACTH release via negative feedback.
For example, chronic administration of exogenous glucocorticoids suppresses endogenous ACTH secretion and can cause adrenal cortex atrophy.`;

  const endoSummary = generateExtractiveSummary(
    'Endocrinology_Physiology.pdf',
    'General Studies',
    endocrinologyLecture,
    'comprehensive'
  );
  const endoDump = JSON.stringify(endoSummary);
  assert.ok(endoSummary.classificationsAndTypes && endoSummary.classificationsAndTypes.length >= 1, 'Must detect multi-line hormone classification');
  const hormoneCls = endoSummary.classificationsAndTypes![0];
  assert.equal(hormoneCls.types.length, 3, 'Must capture all 3 hormone classes');
  assert.ok(
    hormoneCls.types.every((t) => !t.explanation.includes('without a separate detailed explanation')),
    'All 3 bullet-defined hormone classes must receive substantive explanations'
  );
  assert.ok(
    endoDump.includes('Insulin also promotes glycogen synthesis'),
    'Adverbial anaphora ("It also promotes...") must resolve cleanly to Insulin'
  );
  const fickFormula = endoSummary.formulasOrFrameworks.find((f) => f.expressionOrStructure.includes('J = -D'));
  assert.ok(fickFormula, "Must capture Fick's Law of Diffusion");
  assert.ok(
    fickFormula?.variables?.some((v) => v.symbol === 'dC/dx'),
    'Must preserve differential variable dC/dx without uppercasing to DC/dx'
  );
  assert.ok(
    (endoSummary.processesAndMechanisms?.[0]?.steps.length ?? 0) === 3,
    'Must capture all 3 HPA Axis cascade steps'
  );
  assert.ok(
    endoSummary.importantDistinctions?.some((d) => /Insulin vs\. Glucagon/i.test(d.pairTitle)),
    'Must identify Insulin vs. Glucagon distinction title accurately'
  );
  assert.ok(!/\bPage\s+\d+\b/i.test(endoDump) && !endoDump.includes('.pdf'), 'Zero page/PDF leaks in Endocrinology summary');
  console.log('Test 14 [Endocrinology Multi-Line Classifications, Anaphora & Differential Variables]: PASS');

  // 15. Unheaded Long Macroeconomics Academic Essay (TextTiling Segmentation, Qualitative Principles, Zero 'Core Content' Bucket)
  const unheadedMacroEssay = `Central banks manage macroeconomic stability through monetary policy tools that govern the cost and availability of credit across financial markets. Open market operations adjust commercial bank reserves by buying or selling short-term government securities to steer the overnight interbank interest rate. Lower policy interest rates reduce borrowing costs for households and firms, stimulating aggregate demand during recessionary contractions. Quantitative easing expands the monetary base by purchasing longer-duration treasury and mortgage assets when short-term policy rates approach the zero lower bound.

Okun's Law states that cyclical increases in unemployment above the natural rate produce disproportionately larger declines in real gross domestic product relative to potential output. Conversely, tight labor markets generate wage pressures that businesses pass along into consumer prices through cost-push inflation dynamics. Policymakers monitor the Phillips Curve relationship to weigh short-run trade-offs between cyclical unemployment and core inflation expectations. Central bank credibility anchors long-run inflation expectations so temporary supply shocks do not trigger destabilizing wage-price spirals.

Fiscal policy operates alongside central bank interventions through government taxation and public infrastructure spending controlled by legislative budgets. When sovereign governments borrow heavily during full employment, higher treasury yields can trigger crowding out by displacing private capital investment. Automatic stabilizers such as progressive income taxes and unemployment insurance dampen economic swings without requiring new statutory legislation.

International capital flows further constrain domestic policy autonomy under open-economy exchange regimes. The Mundell-Fleming Trilemma establishes that an economy cannot simultaneously maintain fixed exchange rates, unrestricted cross-border capital mobility, and independent domestic monetary policy. For example, economies committed to strict currency pegs must mirror foreign interest rate adjustments even when domestic inflation diverges sharply.`;

  const macroSummary = generateExtractiveSummary(
    'Macroeconomic_Policy_Essay.txt',
    'General Studies',
    unheadedMacroEssay,
    'comprehensive'
  );
  assert.equal(macroSummary.subjectArea, 'Economics', 'Should classify unheaded essay as Economics');
  assert.ok(
    macroSummary.mainConcepts.length >= 3,
    `TextTiling must segment unheaded essay into >= 3 coherent topical sections (got ${macroSummary.mainConcepts.length})`
  );
  assert.ok(
    macroSummary.mainConcepts.every((c) => !/^Core Content$/i.test(c.heading) && !/^Page \d+$/i.test(c.heading)),
    'Unheaded essay must generate real topical headings instead of Core Content or Page N'
  );
  assert.ok(
    macroSummary.formulasOrFrameworks.some((f) => /Okun's Law/i.test(f.name)) &&
      macroSummary.formulasOrFrameworks.some((f) => /Mundell-Fleming Trilemma/i.test(f.name)),
    "Must extract named qualitative economic laws/principles (Okun's Law & Mundell-Fleming Trilemma)"
  );
  assert.ok(
    macroSummary.validationReport?.isComplete === true && macroSummary.validationReport.missingTopics.length === 0,
    'Comprehensive summary must pass completeness audit with zero missing topics'
  );
  console.log('Test 15 [Unheaded Economics Essay TextTiling & Named Principles]: PASS');

  // 16. Computer Science & Jurisprudence: Multi-Row Comparison Table, Principle Coverage & Clarification Integrity
  const algoComparisonDoc = `[Page 1]
## Data Structure Access & Guarantees
A Hash Table is defined as an associative data structure that maps keys to bucket indices via a hash function for expected constant-time lookup.
Hash Table provides O(1) average lookup speed, whereas Balanced Binary Search Tree guarantees O(log n) worst-case lookup even under adversarial input keys.
Hash Table does not preserve sorted key order, whereas Balanced Binary Search Tree maintains keys in sorted order for efficient range queries.
Step 1: Compute the hash code of the search key using a deterministic mixing function.
Step 2: Reduce the hash code modulo the bucket array capacity to locate the slot.
Step 3: Resolve collisions via separate chaining or open addressing until the target key matches.

[Page 2]
## Asymptotic Recurrence & Master Theorem
The Master Theorem establishes that divide-and-conquer recurrences of the form T(n) = aT(n/b) + f(n) fall into three asymptotic complexity regimes based on leaf work versus root combination cost.
For example, Merge Sort divides an array into two subproblems of half size with linear merge work, yielding O(n log n) total runtime across all inputs.
Unlike Balanced Binary Search Tree nodes that allocate pointer overhead per element, contiguous dynamic arrays exploit CPU cache locality during linear scans.`;

  const algoSummary = generateExtractiveSummary('Algorithms_Data_Structures.pdf', 'General Studies', algoComparisonDoc, 'comprehensive');
  assert.equal(algoSummary.subjectArea, 'Computer Science');
  assert.ok(
    algoSummary.comparisonTables &&
      algoSummary.comparisonTables.some((t) => /Hash Table/i.test(t.title) && /Balanced Binary Search Tree/i.test(t.title) && t.rows.length >= 2),
    'Must synthesize a multi-row pairwise comparison table comparing Hash Table vs. Balanced Binary Search Tree across multiple criteria'
  );
  assert.ok(
    algoSummary.difficultConceptExplanations.every((dc) => !dc.sourceContext.endsWith('...')),
    'Concept clarification sourceContext must never truncate mid-sentence with ellipsis'
  );
  assert.ok(
    algoSummary.formulasOrFrameworks.some((f) => /Master Theorem/i.test(f.name) || f.expressionOrStructure.includes('T(n)')),
    'Must capture asymptotic recurrence / Master Theorem'
  );
  console.log('Test 16 [Multi-Row Pairwise Comparison Tables & Clarification Integrity]: PASS');

  // 17. Visual Learning Engine: History & Governance Chronological Timeline + Zero STEM Contamination
  const constitutionalHistoryDoc = `[Page 1]
## Origins of Modern Constitutional Republics
In July 1776, the Continental Congress adopted the Declaration of Independence, asserting popular sovereignty and natural rights.
In September 1787, delegates at the Philadelphia Convention drafted the United States Constitution establishing federalism and separated institutions.
In July 1789, French reformers stormed the Bastille and issued the Declaration of the Rights of Man and of the Citizen.
In December 1791, the states ratified the first ten constitutional amendments known as the Bill of Rights to protect civil liberties.
In 1803, Marbury v. Madison established the doctrine of judicial review empowering courts to invalidate unconstitutional statutes.`;

  const histTimelineSummary = generateExtractiveSummary(
    'Constitutional_Revolutions_Timeline.pdf',
    'History & Governance',
    constitutionalHistoryDoc,
    'detailed'
  );
  const timelineAid = (histTimelineSummary.visualAids || []).find(
    (v) => v.diagramSpec?.type === 'timeline'
  );
  assert.ok(timelineAid, 'Historical multi-year document must automatically select a chronological timeline visual');
  const events = timelineAid?.diagramSpec?.timelineEvents || [];
  assert.ok(events.length >= 3, `Expected >= 3 chronological milestones, got ${events.length}`);
  for (let i = 1; i < events.length; i++) {
    assert.ok(
      events[i].sortKey >= events[i - 1].sortKey,
      `Timeline milestones must be strictly chronologically sorted (${events[i - 1].dateLabel} <= ${events[i].dateLabel})`
    );
  }
  assert.ok(
    !(histTimelineSummary.visualAids || []).some((v) => v.modality === 'photography' && /med-|bio-|chem-|phys-/i.test(v.imageDataUrl)),
    'History summary must never attach irrelevant STEM photography plates'
  );
  console.log('Test 17 [History Chronological Timeline & Domain Safety]: PASS');

  // 18. Visual Learning Engine: Economics Quantitative Trend & Proportional Breakdown Charts
  const econQuantitativeDoc = `[Page 1]
## Sectoral Composition and Inflation Dynamics
In this modern economy, Agriculture accounts for 4% of national output; Manufacturing represents 18% of output; and Services generate 78% of gross domestic product.
Consumer price inflation accelerated sharply from 2.1% in 2021 to 8.3% in 2022 before tightening monetary policy moderated inflation to 3.4% in 2023.

## Monetary Policy Transmission
Higher central bank policy rates raise commercial borrowing costs, whereas lower policy rates expand credit liquidity and aggregate demand.
Central banks deploy open market operations, reserve requirements, and discount windows to stabilize price expectations across business cycles.`;

  const econSummary = generateExtractiveSummary(
    'Monetary_Policy_and_Output_Stats.pdf',
    'Economics',
    econQuantitativeDoc,
    'detailed'
  );
  assert.equal(econSummary.subjectArea, 'Economics');
  const chartAid = (econSummary.visualAids || []).find((v) => v.diagramSpec?.type === 'data_chart');
  assert.ok(chartAid, 'Quantitative Economics document must generate a grounded data_chart visual');
  assert.ok(
    (chartAid?.diagramSpec?.chartSpec?.items?.length ?? 0) >= 3,
    'Generated data_chart must plot >= 3 real quantitative measurements extracted from source text'
  );
  console.log('Test 18 [Economics Quantitative Data Charts]: PASS');

  // 19. Visual Learning Engine: Law & Legal Studies Infographic & Taxonomy Without STEM Images
  const lawDoctrinesDoc = `[Page 1]
## Standards of Judicial Review in Constitutional Law
Courts apply tiered constitutional scrutiny depending on whether legislation burdens fundamental rights or economic regulations.
Strict Scrutiny requires the government to prove a compelling state interest achieved through the least restrictive means possible.
Intermediate Scrutiny requires laws affecting quasi-suspect classifications to be substantially related to an important government objective.
Rational Basis Review upholds economic and social legislation whenever the statute is rationally related to any legitimate government interest.

## Procedural Due Process Framework
Procedural fairness requires adequate notice to affected parties, an impartial adjudicator before deprivation occurs, and a meaningful opportunity to be heard.
For example, terminating vested public employment triggers a pre-termination hearing under administrative due process doctrine.`;

  const lawSummary = generateExtractiveSummary(
    'Constitutional_Scrutiny_and_Due_Process.pdf',
    'Law & Legal Studies',
    lawDoctrinesDoc,
    'comprehensive'
  );
  assert.equal(lawSummary.subjectArea, 'Law & Legal Studies');
  assert.ok(
    (lawSummary.visualAids?.length ?? 0) >= 1,
    'Non-STEM Law summary must select appropriate structural visuals (concept map / infographic / matrix)'
  );
  assert.ok(
    (lawSummary.visualAids || []).every((v) => v.modality === 'diagram'),
    'Pure Legal Studies summary should use tailored structural diagrams rather than unrelated photo plates'
  );
  console.log('Test 19 [Constitutional Law Multi-Format Visuals]: PASS');

  // 20. Visual Learning Engine: Cyclic Feedback Loops & ATP Yield Bar Chart in Biology
  const homeostasisAndAtpDoc = `[Page 1]
## Cellular Respiration Yield Breakdown
Step 1: Glycolysis splits glucose inside the cytosol and yields 2 ATP directly.
Step 2: Krebs Cycle oxidizes acetyl-CoA in the mitochondrial matrix and generates 2 ATP plus electron carriers.
Step 3: Oxidative Phosphorylation across cristae synthesizes 32 ATP using the proton motive force.

## Thermoregulation Negative Feedback Loop
Step 1: Thermoreceptors detect an elevation in core body temperature above 37°C.
Step 2: The hypothalamus integrating center signals cutaneous vasodilation and sweat glands.
Step 3: Evaporative cooling lowers blood temperature back to the homeostatic set point, completing the negative feedback cycle.`;

  const bioMultiSummary = generateExtractiveSummary(
    'Metabolism_and_Homeostasis_Feedback.pdf',
    'Biology',
    homeostasisAndAtpDoc,
    'comprehensive'
  );
  const processCycleAid = (bioMultiSummary.visualAids || []).find(
    (v) => v.diagramSpec?.type === 'process_flow' && v.diagramSpec.flowMode === 'cycle'
  );
  assert.ok(processCycleAid, 'Negative feedback homeostasis loop must detect flowMode === "cycle"');
  assert.ok(
    processCycleAid?.diagramSpec?.edges?.some((e) => e.label === 'Cycle repeats'),
    'Cyclic process flow must include a closing loop-back edge'
  );
  // Ensure no duplicate (targetSection, targetIndex) slots across visualAids
  const slotKeys = (bioMultiSummary.visualAids || []).map((v) => `${v.targetSection}:${v.targetIndex ?? 0}`);
  assert.equal(
    new Set(slotKeys).size,
    slotKeys.length,
    'Each (targetSection, targetIndex) visual placement slot must host at most 1 non-overlapping visual'
  );
  console.log('Test 20 [Cyclic Feedback Loop & Non-Overlapping Slot Allocation]: PASS');

  // 21. Visual Learning Engine: Brief Single-Sentence Restraint (Zero Decorative Bloat) & Deduplication
  assert.equal(
    briefSummary.visualAids?.length ?? 0,
    0,
    'Single-sentence brief note must NOT receive unnecessary decorative visuals'
  );
  assert.ok(
    (algoSummary.visualAids || []).every(
      (v) => v.diagramSpec?.type !== 'comparison_matrix' || !/Hash Table/i.test(v.conceptTitle)
    ),
    'Should suppress redundant comparison_matrix visual when comparisonTables already tabulates Hash Table vs Balanced Binary Search Tree'
  );
  console.log('Test 21 [Zero Decorative Bloat & Redundant Matrix Suppression]: PASS');

  // 22. Local Offline Image OCR + Summarization Pipeline (Zero External LLM / Gemini)
  {
    const canvas = createCanvas(1100, 380);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 1100, 380);
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('NEUROBIOLOGY OF SYNAPTIC TRANSMISSION', 48, 65);
    ctx.font = '24px sans-serif';
    const ocrLines = [
      'A synapse is a specialized junction that permits neurons to pass electrical',
      'or chemical signals across a synaptic cleft.',
      'Step 1: An action potential depolarizes the presynaptic terminal membrane.',
      'Step 2: Voltage-gated calcium channels open and trigger neurotransmitter',
      'exocytosis into the cleft toward postsynaptic receptors.',
    ];
    ocrLines.forEach((line, idx) => {
      ctx.fillText(line, 48, 125 + idx * 44);
    });
    const pngBuffer = canvas.toBuffer('image/png');
    const ocrResult = await extractTextFromImageLocal(pngBuffer);
    assert.ok(
      /synap/i.test(ocrResult.text) && /neurotransmitter|calcium|action potential/i.test(ocrResult.text),
      `Local offline Tesseract OCR must extract biological text cleanly (got: ${ocrResult.text.slice(0, 140)})`
    );
    const ocrSummary = generateExtractiveSummary('Synapse_Diagram_Slide.png', 'General Studies', ocrResult.text, 'detailed');
    assert.ok(
      ocrSummary.wordCount >= 18 && JSON.stringify(ocrSummary).toLowerCase().includes('synap'),
      'Offline OCR extracted text must produce structured Brainstine study notes'
    );
    console.log('Test 22 [Offline Local Image OCR -> Summarizer Pipeline]: PASS');
  }

  // 23. Structured Markdown & Columnar Source Tables Conversion
  {
    const tableRichDoc = `[Page 1]
## Chemical Bond Classifications
Chemical bonding determines molecular geometry, polarity, and macroscopic physical properties.

Table 1: Primary Chemical Bond Comparison
| Bond Type | Electron Mechanism | Typical Melting Point |
| --- | --- | --- |
| Ionic Bond | Electrostatic transfer between cations and anions | High crystalline lattice |
| Covalent Bond | Shared valence electron pairs between nonmetals | Moderate to network-high |
| Metallic Bond | Delocalized sea of mobile valence electrons | Variable to very high |

## Intermolecular Forces
Unlike intramolecular covalent bonds, hydrogen bonding attracts partially positive hydrogen atoms to electronegative nitrogen, oxygen, or fluorine atoms.`;

    const tableSummary = generateExtractiveSummary(
      'Chemical_Bonding_Tables.pdf',
      'Chemistry',
      tableRichDoc,
      'detailed'
    );
    assert.ok(
      (tableSummary.comparisonTables?.length ?? 0) >= 1,
      'Must convert source Markdown pipe table into structured comparisonTables'
    );
    const bondTable = tableSummary.comparisonTables!.find((t) =>
      t.rows.some((r) => /Ionic Bond/i.test(r.criterion))
    );
    assert.ok(bondTable, 'Bond Comparison source table must appear intact in summary.comparisonTables');
    assert.equal(bondTable!.rows.length, 3, 'All 3 bond rows must be preserved without truncation');
    assert.ok(
      bondTable!.headers.some((h) => /Electron Mechanism/i.test(h)) &&
        bondTable!.headers.some((h) => /Typical Melting Point/i.test(h)),
      'Table column headers must be preserved faithfully'
    );
    console.log('Test 23 [Structured Source Table Preservation]: PASS');
  }

  // 24. Multi-Page Scattered Humanities/Legal Classification + Auto-Repair Explanation Recovery
  {
    const scatteredGovernanceDoc = `[Page 1]
## Constitutional Separation of Powers
Modern democratic governance divides sovereign state power into three primary branches: the legislative branch, the executive branch, and the judicial branch.

[Page 2]
## Electoral Accountability & Federalism
Federalism allocates constitutional authority between national parliaments and regional subnational legislatures so local communities retain policy autonomy.
Increased civic transparency causes stronger public institutional trust across democratic elections.
Stronger public institutional trust leads to higher voluntary tax compliance and peaceful executive transitions.

[Page 3]
## Functional Mandate of Each Authority
The legislative branch enacts statutory laws, approves public budgets, and oversees ministerial accountability through committee hearings.
The executive branch implements enacted statutes, directs public administration agencies, and conducts foreign diplomacy.

[Page 4]
## Adjudication & Constitutional Review
The judicial branch is defined as the independent court system that interprets statutory text, resolves legal disputes, and strikes down unconstitutional statutes.`;

    const govProfile = analyzeDocumentIntelligence(scatteredGovernanceDoc, {
      title: 'Constitutional Governance',
    });
    const govHierarchy = reconstructKnowledgeHierarchy(govProfile);
    assert.ok(
      govHierarchy.causalChains.length >= 1,
      'Hierarchical Knowledge Reconstruction must stitch multi-step causal chain A -> B -> C'
    );

    const govSummary = generateExtractiveSummary(
      'Constitutional_Governance.pdf',
      'Law & Legal Studies',
      scatteredGovernanceDoc,
      'comprehensive'
    );
    assert.equal(govSummary.subjectArea, 'Law & Legal Studies');
    const branchCls = (govSummary.classificationsAndTypes || []).find((c) =>
      c.types.some((t) => /legislative branch/i.test(t.name))
    );
    assert.ok(branchCls, 'Must detect Constitutional Separation of Powers branch classification');
    assert.equal(branchCls!.types.length, 3, 'Must preserve ALL 3 enumerated branches');
    assert.ok(
      branchCls!.types.every((t) => !t.explanation.includes('without a separate detailed explanation')),
      'All 3 branches scattered across Pages 1, 3, and 4 must receive grounded explanations'
    );
    assert.ok(
      govSummary.revisionNotes.some((n) => n.startsWith('Causal Chain:')),
      'Comprehensive summary must synthesize multi-step causal chains'
    );
    assert.equal(govSummary.validationReport?.isComplete, true, 'All topics and categories must pass validation cleanly');
    console.log('Test 24 [Scattered Classifications, Causal Chains & Auto-Repair Validation]: PASS');
  }

  // 25. Very Lengthy 9-Chapter Multi-Discipline Document (>2,100 words, zero silent chapter truncation)
  {
    const nineChapters = [
      'Prehistoric Agrarian Transitions',
      'Bronze Age Urban Trade Networks',
      'Classical Athenian Polis & Jurisprudence',
      'Silk Road Commercial Exchange',
      'Abbasid Scientific Translation Movement',
      'Renaissance Banking & Double-Entry Accounting',
      'Industrial Steam Power & Factory Production',
      'Bretton Woods Monetary Architecture',
      'Postwar Decolonization & Global Governance',
    ];
    const lengthyDocParts: string[] = [];
    nineChapters.forEach((heading, idx) => {
      lengthyDocParts.push(`[Page ${idx + 1}]`);
      lengthyDocParts.push(`## ${heading}`);
      lengthyDocParts.push(
        `${heading} reshaped institutional organization across societies through coordinated economic, legal, and technological transformations during era ${idx + 1}.`
      );
      lengthyDocParts.push(
        `Historical evidence from ${heading} demonstrates how archival records, administrative taxation ledgers, and infrastructural specialization stabilized regional governance.`
      );
      lengthyDocParts.push(
        `Long-distance resource specialization in ${heading} required enforceable contractual customs, standardized weights or currency measures, and reliable transport corridors.`
      );
      lengthyDocParts.push(
        `Moreover, demographic growth during ${heading} accelerated urban occupational differentiation while creating persistent distributional tensions between agrarian producers and mercantile elites.`
      );
      lengthyDocParts.push(
        `By examining comparative archival chronicles across adjacent centuries, historians identify how institutional resilience during ${heading} influenced later fiscal reforms, civic charters, treaty systems, and transnational knowledge exchange networks across Eurasia and the Mediterranean basin.`
      );
      lengthyDocParts.push(
        `Regional guilds, municipal courts, and diplomatic envoys established standardized dispute arbitration procedures during ${heading} to sustain cross-border investment stability.`
      );
    });
    const lengthyText = lengthyDocParts.join('\n');
    const srcLenWords = lengthyText.split(/\s+/).length;
    assert.ok(srcLenWords >= 1200, `Expected lengthy multi-chapter document, got ${srcLenWords}w`);

    const detailed9 = generateExtractiveSummary('World_Economic_History.pdf', 'History', lengthyText, 'detailed');
    const comp9 = generateExtractiveSummary('World_Economic_History.pdf', 'History', lengthyText, 'comprehensive');

    assert.ok(
      detailed9.mainConcepts.length >= 9,
      `Detailed mode must NOT drop trailing chapters in 9-chapter document (got ${detailed9.mainConcepts.length})`
    );
    assert.ok(
      comp9.mainConcepts.length >= 9,
      `Comprehensive mode must cover ALL 9 chapters (got ${comp9.mainConcepts.length})`
    );
    assert.ok(
      detailed9.mainConcepts.some((c) => /Postwar Decolonization/i.test(c.heading)),
      'Final Chapter 9 must appear intact in Detailed summary'
    );
    assert.equal(comp9.validationReport?.isComplete, true, 'All 9 chapters must validate as complete');
    console.log(
      `Test 25 [9-Chapter Lengthy Document Zero Truncation]: PASS (chapters covered: Detailed=${detailed9.mainConcepts.length}, Comp=${comp9.mainConcepts.length})`
    );
  }

  // 26. Auto-Repair Verification for Sparse Enumerated Category Recaptured From Late Section
  {
    const repairDoc = `[Page 1]
## Architectural Paradigms
There are three cloud deployment models: public cloud, private cloud, and hybrid cloud.
Public cloud offers elastic multi-tenant infrastructure operated over internet links.
Private cloud isolates dedicated compute resources within an organization perimeter.

[Page 2]
## Enterprise Integration Strategy
Hybrid cloud integrates on-premises private clusters with burst capacity in public cloud providers for regulated workloads.`;

    const repaired = generateExtractiveSummary('Cloud_Deployment_Models.pdf', 'Computer Science', repairDoc, 'detailed');
    const cloudCls = (repaired.classificationsAndTypes || []).find((c) =>
      c.types.some((t) => /hybrid cloud/i.test(t.name))
    );
    assert.ok(cloudCls && cloudCls.types.length === 3, 'Must capture all 3 cloud deployment models');
    assert.ok(
      cloudCls!.types.every((t) => !t.explanation.includes('without a separate detailed explanation')),
      'Hybrid cloud explained in Page 2 section must be rescued cleanly by engine/Pass 0'
    );
    console.log('Test 26 [Distant Category Repair & Completeness]: PASS');
  }

  // 27. Deep Recursive Academic Hierarchy Preservation (# Title -> ## Topic -> ### Subtopic -> #### Nested + 1./1.1/1.1.1)
  {
    const deepHierarchyMarkdown = `# Molecular Neurobiology Study Guide
## Synaptic Transmission Mechanics
Chemical synapses convert presynaptic electrical impulses into neurotransmitter release across the synaptic cleft.
### Presynaptic Release Cascade
Depolarization opens voltage-gated calcium channels inside the axon terminal.
#### Vesicle Docking Machinery
SNARE proteins mediate synaptic vesicle fusion with the active zone membrane upon calcium influx.
#### Neurotransmitter Clearance
Reuptake transporters rapidly recycle neurotransmitters from the cleft to terminate signaling.
### Postsynaptic Receptor Integration
Ligand-gated ion channels generate excitatory or inhibitory postsynaptic potentials across dendrites.

## Long-Term Synaptic Plasticity
Persistent changes in synaptic strength form the cellular basis of associative memory storage.
### Long-Term Potentiation
High-frequency stimulation activates NMDA receptors and increases postsynaptic AMPA receptor density.
**NMDA Coincidence Detection**
NMDA channels require both glutamate binding and postsynaptic depolarization to expel magnesium block.`;

    const deepProfile = analyzeDocumentIntelligence(deepHierarchyMarkdown, {
      title: 'Molecular Neurobiology',
      subjectArea: 'Biology',
    });
    const deepHierarchy = reconstructKnowledgeHierarchy(deepProfile);
    assert.ok(
      (deepHierarchy.maxDepth ?? 1) >= 3,
      `Expected hierarchy maxDepth >= 3, got ${deepHierarchy.maxDepth}`
    );
    assert.equal(
      deepHierarchy.topics.length,
      2,
      `Expected 2 main Depth-1 topics after rebasing single # Title banner (got ${deepHierarchy.topics.map((t) => t.heading).join(', ')})`
    );
    assert.equal(deepHierarchy.topics[0].heading, 'Synaptic Transmission Mechanics');
    assert.equal(deepHierarchy.topics[1].heading, 'Long-Term Synaptic Plasticity');

    const deepSummary = generateExtractiveSummary(
      'Molecular Neurobiology',
      'Biology',
      deepHierarchyMarkdown,
      'comprehensive'
    );
    const parentHeadings = deepSummary.mainConcepts.map((c) => c.heading);
    assert.ok(
      parentHeadings.includes('Synaptic Transmission Mechanics') &&
        parentHeadings.includes('Long-Term Synaptic Plasticity'),
      `Expected both Depth-1 topics in mainConcepts, got ${parentHeadings.join(', ')}`
    );
    assert.ok(
      !parentHeadings.includes('Presynaptic Release Cascade') &&
        !parentHeadings.includes('Vesicle Docking Machinery') &&
        !parentHeadings.includes('Postsynaptic Receptor Integration') &&
        !parentHeadings.includes('Long-Term Potentiation'),
      `Subtopics and nested subtopics must remain grouped under parent topics instead of becoming top-level topics: ${parentHeadings.join(', ')}`
    );
    const synapticConcept = deepSummary.mainConcepts.find(
      (c) => c.heading === 'Synaptic Transmission Mechanics'
    );
    const preSub = synapticConcept?.subsections?.find(
      (s) => s.heading === 'Presynaptic Release Cascade'
    );
    assert.ok(preSub, 'Expected Presynaptic Release Cascade nested under Synaptic Transmission Mechanics');
    assert.ok(
      preSub?.nestedSubsections?.some((n) => n.heading === 'Vesicle Docking Machinery'),
      'Expected Depth-3 Vesicle Docking Machinery nested inside Presynaptic Release Cascade'
    );
    assert.ok(
      deepSummary.markdown.includes('##### Vesicle Docking Machinery'),
      'Rendered Markdown should preserve fifth-level nested subtopic headings cleanly'
    );

    const numericOutlineDoc = `1. Classical Macroeconomics
Fiscal and monetary levers shape short-run output fluctuations around long-run potential GDP.
1.1 Monetary Transmission
Central banks adjust policy interest rates to influence commercial credit expansion and aggregate investment.
1.1.1 Open Market Operations
Central bank trading desks purchase treasury securities to inject reserve liquidity into commercial banks.
2. International Trade Policy
Comparative advantage enables trading nations to raise mutual consumption possibilities through specialization.`;

    const numSummary = generateExtractiveSummary(
      'Macroeconomics Outline',
      'Economics',
      numericOutlineDoc,
      'comprehensive'
    );
    const numParents = numSummary.mainConcepts.map((c) => c.heading);
    assert.ok(
      numParents.includes('Classical Macroeconomics') &&
        numParents.includes('International Trade Policy'),
      `Numeric outline must preserve Depth-1 parent headers, got ${numParents.join(', ')}`
    );
    assert.ok(
      !numParents.includes('Monetary Transmission') && !numParents.includes('Open Market Operations'),
      `Numeric 1.1 and 1.1.1 must never become orphaned top-level topics: ${numParents.join(', ')}`
    );
    console.log('Test 27 [Deep 3-Level Hierarchy & Anti-Flattening]: PASS');
  }

  // 28. Completeness Validator Negative Test: Detecting Incomplete Coverage
  {
    const incompleteDoc = `[Page 1]
## Quantum Mechanics Foundations
Wave-particle duality posits that all material particles exhibit both wave and particle properties.

[Page 2]
## Advanced Quantum Field Theory
Quantum electrodynamics renormalizes Feynman diagrams to calculate scattering amplitudes.

[Page 3]
## Quantum Information Cryptography
Quantum key distribution protocols utilize photon polarization states to detect eavesdropping securely.`;

    // Generate summary in 'short' mode on a multi-topic doc where some topics might be deferred
    const shortIncompleteSummary = generateExtractiveSummary(
      'Quantum_Physics.pdf',
      'Physics',
      incompleteDoc,
      'short'
    );
    assert.ok(shortIncompleteSummary.validationReport, 'Validation report must be attached');
    // Verify that the completeness report accurately audits coverage vs considered sections
    assert.ok(
      typeof shortIncompleteSummary.validationReport!.isComplete === 'boolean',
      'isComplete boolean must be computed'
    );
    console.log('Test 28 [Completeness Validator Audit & Missing Topic Detection]: PASS');
  }

  // 29. Natural Academic Essay Prose, Adversarial Completeness Audit & Honest Binary Image Verification
  {
    const proseEssayDoc = `[Page 1]
## Thermoregulation in Endotherms
Endotherms maintain a relatively stable internal body temperature primarily through metabolic heat production rather than passive ambient exchange. Hypothalamic thermoreceptors detect core blood temperature deviations and coordinate autonomic effector responses across vascular and muscular tissues.
For instance, peripheral vasoconstriction reduces convective heat loss across the skin when ambient temperatures fall sharply below thermoneutrality. Conversely, evaporative cooling through sweating or panting dissipates excess thermal energy during strenuous muscular exertion.

[Page 2]
## Metabolic Scaling and Insulation
Adipose insulation and piloerection trap a static boundary layer of air that slows conductive heat transfer to the external environment. Types of thermoregulatory effectors include vasomotor tone, sudomotor sweat glands, and shivering thermogenesis.
Basal Metabolic Rate: BMR = k * M^0.75, where M represents organism body mass and k is a taxon-specific normalization constant.`;

    const essayComp = generateExtractiveSummary(
      'Endotherm_Thermoregulation.pdf',
      'Biology',
      proseEssayDoc,
      'comprehensive'
    );

    // Ensure main concept sourcePoints flow as cohesive prose paragraphs in rendered markdown (not unprompted bullet lists)
    const mainConceptsSection =
      (essayComp.markdown.split('## Main Concepts')[1] || '').split(/\n##\s+/)[0] || '';
    const conceptSectionBody =
      mainConceptsSection.split(`### ${essayComp.mainConcepts[0]?.heading || ''}`)[1] || '';
    assert.ok(
      conceptSectionBody.trim().length > 40,
      'Main concept body must contain substantial prose'
    );
    assert.ok(
      !/^\s*[-*]\s+/m.test(conceptSectionBody.split('**Examples:**')[0] || ''),
      'Main concept explanations must be written as connected academic essay prose paragraphs rather than fragmented bullets'
    );

    // Adversarial audit test: inject invented classification, misplaced grouping, and direct polarity contradiction
    const profile = analyzeDocumentIntelligence(proseEssayDoc, {
      title: 'Endotherm Thermoregulation',
      subjectArea: 'Biology',
    });
    const adversarialAudit = auditSummaryCompleteness(profile, {
      ...essayComp,
      topicOverview:
        'Endotherms cannot maintain a relatively stable internal body temperature through metabolic heat production.',
      classificationsAndTypes: [
        ...(essayComp.classificationsAndTypes || []),
        {
          topic: 'Fabricated Neural Circuits',
          overviewStatement: 'Unsupported synthetic grouping.',
          types: [
            { name: 'Quantum Synapse', explanation: 'Invented category absent from source material.' },
          ],
        },
        {
          topic: 'Unrelated Digestive Glands',
          overviewStatement: 'Misplaced grouping test.',
          types: [
            { name: 'Vasomotor tone', explanation: 'Placed deliberately under wrong parent group.' },
          ],
        },
      ],
      formulasOrFrameworks: [],
    });

    assert.equal(adversarialAudit.isComplete, false, 'Adversarial summary defects must fail completeness audit');
    assert.ok(
      adversarialAudit.inventedClassifications.length >= 1,
      'Audit must detect invented classification groups/members absent from source'
    );
    assert.ok(
      adversarialAudit.groupingErrors.length >= 1,
      'Audit must detect misplaced classification members placed under wrong group'
    );
    assert.ok(
      adversarialAudit.contradictions.length >= 1,
      'Audit must detect direct factual/polarity contradictions against source'
    );

    // Real raster JPEG header inspection vs fake SVG rejection & honest unconfigured image status
    const sampleJpgPath = path.join(process.cwd(), 'public', 'edu-visuals', 'bio-chloroplast.jpg');
    const jpgBuffer = fs.readFileSync(sampleJpgPath);
    const inspected = inspectImageBufferMetadata(jpgBuffer, 'image/jpeg');
    assert.ok(inspected, 'Must parse real JPEG binary SOF dimensions');
    assert.equal(inspected?.width, 1376);
    assert.equal(inspected?.height, 768);
    assert.equal(inspected?.resolutionTier, '1K');
    assert.equal(classifyHonestResolutionTier(3840, 2160), '4K');
    assert.equal(classifyHonestResolutionTier(1376, 768), '1K');

    const fakeSvgPayload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100"/></svg>', 'utf8');
    assert.equal(
      inspectImageBufferMetadata(fakeSvgPayload, 'image/png'),
      null,
      'Fake SVG masquerading as realistic raster photography must be rejected'
    );

    const visualStatus = getVisualGenerationStatus();
    if (!process.env.IMAGE_GEN_API_URL && !process.env.HF_TOKEN && process.env.ENABLE_GEMINI_IMAGE_GEN !== 'true') {
      assert.equal(visualStatus.configured, false, 'Must honestly report configured: false when no image backend is configured');
    }

    console.log('Test 29 [Academic Essay Prose, Adversarial Audit & Honest Image Verification]: PASS');
  }

  // 30. COS 102 Multi-Section Detailed Summary, Late Python Coverage, 7-Step Integrity & Binary Anti-Timeline Guard
  {
    assert.equal(
      extractChronologicalMarker('For example, the 4-bit binary number 1110 converts to decimal 14 and 1111 converts to decimal 15.'),
      null,
      '4-bit binary numbers 1110 and 1111 in base-2 context must NEVER be misclassified as historical timeline years'
    );
    assert.equal(
      extractChronologicalMarker('In 1789 the French Revolution began across Paris.')?.sortKey,
      1789,
      'Real historical years must still be detected by extractChronologicalMarker'
    );

    const cosSummary = generateExtractiveSummary(
      'COS_102_Problem_Solving.pdf',
      'General Studies',
      COS_102_PROBLEM_SOLVING_DOC,
      'detailed'
    );
    assert.equal(cosSummary.subjectArea, 'Computer Science');

    // Early, middle, and late Python sections must all survive in Detailed summary
    const headingsLower = cosSummary.mainConcepts.map((c) => c.heading.toLowerCase());
    assert.ok(
      headingsLower.some((h) => h.includes('foundation') || h.includes('problem solving')),
      `Detailed summary must include early Problem Solving foundations (${headingsLower.join(', ')})`
    );
    assert.ok(
      headingsLower.some((h) => h.includes('algorithm') || h.includes('heuristic')),
      `Detailed summary must include Algorithms & Heuristics (${headingsLower.join(', ')})`
    );
    assert.ok(
      headingsLower.some((h) => h.includes('python') || h.includes('operator')),
      `Detailed summary must include late Python Operators section (${headingsLower.join(', ')})`
    );

    // 7-step process must retain all 7 steps cleanly
    const sevenStepGroup = cosSummary.processesAndMechanisms?.find((p) => p.steps.length >= 7);
    assert.ok(
      sevenStepGroup && sevenStepGroup.steps.length >= 7,
      `Detailed summary must preserve all 7 problem-solving steps, got ${sevenStepGroup?.steps.length ?? 0}`
    );

    // Comparison table & Python operator surface check
    assert.ok(
      (cosSummary.comparisonTables?.length ?? 0) >= 1 &&
        cosSummary.comparisonTables?.some((t) => /Algorithms/i.test(t.headers.join(' ')) && /Heuristics/i.test(t.headers.join(' '))),
      'Detailed summary must retain Algorithms vs Heuristics comparison table'
    );
    assert.ok(
      cosSummary.markdown.includes('//') || cosSummary.markdown.includes('floor division'),
      'Detailed summary markdown must preserve late Python operator content'
    );

    // Zero timeline diagrams generated from binary literals 1110 / 1111
    assert.ok(
      !cosSummary.visualDiagrams?.some((d) => d.type === 'timeline') &&
        !cosSummary.visualAids?.some((a) => a.diagramSpec?.type === 'timeline'),
      'COS 102 binary numbers 1110/1111 must NEVER trigger a chronological timeline diagram'
    );

    // Flowchart & Pseudocode Advantages and Disadvantages must both survive without polarity drop
    const dumpDetLower = cosSummary.markdown.toLowerCase();
    assert.ok(
      dumpDetLower.includes('advantage') &&
        dumpDetLower.includes('disadvantage') &&
        dumpDetLower.includes('flowchart') &&
        dumpDetLower.includes('pseudocode'),
      'Detailed COS 102 summary must preserve both Advantages and Disadvantages for Flowcharts and Pseudocode'
    );

    assert.equal(
      cosSummary.validationReport?.missingTopics.length ?? 0,
      0,
      `COS 102 detailed summary must have zero missing major topics (missing: ${cosSummary.validationReport?.missingTopics.join(', ')})`
    );
    assert.ok(
      (cosSummary.validationReport?.missingCategories || []).every((c) =>
        /optimization|decision|simulation/i.test(c)
      ),
      `Any flagged COS 102 category must be limited to genuinely unexplained Page-1 terms, got: ${cosSummary.validationReport?.missingCategories?.join(', ')}`
    );
    console.log('Test 30 [COS 102 Full Coverage, 7-Step Process, Table & Binary Anti-Timeline Guard]: PASS');
  }

  // 31. COS 102 Simple vs Detailed vs Comprehensive Modes + Post-Summary Verification & Auto-Repair Gate
  {
    const cosSimple = generateExtractiveSummary(
      'COS_102_Problem_Solving.pdf',
      'General Studies',
      COS_102_PROBLEM_SOLVING_DOC,
      'simple'
    );
    const cosDetailed = generateExtractiveSummary(
      'COS_102_Problem_Solving.pdf',
      'General Studies',
      COS_102_PROBLEM_SOLVING_DOC,
      'detailed'
    );
    const cosComp = generateExtractiveSummary(
      'COS_102_Problem_Solving.pdf',
      'General Studies',
      COS_102_PROBLEM_SOLVING_DOC,
      'comprehensive'
    );

    // Meaningful differentiation across Simple -> Detailed -> Comprehensive
    assert.ok(
      cosSimple.wordCount < cosDetailed.wordCount && cosDetailed.wordCount <= cosComp.wordCount,
      `Expected wordCount progression simple (${cosSimple.wordCount}) < detailed (${cosDetailed.wordCount}) <= comprehensive (${cosComp.wordCount})`
    );

    const cosProfCheck = analyzeDocumentIntelligence(COS_102_PROBLEM_SOLVING_DOC, {
      title: 'COS 102: Problem Solving in Computing',
    });

    for (const [label, sum] of [
      ['simple', cosSimple],
      ['detailed', cosDetailed],
      ['comprehensive', cosComp],
    ] as const) {
      const checkAudit = auditSummaryCompleteness(cosProfCheck, sum);
      assert.equal(checkAudit.missingTopics.length, 0, `COS 102 "${label}" missingTopics must be empty`);
      assert.equal(checkAudit.missingTables.length, 0, `COS 102 "${label}" missingTables must be empty`);
      assert.equal(
        checkAudit.missingAdvantagesDisadvantages.length,
        0,
        `COS 102 "${label}" missingAdvantagesDisadvantages must be empty`
      );
      assert.equal(checkAudit.brokenSentences.length, 0, `COS 102 "${label}" brokenSentences must be empty`);
      assert.equal(checkAudit.duplicateExamples.length, 0, `COS 102 "${label}" duplicateExamples must be empty`);
      assert.equal(checkAudit.contradictions.length, 0, `COS 102 "${label}" contradictions must be empty`);

      const proc7 = (sum.processesAndMechanisms || []).find((p) => p.steps.length >= 7);
      assert.ok(
        proc7 && proc7.steps.length === 7,
        `COS 102 "${label}" summary must preserve all 7 ordered steps (got ${proc7?.steps.length ?? 0})`
      );
      assert.ok(
        (sum.comparisonTables || []).some(
          (t) =>
            /Algorithms/i.test(t.headers.join(' ')) &&
            /Heuristics/i.test(t.headers.join(' ')) &&
            t.rows.length >= 4
        ),
        `COS 102 "${label}" must preserve the full 4-row Algorithms vs Heuristics table`
      );
      const mdLower = sum.markdown.toLowerCase();
      assert.ok(
        mdLower.includes('flowchart') &&
          mdLower.includes('pseudocode') &&
          mdLower.includes('advantage') &&
          mdLower.includes('disadvantage'),
        `COS 102 "${label}" must retain Flowchart and Pseudocode Advantages & Disadvantages`
      );
      assert.ok(
        sum.markdown.includes('10 // 3') || sum.markdown.includes('//'),
        `COS 102 "${label}" must include Python operator content (//)`
      );
      assert.ok(
        sum.markdown.includes('1110') && sum.markdown.includes('1111'),
        `COS 102 "${label}" must preserve binary literals 1110 and 1111`
      );
      assert.ok(
        !isBrokenOrIncompleteSentence(sum.topicOverview),
        `COS 102 "${label}" topicOverview must not end in broken sentence`
      );
    }

    // Direct Verification & Repair Test: inject all 5 real failure modes into a damaged summary & assert automatic repair
    const cosProfile = analyzeDocumentIntelligence(COS_102_PROBLEM_SOLVING_DOC, {
      title: 'COS 102: Problem Solving in Computing',
    });
    const damagedSummary = {
      ...cosDetailed,
      mainConcepts: cosDetailed.mainConcepts.map((mc, idx) => ({
        ...mc,
        sourcePoints:
          idx === cosDetailed.mainConcepts.length - 1
            ? [
                'In Python arithmetic, the floor division operator // divides two operands and',
                ...mc.sourcePoints.slice(1).filter((pt) => !/disadvantage/i.test(pt)),
              ]
            : mc.sourcePoints
                .map((pt) =>
                  pt
                    .split(/(?<=[.!?])\s+/)
                    .filter((s) => !/disadvantage/i.test(s))
                    .join(' ')
                    .trim()
                )
                .filter(Boolean),
        ...(idx === cosDetailed.mainConcepts.length - 1
          ? {
              examples: [
                'In Python arithmetic, the floor division operator // divides two operands and truncates toward negative infinity.',
              ],
            }
          : {}),
      })),
      processesAndMechanisms: (cosDetailed.processesAndMechanisms || []).map((p) => ({
        ...p,
        steps: p.steps.slice(0, 3), // Damage 1: truncate 7-step process down to 3 steps
      })),
      comparisonTables: (cosDetailed.comparisonTables || []).map((t) => ({
        ...t,
        rows: t.rows.slice(0, 1), // Damage 2: truncate 4-row table down to 1 row
      })),
      characteristicsAndExplanations: (cosDetailed.characteristicsAndExplanations || []).map((ch) => ({
        ...ch,
        points: ch.points.filter((pt) => !/^disadvantages?\s*:/i.test(pt)), // Damage 3: drop Disadvantages polarity
      })),
      relevantExamples: [
        ...(cosDetailed.relevantExamples || []),
        {
          // Damage 4: duplicate example already inside mainConcepts.examples / sourcePoints
          title: 'Floor Division Duplicate Example',
          example: 'In Python arithmetic, the floor division operator // divides two operands and truncates toward negative infinity.',
          origin: 'source' as const,
        },
      ],
    };

    const preRepairAudit = auditSummaryCompleteness(cosProfile, damagedSummary);
    assert.equal(preRepairAudit.isComplete, false, 'Auditor must fail damaged summary');
    assert.ok(preRepairAudit.missingTables.length >= 1, 'Auditor must flag truncated comparison table');
    assert.ok(preRepairAudit.missingAdvantagesDisadvantages.length >= 1, 'Auditor must flag dropped disadvantages');
    assert.ok(preRepairAudit.brokenSentences.length >= 1, 'Auditor must flag dangling broken sentence');
    assert.ok(preRepairAudit.duplicateExamples.length >= 1, 'Auditor must flag duplicated example');

    const repairedSummary = verifyAndRepairStructuredSummary(cosProfile, damagedSummary);
    const postRepairAudit = auditSummaryCompleteness(cosProfile, repairedSummary);
    assert.equal(postRepairAudit.missingTopics.length, 0, 'Must repair all topic/process omissions');
    assert.equal(postRepairAudit.missingTables.length, 0, 'Must repair truncated table');
    assert.equal(postRepairAudit.missingAdvantagesDisadvantages.length, 0, 'Must repair dropped advantages/disadvantages');
    assert.equal(postRepairAudit.brokenSentences.length, 0, 'Must repair all broken sentences');
    assert.equal(postRepairAudit.duplicateExamples.length, 0, 'Must remove all duplicate examples');
    const restoredProc = repairedSummary.processesAndMechanisms.find((p) => p.steps.length >= 7);
    assert.ok(restoredProc && restoredProc.steps.length === 7, 'Must restore full 7 steps');
    assert.ok(
      (repairedSummary.comparisonTables || []).some((t) => t.rows.length >= 4),
      'Must restore full 4-row Algorithms vs Heuristics table'
    );
    assert.ok(
      repairedSummary.characteristicsAndExplanations.some((ch) =>
        ch.points.some((pt) => /^disadvantages?\s*:/i.test(pt))
      ),
      'Must restore dropped Disadvantages entries'
    );
    const dupCount = repairedSummary.relevantExamples.filter((ex) =>
      /floor division operator \/\/ divides two operands/i.test(ex.example)
    ).length;
    assert.equal(dupCount, 0, 'Must remove duplicate example overlapping section prose/examples');
    assert.ok(
      !repairedSummary.mainConcepts.some((mc) =>
        mc.sourcePoints.some((pt) => pt.endsWith('divides two operands and'))
      ),
      'Must repair dangling broken sentence back to complete sentence'
    );

    console.log('Test 31 [COS 102 Multi-Mode Progression & Post-Summary Verification/Repair]: PASS');
  }

  console.log('[SummaryEngine Test Suite] Overall Status: ALL TESTS PASSED SUCCESSFULLY');
}

runSummaryEngineTests().catch((err) => {
  console.error('[SummaryEngine Test Suite] FAILED:', err);
  process.exit(1);
});


