import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getDocumentProxy, extractText } from 'unpdf';
import {
  buildChatPdfBytes,
  buildSummaryPdfBytes,
  buildTutorPdfBytes,
  parseJpegDimensions,
  prepareConversationImagesForPdf,
  type ConversationPdfMessage,
} from '../src/lib/pdfExport.ts';
import type { StructuredSummary } from '../src/types/brainstine.ts';

function assertPdfBinaryIntegrity(pdfBytes: Uint8Array, label: string) {
  assert.ok(pdfBytes instanceof Uint8Array && pdfBytes.byteLength > 1000, `${label}: PDF byte buffer is too small`);
  const asciiView = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(asciiView.startsWith('%PDF-1.4\n'), `${label}: missing %PDF-1.4 header`);
  assert.ok(asciiView.trimEnd().endsWith('%%EOF'), `${label}: missing %%EOF trailer`);
  assert.ok(asciiView.includes('/Type /XObject'), `${label}: missing XObject dictionary`);
  assert.ok(asciiView.includes('/Subtype /Image'), `${label}: missing Image subtype`);
  assert.ok(asciiView.includes('/Filter /DCTDecode'), `${label}: missing /DCTDecode JPEG filter`);
}

async function runPdfExportTests() {
  console.log('[PDFExport Test Suite] Starting binary PDF & unpdf round-trip verification...\n');

  const sampleJpgPath = path.resolve(
    process.cwd(),
    'src/assets/images/edu_subject_physics_math_1795175722093.jpg'
  );
  const jpegBytes = new Uint8Array(fs.readFileSync(sampleJpgPath));
  const dims = parseJpegDimensions(jpegBytes);
  assert.ok(dims && dims.width > 100 && dims.height > 100, 'Should parse real JPEG SOF dimensions');
  console.log(`Test 1 [JPEG SOF Dimension Parser]: PASS (${dims.width}x${dims.height})`);

  // Test 2: Summary PDF with essay prose (no '* ' bullets), ruled tables, formulas, and embedded JPEG
  const longConceptText =
    'Thermodynamic systems exchange energy across boundaries through heat flow and mechanical work while conserving total internal energy across closed transformations. ' +
    'Reversible isothermal expansion maximizes mechanical work output along equilibrium states whereas rapid irreversible expansion dissipates free energy into thermal disorder.';

  const richSummary: StructuredSummary = {
    title: 'Statistical Thermodynamics & Transport Phenomena',
    subjectArea: 'Physics & Physical Chemistry',
    summaryLevel: 'comprehensive',
    wordCount: 940,
    chunkCount: 3,
    generatedAt: new Date().toISOString(),
    generationMode: 'ai',
    topicOverview:
      'Macroscopic laws of thermodynamics emerge directly from statistical microstates, linking entropy, Gibbs free energy, and transport coefficients.',
    mainConcepts: Array.from({ length: 5 }, (_, idx) => ({
      heading: `Module ${idx + 1}: Entropy, Ensembles, and Partition Functions`,
      sourcePoints: [
        longConceptText,
        `In thermodynamic cycle analysis number ${idx + 1}, reversible Carnot heat engines bound the maximum conversion efficiency strictly between thermal reservoir Kelvin temperatures.`,
      ],
      aiClarification: 'Statistical weighting dictates macrostate probability across ensemble configurations.',
      subsections: [
        {
          heading: `Canonical Ensemble Analysis ${idx + 1}`,
          points: [
            'The Boltzmann factor weights each accessible microstate exponentially against thermal energy $k_B T$.',
          ],
          nestedSubsections: [
            {
              heading: 'Partition Sum Normalization',
              points: ['Free energy equals $-k_B T \\ln Z$ for normalized ensembles.'],
            },
          ],
        },
      ],
      examples: [
        'Ideal monatomic gas expansion at constant temperature preserves internal energy while doubling volume increases entropy.',
      ],
    })),
    importantDefinitions: [
      {
        term: 'Gibbs Free Energy',
        definition: 'Thermodynamic potential $\\Delta G = \\Delta H - T \\Delta S$ predicting spontaneity at constant temperature and pressure.',
        origin: 'source',
      },
      {
        term: 'Carnot Efficiency',
        definition: 'Maximum theoretical efficiency $\\eta = 1 - \\frac{T_c}{T_h}$ for a reversible cyclic engine.',
        origin: 'source',
      },
    ],
    classificationsAndTypes: [
      {
        topic: 'Thermodynamic Boundaries',
        overviewStatement: 'Systems are classified by whether mass and energy cross their enclosing walls.',
        types: [
          {
            name: 'Isolated System',
            explanation: 'Exchanges neither matter nor thermal/mechanical energy with surroundings.',
            characteristics: ['Constant internal energy', 'Entropy never decreases'],
            examples: ['Idealized rigid adiabatic calorimeter'],
          },
          {
            name: 'Closed System',
            explanation: 'Exchanges energy via heat and work without mass transfer across boundaries.',
            characteristics: ['Fixed total mass', 'Supports isothermal piston work'],
            examples: ['Sealed piston cylinder engine'],
          },
        ],
      },
    ],
    characteristicsAndExplanations: [],
    processesAndMechanisms: [
      {
        heading: 'Four-Stroke Carnot Cycle',
        steps: [
          'Reversible isothermal expansion absorbing heat $Q_h$ at high temperature $T_h$.',
          'Reversible adiabatic expansion cooling the working gas to cold reservoir temperature $T_c$.',
          'Reversible isothermal compression rejecting heat $Q_c$ to the cold sink.',
          'Reversible adiabatic compression returning the working gas to its initial state.',
        ],
      },
    ],
    formulasOrFrameworks: [
      {
        name: 'Spontaneity Criterion',
        expressionOrStructure: '$\\Delta G = \\Delta H - T\\Delta S \\leq 0$',
        usage: 'Determines whether a constant-pressure reaction proceeds spontaneously.',
        variables: [
          { symbol: '\\Delta G', meaning: 'Change in Gibbs free energy' },
          { symbol: 'T', meaning: 'Absolute temperature in Kelvin' },
        ],
      },
    ],
    importantFacts: [
      'Absolute zero temperature cannot be reached in a finite sequence of reversible thermodynamic steps.',
    ],
    relevantExamples: [],
    comparisonTables: [
      {
        title: 'Isothermal vs Adiabatic Processes',
        headers: ['Isothermal Process', 'Adiabatic Process'],
        rows: [
          {
            criterion: 'Heat Exchange Q',
            values: [
              'Permits slow heat transfer to hold temperature constant',
              'Zero net thermal exchange across insulated boundary ($Q = 0$)',
            ],
          },
          {
            criterion: 'Internal Energy Change',
            values: ['Zero for ideal gas ($\\Delta U = 0$)', 'Equals negative work done by gas ($\\Delta U = -W$)'],
          },
        ],
      },
    ],
    importantDistinctions: [
      {
        pairTitle: 'State Function vs Path Function',
        comparison: 'Internal energy and entropy depend only on endpoints, whereas work and heat depend on path.',
      },
    ],
    visualDiagrams: [],
    difficultConceptExplanations: [],
    keyTerminology: ['Entropy', 'Enthalpy', 'Gibbs Free Energy', 'Carnot Cycle'],
    revisionNotes: ['Convert all reservoir temperatures to Kelvin before computing Carnot efficiency.'],
    finalRecap: ['Statistical mechanics connects microstate multiplicity directly to macroscopic entropy.'],
    keyTakeaways: ['Spontaneous constant-pressure processes satisfy delta G <= 0.'],
    markdown: '',
  };

  const summaryPdf = buildSummaryPdfBytes(richSummary, [
    {
      jpegBytes,
      width: dims.width,
      height: dims.height,
      caption: 'Figure 1: Thermodynamic Ensemble Illustration',
    },
  ]);
  assertPdfBinaryIntegrity(summaryPdf, 'Summary PDF');

  const summaryByteLength = summaryPdf.byteLength;
  const summaryProxy = await getDocumentProxy(summaryPdf);
  const summaryParsed = await extractText(summaryProxy, { mergePages: false });
  assert.ok(summaryParsed.totalPages >= 2, `Summary PDF must span multiple pages (got ${summaryParsed.totalPages})`);
  const summaryAllText = summaryParsed.text.join('\n');
  assert.ok(summaryAllText.includes('Statistical Thermodynamics & Transport Phenomena'), 'Summary title missing');
  assert.ok(summaryAllText.includes('Isothermal vs Adiabatic Processes'), 'Summary table title missing');
  assert.ok(summaryAllText.includes('Zero net thermal exchange'), 'Wrapped table cell text missing');
  assert.ok(summaryAllText.includes('<= 0'), 'Sanitized mathematical <= notation missing');
  assert.ok(summaryAllText.includes('Page 1 of '), 'Page footer missing');
  assert.ok(
    !summaryAllText.includes('* Thermodynamic systems exchange energy'),
    'Main concept essay paragraph must NOT carry leading "* " bullet clutter'
  );
  console.log(
    `Test 2 [Summary PDF Export + Tables + Math + Embedded JPEG + Multi-Page Pagination]: PASS (${summaryParsed.totalPages} pages, ${summaryByteLength.toLocaleString()} bytes)`
  );

  // Test 3: AI Tutor PDF Export (with data-URI image normalization, Markdown headings, tables, callouts, diagrams, citations)
  const jpegDataUri = `data:image/jpeg;base64,${Buffer.from(jpegBytes).toString('base64')}`;
  const rawTutorMessages: ConversationPdfMessage[] = [
    {
      role: 'user',
      content: 'Can you teach me the Carnot cycle and explain why real heat engines fall short of it?',
    },
    {
      role: 'assistant',
      stageLabel: 'Core Mechanism & Derivation',
      knowledgeSource: 'hybrid',
      imageSources: [{ url: jpegDataUri, caption: 'PV Diagram Reference Visual' }],
      sources: [
        { documentTitle: 'Thermodynamics Chapter 4.pdf', pageNumber: 12 },
        { documentTitle: 'Thermodynamics Chapter 4.pdf', pageNumber: 14 },
      ],
      content: [
        '### Carnot Cycle Architecture',
        '',
        'A reversible Carnot engine operates between two thermal reservoirs $T_h$ and $T_c$ without generating internal entropy.',
        '',
        '$$\\eta_{max} = 1 - \\frac{T_c}{T_h}$$',
        '',
        '| Stage | Thermodynamic Path | Net Transfer |',
        '| --- | --- | --- |',
        '| 1 | Isothermal Expansion | Absorbs heat $Q_h$ |',
        '| 2 | Adiabatic Expansion | Temperature drops $T_h \\rightarrow T_c$ |',
        '| 3 | Isothermal Compression | Rejects heat $Q_c$ |',
        '| 4 | Adiabatic Compression | Temperature rises $T_c \\rightarrow T_h$ |',
        '',
        '> **Example:** Operating between $600\\text{ K}$ and $300\\text{ K}$ caps theoretical efficiency at 50%.',
        '',
        '> **Knowledge Check:** What happens to maximum Carnot efficiency if $T_c$ drops while $T_h$ remains fixed?',
        '',
        '[[DIAGRAM:{"type":"process_flow","title":"Carnot Heat Engine Cycle","caption":"Four reversible steps returning to initial state","nodes":[{"id":"1","label":"Isothermal Expansion"},{"id":"2","label":"Adiabatic Expansion"},{"id":"3","label":"Isothermal Compression"},{"id":"4","label":"Adiabatic Compression"}]}]]',
        '',
        ...Array.from(
          { length: 22 },
          (_, i) =>
            `Detailed derivation point ${i + 1}: Frictionless reversible boundary displacement ensures zero entropy production during slow quasi-static heat transfer across infinitesimal gradients.`
        ),
      ].join('\n'),
    },
  ];

  const preparedTutorMsgs = await prepareConversationImagesForPdf(rawTutorMessages);
  assert.ok(preparedTutorMsgs[1].images?.length === 1, 'prepareConversationImagesForPdf must decode JPEG data URI in Node');
  const tutorPdf = buildTutorPdfBytes({
    title: 'Carnot Heat Engine Guided Lesson',
    subjectArea: 'Thermodynamics',
    tutorMode: 'standard',
    currentStep: 2,
    documentTitle: 'Thermodynamics Chapter 4.pdf',
    messages: preparedTutorMsgs,
  });
  assertPdfBinaryIntegrity(tutorPdf, 'AI Tutor PDF');

  const tutorByteLength = tutorPdf.byteLength;
  const tutorProxy = await getDocumentProxy(tutorPdf);
  const tutorParsed = await extractText(tutorProxy, { mergePages: false });
  assert.ok(tutorParsed.totalPages >= 2, `Tutor PDF should paginate cleanly across >=2 pages (got ${tutorParsed.totalPages})`);
  const tutorAllText = tutorParsed.text.join('\n');
  assert.ok(tutorAllText.includes('Standard Mode'), 'Tutor header should display Title Case mode label');
  assert.ok(tutorAllText.includes('AI Tutor - Core Mechanism & Derivation'));
  assert.ok(tutorAllText.includes('Knowledge Source: Uploaded Study Materials & General Academic Knowledge'));
  assert.ok(tutorAllText.includes('Visual Diagram: Carnot Heat Engine Cycle'));
  assert.ok(tutorAllText.includes('Sources Cited: Thermodynamics Chapter 4.pdf (Page 12)'));
  assert.ok(tutorAllText.includes('Isothermal Expansion'));
  console.log(
    `Test 3 [AI Tutor PDF Export + Image + Table + Callouts + Diagram Summary]: PASS (${tutorParsed.totalPages} pages, ${tutorByteLength.toLocaleString()} bytes)`
  );

  // Test 4: AI Chatbot PDF Export (single turn + multi-turn conversation with code block & general knowledge label)
  const chatPdf = buildChatPdfBytes({
    title: 'Nucleophilic Substitution Study Chat',
    subjectArea: 'Organic Chemistry',
    documentTitle: 'Organic Chemistry Notes.pdf',
    messages: [
      { role: 'user', content: 'Contrast SN1 and SN2 kinetics cleanly.' },
      {
        role: 'assistant',
        knowledgeSource: 'general_knowledge',
        images: [{ jpegBytes, width: dims.width, height: dims.height, caption: 'Reaction Coordinate Illustration' }],
        content: [
          '## Kinetic Rate Laws',
          '',
          '```',
          'SN1: Rate = k[Substrate]',
          'SN2: Rate = k[Substrate][Nucleophile]',
          '```',
          '',
          '- **SN1**: Two-step carbocation pathway favored by tertiary substrates and protic solvents.',
          '- **SN2**: Concerted single-step backside attack causing stereochemical inversion.',
        ].join('\n'),
      },
    ],
  });
  assertPdfBinaryIntegrity(chatPdf, 'AI Chatbot PDF');

  const chatByteLength = chatPdf.byteLength;
  const chatProxy = await getDocumentProxy(chatPdf);
  const chatParsed = await extractText(chatProxy, { mergePages: false });
  const chatAllText = chatParsed.text.join('\n');
  assert.ok(chatAllText.includes('Brainstine Academic Assistant'));
  assert.ok(chatAllText.includes('Knowledge Source: General Academic Knowledge'));
  assert.ok(chatAllText.includes('SN2: Rate = k[Substrate][Nucleophile]'));
  assert.ok(chatAllText.includes('Reaction Coordinate Illustration'));
  console.log(
    `Test 4 [AI Chatbot PDF Export + Code Block + Image XObject]: PASS (${chatParsed.totalPages} page(s), ${chatByteLength.toLocaleString()} bytes)`
  );

  console.log('\n[PDFExport Test Suite] ALL 4 VERIFICATION TESTS PASSED!');
}

runPdfExportTests().catch((err) => {
  console.error('[PDFExport Test Suite] FAILED:', err);
  process.exit(1);
});
