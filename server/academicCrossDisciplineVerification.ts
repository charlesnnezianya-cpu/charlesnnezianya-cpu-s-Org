import assert from 'assert';
import {
  analyzeDocumentIntelligence,
  type DocumentIntelligenceProfile,
} from './documentEngine.ts';
import {
  reconstructKnowledgeHierarchy,
  type KnowledgeHierarchy,
} from './condensationEngine.ts';
import {
  generateExtractiveSummary,
  auditSummaryCompleteness,
} from './summaryEngine.ts';
import {
  generateGroundedQuizQuestions,
} from './quizEngine.ts';
import {
  buildTutorRagContext,
} from './tutorRagService.ts';
import {
  buildChatRagContext,
} from './chatRagService.ts';
import type { StructuredSummary } from '../src/types/brainstine.ts';

// ============================================================================
// ACADEMIC TEXT SAMPLES ACROSS MULTIPLE DISCIPLINES
// ============================================================================

const NEUROBIOLOGY_ACADEMIC_DOC = `
========================================
Page 1: Neuronal Organization & Resting Potentials
========================================
Cellular neurobiology examines the physiological mechanisms underlying neuronal communication and information processing in animal nervous systems.
Neurons are specialized excitable cells comprising three primary morphological domains: the soma (cell body containing the nucleus), dendrites (branching afferent projections receiving synaptic inputs), and the axon (a single efferent projection conducting action potentials).
The resting membrane potential of a typical mammalian neuron is approximately -70 mV, maintained predominantly by the selective permeability of the plasma membrane to potassium ions (K+) through leak channels and the electrogenic action of the Na+/K+ ATPase pump, which exports three sodium ions (Na+) for every two potassium ions imported against their concentration gradients.

========================================
Page 2: Action Potential Mechanics
========================================
The generation of an action potential follows an all-or-none physiological law.
Depolarization of the axon hillock to threshold (approximately -55 mV) triggers the rapid opening of voltage-gated sodium channels (Nav1.1-1.6), allowing inward sodium flux that drives the membrane potential toward +30 mV during the rising phase.
Repolarization is driven by two simultaneous mechanisms: the rapid time-dependent inactivation of Nav channels via their intracellular peptide hinge and the delayed activation of voltage-gated potassium channels (Kv), allowing potassium ions to efflux down their electrochemical gradient.
Hyperpolarization occurs as Kv channels remain open briefly beyond the resting potential, reaching approximately -80 mV, during which the neuron enters a relative refractory period where an action potential can only be triggered by suprathreshold stimuli.

========================================
Page 3: Synaptic Architecture & Classifications
========================================
Synapses are specialized functional junctions facilitating intercellular communication between an axon terminal and its downstream target.
Under neurobiological classification, synapses are divided into two fundamental types based on their structural transmission mechanism: Chemical Synapses and Electrical Synapses.
Chemical synapses communicate through neurotransmitter exocytosis across a 20-40 nm synaptic cleft. When an action potential reaches the presynaptic bouton, membrane depolarization activates voltage-gated calcium channels (Cav2.1/2.2), stimulating calcium influx that binds synaptotagmin-1 to trigger SNARE-mediated synaptic vesicle fusion.
Neurotransmitters diffuse across the synaptic cleft and bind to postsynaptic ionotropic or metabotropic receptors.

========================================
Page 4: Secondary Synaptic Transmission & Plasticity
========================================
Electrical synapses operate through direct intercellular physical connectivity via gap junctions composed of hexameric connexin hemichannels.
These aqueous channels provide low-resistance cytoplasmic continuity spanning a narrow 3.5 nm intercellular gap, enabling bidirectional ionic current flow with virtually zero synaptic latency (under 0.2 ms).
Electrical synapses synchronize oscillatory electrical rhythms across neuronal populations, such as inferior olivary nuclei and cortical interneurons.
Synaptic plasticity governs long-term memory encoding, prominently exemplified by Long-Term Potentiation (LTP) in the hippocampal CA1 region, where high-frequency stimulation activates postsynaptic NMDA receptors, triggering calcium-dependent AMPA receptor insertion into the postsynaptic density.
`.trim();

const DISTRIBUTED_SYSTEMS_DOC = `
========================================
Page 1: Architectural Principles & Problem Formulations
========================================
Modern distributed computing systems organize heterogeneous computational nodes across networked communication fabrics to achieve fault tolerance, high throughput, and elastic scalability.
In computational systems engineering, operational challenges fall into two primary classifications: Routine Problems and Non-routine Problems.
Routine problems involve structured, well-characterized operational tasks that follow predefined deterministic procedures, such as relational database index rebuilding, automated failover heartbeats, and memory garbage collection cycles.
Such tasks are solved through deterministic algorithms and rule-based scheduling policies with predictable polynomial-time bounds.

========================================
Page 2: Elastic Infrastructure & Cloud Deployment
========================================
Cloud infrastructure abstracts physical hardware into virtualized elastic services governed by multi-tenant orchestration frameworks such as Kubernetes.
Deployment architectures are categorized into four standardized deployment models:
1. Public cloud platforms provide shared multitenant computational resources over public networks managed by third-party hyper-scalers.
2. Private cloud infrastructures deliver single-tenant computing resources strictly isolated within enterprise perimeter firewalls.
3. Hybrid cloud architectures bridge on-premises private infrastructure and public cloud instances through encrypted VPNs or dedicated interconnects.
4. Community cloud environments share infrastructure among organizations with common regulatory compliance or security objectives.

========================================
Page 3: Unstructured Problem Solving in Distributed Clusters
========================================
In stark contrast to predictable operational routines, Non-routine problems in distributed architectures emerge from non-deterministic failure modes, emergent Byzantine consensus anomalies, network partitions, cascading congestion collapse, and split-brain states across geographically distributed datacenters.
Resolving non-routine problems requires heuristic reasoning, distributed consensus protocols like Paxos and Raft, vector clock causality analysis, and adaptive circuit breaking.
Engineers must diagnose partial failures using distributed tracing frameworks and dynamic quorum reconfigurations.
`.trim();

const THERMODYNAMICS_PHYSICS_DOC = `
========================================
Page 1: Foundational Laws of Thermodynamics
========================================
Thermodynamics is the branch of physical chemistry and physics that governs the relationships between heat, work, temperature, and energy in macroscopic physical systems.
The Zeroth Law of Thermodynamics establishes thermal equilibrium and the formal concept of temperature: if systems A and B are in thermal equilibrium with system C, then A and B are in thermal equilibrium with each other.
The First Law of Thermodynamics formalizes energy conservation: ΔU = Q - W, where ΔU is the change in internal energy, Q is the net heat added to the system, and W is the work done by the system on its surroundings.
Internal energy U is a thermodynamic state variable dependent solely on temperature and state of matter.

========================================
Page 2: Ideal Gas Relations & Equations
========================================
The thermodynamic behavior of ideal gases is governed by the Ideal Gas Equation: PV = nRT, where P represents absolute pressure in Pascals, V is volume in cubic meters, n is the molar quantity of gas, R is the universal gas constant (8.314 J/(mol·K)), and T is absolute temperature in Kelvin.
In an isothermal process, temperature remains constant (ΔT = 0), meaning internal energy change is zero (ΔU = 0) and heat equals work: Q = W = nRT ln(V2 / V1).
In an adiabatic process, no heat is exchanged between the system and its surroundings (Q = 0), so work performed directly reduces internal energy: W = -ΔU.

========================================
Page 3: Entropy & The Second Law
========================================
The Second Law of Thermodynamics dictates that the total entropy of an isolated thermodynamic system can never decrease over time; it remains constant only in reversible processes and strictly increases in all spontaneous irreversible processes: ΔS_total >= 0.
Entropy S is a quantitative measure of microscopic molecular disorder and unavailable thermal energy.
The Carnot engine represents the theoretical thermodynamic upper bound on heat engine thermal efficiency: η_Carnot = 1 - (T_cold / T_hot), demonstrating that 100% conversion of thermal energy into mechanical work is physically impossible in any finite thermodynamic cycle.
`.trim();

async function runAcademicVerification() {
  console.log('================================================================');
  console.log('BRAINSTINE ADVANCED ACADEMIC INTELLIGENCE VERIFICATION SUITE');
  console.log('================================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function record(title: string, fn: () => void) {
    totalTests++;
    try {
      fn();
      console.log(`[PASS] Test ${totalTests}: ${title}`);
      passedTests++;
    } catch (err) {
      console.error(`[FAIL] Test ${totalTests}: ${title}`);
      console.error(err);
      throw err;
    }
  }

  async function recordAsync(title: string, fn: () => Promise<void>) {
    totalTests++;
    try {
      await fn();
      console.log(`[PASS] Test ${totalTests}: ${title}`);
      passedTests++;
    } catch (err) {
      console.error(`[FAIL] Test ${totalTests}: ${title}`);
      console.error(err);
      throw err;
    }
  }

  // --------------------------------------------------------------------------
  // TEST 1: Document Intelligence Extraction on Cellular Neurobiology
  // --------------------------------------------------------------------------
  let neuroProfile!: DocumentIntelligenceProfile;
  let neuroHierarchy!: KnowledgeHierarchy;

  record('Neurobiology Document Intelligence & Scattered Classification Detection', () => {
    neuroProfile = analyzeDocumentIntelligence(NEUROBIOLOGY_ACADEMIC_DOC, {
      title: 'Cellular Neurobiology & Synaptic Transmission',
    });
    neuroHierarchy = reconstructKnowledgeHierarchy(neuroProfile);

    assert.strictEqual(neuroProfile.subjectArea, 'Biology');

    const synapseCls = neuroProfile.classifications.find((c) => /synapse/i.test(c.category));
    assert(synapseCls, 'Must detect Synapses classification');
    assert(
      synapseCls.members.some((m) => /chemical/i.test(m)),
      'Must detect Chemical Synapses'
    );
    assert(
      synapseCls.members.some((m) => /electrical/i.test(m)),
      'Must detect Electrical Synapses'
    );

    assert(neuroHierarchy.topics.length >= 2, 'Must reconstruct multi-topic hierarchy');
    console.log(`   - Detected Subject: ${neuroProfile.subjectArea}`);
    console.log(`   - Synapse Classification Members: ${synapseCls.members.join(', ')}`);
    console.log(
      `   - Reconstructed Topics: ${neuroHierarchy.topics.map((t) => t.heading).join('; ')}`
    );
  });

  // --------------------------------------------------------------------------
  // TEST 2: Summarizer Style Differentiation on Neurobiology Document
  // --------------------------------------------------------------------------
  let shortSummary!: StructuredSummary;
  let detailedSummary!: StructuredSummary;
  let compSummary!: StructuredSummary;

  record('Summarizer 3 Styles Meaningful Differentiation (Short vs Detailed vs Comprehensive)', () => {
    shortSummary = generateExtractiveSummary(
      'Cellular Neurobiology & Synaptic Transmission',
      'Biology',
      NEUROBIOLOGY_ACADEMIC_DOC,
      'short'
    );
    detailedSummary = generateExtractiveSummary(
      'Cellular Neurobiology & Synaptic Transmission',
      'Biology',
      NEUROBIOLOGY_ACADEMIC_DOC,
      'detailed'
    );
    compSummary = generateExtractiveSummary(
      'Cellular Neurobiology & Synaptic Transmission',
      'Biology',
      NEUROBIOLOGY_ACADEMIC_DOC,
      'comprehensive'
    );

    const shortWords = shortSummary.wordCount;
    const detailedWords = detailedSummary.wordCount;
    const compWords = compSummary.wordCount;

    console.log(
      `   - Short Word Count: ${shortWords} words (${shortSummary.mainConcepts.length} concepts)`
    );
    console.log(
      `   - Detailed Word Count: ${detailedWords} words (${detailedSummary.mainConcepts.length} concepts)`
    );
    console.log(
      `   - Comprehensive Word Count: ${compWords} words (${compSummary.mainConcepts.length} concepts)`
    );

    assert(
      shortWords >= 120 && shortWords < detailedWords,
      `Short summary (${shortWords}w) must be meaningfully shorter than Detailed (${detailedWords}w)`
    );
    assert(
      detailedWords > shortWords * 1.4,
      `Detailed (${detailedWords}w) must provide substantially more coverage than Short (${shortWords}w)`
    );
    assert(
      compWords > detailedWords,
      `Comprehensive (${compWords}w) must provide deeper coverage than Detailed (${detailedWords}w)`
    );

    // Short mode omits nested subsections to preserve concise executive structure
    const shortSubsections = shortSummary.mainConcepts.flatMap((c) => c.subsections || []);
    assert.strictEqual(shortSubsections.length, 0, 'Short mode must omit nested subsections');

    // Both Chemical and Electrical synapses must be represented
    const detText = detailedSummary.markdown;
    assert(/chemical synapse/i.test(detText), 'Detailed summary must include Chemical Synapses');
    assert(/electrical synapse/i.test(detText), 'Detailed summary must include Electrical Synapses');
  });

  // --------------------------------------------------------------------------
  // TEST 3: Deliberate Omission Detection via auditSummaryCompleteness
  // --------------------------------------------------------------------------
  record('Completeness Audit Detects Deliberately Omitted Classification Member', () => {
    const cleanAudit = auditSummaryCompleteness(neuroProfile, detailedSummary);
    assert.strictEqual(cleanAudit.isComplete, true, 'Original detailed summary must pass completeness audit');

    const tamperedSummary: StructuredSummary = JSON.parse(JSON.stringify(detailedSummary));
    tamperedSummary.topicOverview = tamperedSummary.topicOverview.replace(/[^.]*electrical[^.]*\.?/gi, '');
    tamperedSummary.mainConcepts = tamperedSummary.mainConcepts.map((mc) => ({
      ...mc,
      sourcePoints: mc.sourcePoints.filter((p) => !/electrical/i.test(p)),
      subsections: mc.subsections?.filter((s) => !/electrical/i.test(s.heading)),
    }));
    if (tamperedSummary.classificationsAndTypes) {
      tamperedSummary.classificationsAndTypes = tamperedSummary.classificationsAndTypes.map((grp) => ({
        ...grp,
        types: grp.types.filter((t) => !/electrical/i.test(t.name)),
      }));
    }
    tamperedSummary.importantDefinitions = tamperedSummary.importantDefinitions.filter(
      (d) => !/electrical/i.test(d.term + ' ' + d.definition)
    );
    tamperedSummary.importantFacts = tamperedSummary.importantFacts.filter(
      (f) => !/electrical/i.test(f)
    );
    tamperedSummary.keyTakeaways = tamperedSummary.keyTakeaways.filter(
      (k) => !/electrical/i.test(k)
    );

    const auditReport = auditSummaryCompleteness(neuroProfile, tamperedSummary);
    console.log(`   - Tampered Audit isComplete: ${auditReport.isComplete}`);
    console.log(`   - Detected Missing Categories: ${auditReport.missingCategories.join('; ')}`);

    assert.strictEqual(
      auditReport.isComplete,
      false,
      'Completeness validator must detect deliberately omitted classification member'
    );
    assert(
      auditReport.missingCategories.some((mc) => /electrical/i.test(mc)),
      'Validation report must specifically flag Electrical Synapses as omitted'
    );
  });

  // --------------------------------------------------------------------------
  // TEST 4: Distributed Systems Scattered Classification (Routine vs Non-routine Problems)
  // --------------------------------------------------------------------------
  record('Scattered Classification Reconstruction (Routine vs Non-routine across Pages 1 & 3)', () => {
    const csProfile = analyzeDocumentIntelligence(DISTRIBUTED_SYSTEMS_DOC, {
      title: 'Distributed Systems & Cloud Computing',
    });

    const probCls = csProfile.classifications.find(
      (c) =>
        /problem|operational challenges/i.test(c.category) ||
        c.members.some((m) => /routine problem/i.test(m))
    );
    assert(probCls, 'Must detect Problems classification');
    assert(
      probCls.members.some((m) => /routine/i.test(m)),
      'Must detect Routine Problems from Page 1'
    );
    assert(
      probCls.members.some((m) => /non-routine/i.test(m)),
      'Must detect Non-routine Problems from Page 3'
    );

    const cloudCls = csProfile.classifications.find((c) => /cloud|deployment/i.test(c.category));
    assert(cloudCls, 'Must detect Cloud Deployment Models');
    assert(cloudCls.members.length >= 3, 'Must detect multiple cloud deployment members');

    const csDetailed = generateExtractiveSummary(
      'Distributed Systems & Cloud Computing',
      'Computer Science',
      DISTRIBUTED_SYSTEMS_DOC,
      'detailed'
    );
    assert(/routine problem/i.test(csDetailed.markdown), 'Summary must include Routine Problems');
    assert(
      /non-routine problem/i.test(csDetailed.markdown),
      'Summary must include Non-routine Problems'
    );

    console.log(`   - Detected Scattered Problem Classification: ${probCls.members.join(' AND ')}`);
    console.log(`   - Detected Cloud Models: ${cloudCls.members.join(', ')}`);
  });

  // --------------------------------------------------------------------------
  // TEST 5: Thermodynamics Formulas with Variables
  // --------------------------------------------------------------------------
  record('Physics Formulas with Variables (PV = nRT & First Law)', () => {
    const thermoProfile = analyzeDocumentIntelligence(THERMODYNAMICS_PHYSICS_DOC, {
      title: 'Classical Thermodynamics & Gas Laws',
    });

    assert.strictEqual(thermoProfile.subjectArea, 'Physics');
    assert(thermoProfile.formulas.length >= 2, 'Must extract thermodynamic formulas');

    const idealGasFormula = thermoProfile.formulas.find(
      (f) => /PV\s*=\s*nRT/i.test(f.expressionOrStructure) || /Ideal Gas/i.test(f.name)
    );
    assert(idealGasFormula, 'Must detect Ideal Gas Equation PV = nRT');
    console.log(
      `   - Detected Formula: ${idealGasFormula.name} (${idealGasFormula.expressionOrStructure})`
    );
    if (idealGasFormula.variables.length > 0) {
      console.log(
        `     Variables: ${idealGasFormula.variables.map((v) => `${v.symbol} = ${v.meaning}`).join(', ')}`
      );
    }

    const firstLaw = thermoProfile.formulas.find((f) =>
      /ΔU|internal energy/i.test(f.expressionOrStructure + ' ' + f.name)
    );
    assert(firstLaw, 'Must detect First Law of Thermodynamics equation');
  });

  // --------------------------------------------------------------------------
  // TEST 6: Quiz Engine Full-Document Sampling Across Beginning, Middle, End
  // --------------------------------------------------------------------------
  record('Quiz Engine Full-Document Sampling & Repeat Avoidance', () => {
    const questions = generateGroundedQuizQuestions(NEUROBIOLOGY_ACADEMIC_DOC, 10, 'intermediate', {
      title: 'Cellular Neurobiology Exam',
    });

    assert.strictEqual(questions.length, 10, 'Must generate 10 questions');

    const topicsSampled = new Set(questions.map((q) => q.topicTag));
    console.log(`   - Topics sampled in 10-question assessment: ${Array.from(topicsSampled).join('; ')}`);
    assert(topicsSampled.size >= 3, 'Must sample across at least 3 distinct topics/sections');

    const cognitiveBands = new Set(questions.map((q) => q.cognitiveBand));
    console.log(`   - Cognitive bands represented: ${Array.from(cognitiveBands).join(', ')}`);
    assert(cognitiveBands.size >= 2, 'Must span multiple cognitive bands');

    const questionStems = questions.map((q) => q.question.toLowerCase());
    assert.strictEqual(new Set(questionStems).size, 10, 'Every question stem must be unique');

    const historyExcluded = new Set([
      questionStems[0].replace(/[^a-z0-9]+/g, ''),
      questionStems[1].replace(/[^a-z0-9]+/g, ''),
    ]);
    const freshQuestions = generateGroundedQuizQuestions(
      NEUROBIOLOGY_ACADEMIC_DOC,
      10,
      'intermediate',
      {
        title: 'Cellular Neurobiology Retake',
        excludeStemFingerprints: historyExcluded,
        variationSeed: 'student-attempt-2',
      }
    );
    const freshStems = freshQuestions.map((q) => q.question.toLowerCase());
    assert(!freshStems.includes(questionStems[0]), 'Retake must exclude previously tested question');
    console.log('   - Repeat Avoidance: verified fresh question selection on student retake');
  });

  // --------------------------------------------------------------------------
  // TEST 7: Shared Intelligence Integration in AI Tutor
  // --------------------------------------------------------------------------
  await recordAsync('AI Tutor Shares Reconstructed Outline & Complete Classifications', async () => {
    const tutorRag = await buildTutorRagContext({
      message:
        'Explain how electrical synapses differ from chemical synapses and what their structural components are.',
      currentTopic: 'Synaptic Transmission',
      currentStep: 3,
      tutorMode: 'standard',
      history: [],
      documentContext: {
        id: 'neuro-doc-1',
        title: 'Cellular Neurobiology Lecture.pdf',
        content: NEUROBIOLOGY_ACADEMIC_DOC,
      },
      userId: 'test-student-42',
      hasImage: false,
    });

    assert.strictEqual(tutorRag.knowledgeSource, 'hybrid');
    assert(tutorRag.sources.length >= 2, 'Must retrieve multiple relevant passages across pages');

    const promptBlock = tutorRag.documentContextPromptBlock;
    assert(
      promptBlock.includes('DOCUMENT STRUCTURE OUTLINE:'),
      'Tutor must include reconstructed document structure outline'
    );
    assert(
      promptBlock.includes('Chemical Synapses') && promptBlock.includes('Electrical Synapses'),
      'Tutor prompt block must contain both Chemical and Electrical synapses from reconstructed intelligence'
    );
    console.log('   - Tutor prompt contains Document Structure Outline and Complete Classifications');
  });

  // --------------------------------------------------------------------------
  // TEST 8: Shared Intelligence Integration in AI Chatbot
  // --------------------------------------------------------------------------
  await recordAsync('AI Chatbot Shares Reconstructed Outline & Complete Classifications', async () => {
    const chatRag = await buildChatRagContext({
      message: 'What types of problems exist in computational systems and how do they differ?',
      history: [],
      documentContext: {
        id: 'cs-doc-1',
        title: 'Distributed Systems & Cloud Computing.pdf',
        content: DISTRIBUTED_SYSTEMS_DOC,
      },
      userId: 'test-student-42',
      hasImage: false,
    });

    assert.strictEqual(chatRag.knowledgeSource, 'study_materials');
    assert(
      chatRag.questionType === 'classification' || chatRag.questionType === 'comparison',
      `Expected classification or comparison questionType, got ${chatRag.questionType}`
    );

    const promptBlock = chatRag.documentContextPromptBlock;
    assert(
      promptBlock.includes('DOCUMENT STRUCTURE OUTLINE:'),
      'Chatbot must include reconstructed document structure outline'
    );
    assert(
      promptBlock.includes('Routine Problems') && promptBlock.includes('Non-routine Problems'),
      'Chatbot prompt block must contain both Routine and Non-routine problems'
    );
    console.log('   - Chatbot prompt contains Document Structure Outline and Scattered Classification Members');
  });

  console.log('\n================================================================');
  console.log(`VERIFICATION SUMMARY: ${passedTests}/${totalTests} TESTS PASSED CLEANLY (100%)`);
  console.log('================================================================');
}

runAcademicVerification().catch((err) => {
  console.error('Academic Verification Failed:', err);
  process.exit(1);
});
