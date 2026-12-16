import assert from 'node:assert/strict';
import http from 'node:http';
import { createApiApp } from './createApiApp.ts';
import { buildChatRagContext } from './chatRagService.ts';
import { buildTutorRagContext } from './tutorRagService.ts';
import { generateHybridAssessmentQuestions } from './quizEngine.ts';
import { generateHybridSummary } from './summaryEngine.ts';
import {
  clearGenerationCache,
  createStreamingReasoningFilter,
  getGroqServiceDiagnostics,
  resetGroqRotationState,
  runMasterAiGeneration,
  runMasterAiStream,
  stripInternalReasoning,
} from './groqService.ts';
import {
  executeHybridAiRotation,
  HYBRID_INTELLIGENCE_VERSION,
  validateAndFinalizeQuizQuestions,
  validateHybridConversationalReply,
  validateSummaryEnhancementText,
} from './hybridIntelligenceEngine.ts';
import { COS_102_PROBLEM_SOLVING_DOC } from './cos102TestFixture.ts';
import type { GeneratedQuizPayload, StructuredSummary } from '../src/types/brainstine.ts';
import { buildSummaryPdfBytes } from '../src/lib/pdfExport.ts';

async function startTestServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

async function runHybridEngineTests() {
  console.log(`[HybridEngine Test Suite] Verifying ${HYBRID_INTELLIGENCE_VERSION} across all Brainstine modules...\n`);

  const sampleDoc = `[Page 1]
## Thermodynamics & First Law
Thermodynamics is defined as the branch of physical science governing energy conservation, heat transfer, and mechanical work.
The First Law of Thermodynamics states that internal energy change equals heat added minus work done by the system: dU = Q - W.
Enthalpy refers to total heat content under constant pressure conditions.

[Page 2]
## Entropy & Carnot Efficiency
Entropy is a state function measuring microscopic disorder and energy dispersal in spontaneous processes.
The Second Law requires total entropy of an isolated system to increase or remain constant for reversible cycles.
Carnot Efficiency: eta = 1 - (Tc / Th), where Tc is cold reservoir temperature in Kelvin and Th is hot reservoir temperature in Kelvin.
Unlike reversible Carnot cycles, real heat engines experience friction and irreversible thermal losses.`;

  // 1. Hybrid Summary Engine (Offline Deterministic Fallback & Metadata Structure)
  const simpleSummary = await generateHybridSummary(
    'Thermodynamics Notes',
    'Physics',
    sampleDoc,
    'simple'
  );
  assert.ok(simpleSummary.topicOverview.length >= 20, 'Summary should produce a topicOverview');
  assert.ok(simpleSummary.mainConcepts.length >= 2, 'Summary should preserve document mainConcepts');
  assert.ok(simpleSummary.hybridArchitecture, 'Summary must attach hybridArchitecture metadata');
  assert.equal(simpleSummary.hybridArchitecture?.engine, '50/50-hybrid');
  assert.equal(
    simpleSummary.hybridArchitecture!.deterministicShare + simpleSummary.hybridArchitecture!.aiShare,
    100
  );
  assert.equal(simpleSummary.hybridArchitecture?.groundingValidated, true);
  console.log(
    `Test 1 [Hybrid Summarizer Offline Fallback & Metadata]: PASS (mode=${simpleSummary.generationMode}, split=${simpleSummary.hybridArchitecture?.deterministicShare}/${simpleSummary.hybridArchitecture?.aiShare})`
  );

  // 2. Independent Topic-Based Quiz & Exam Generation (zero uploaded document text)
  const topicExam = await generateHybridAssessmentQuestions({
    sourceMode: 'topic',
    sourceText: '',
    topicTitle: 'Macroeconomics Monetary Policy',
    questionCount: 8,
    difficulty: 'intermediate',
    assessmentMode: 'exam',
    useLibraryContext: false,
    userId: 'hybrid-tester',
    accessToken: null,
  });
  assert.ok(topicExam.questions.length >= 4, `Expected topic exam questions, got ${topicExam.questions.length}`);
  assert.equal(topicExam.hybridArchitecture.engine, '50/50-hybrid');
  assert.equal(topicExam.hybridArchitecture.groundingMode, 'topic');
  for (const q of topicExam.questions) {
    assert.ok(Array.isArray(q.options), `Question ${q.number} must include options`);
    assert.equal(q.options.length, 4, `Question ${q.number} must have 4 options`);
    assert.equal(new Set(q.options).size, 4, `Question ${q.number} options must be unique`);
    assert.ok(
      typeof q.correctOptionIndex === 'number' && q.correctOptionIndex >= 0 && q.correctOptionIndex <= 3,
      `Question ${q.number} must have valid correctOptionIndex`
    );
    assert.equal(q.expectedAnswer, q.options[q.correctOptionIndex]);
  }
  console.log(
    `Test 2 [Independent Topic Exam Generation]: PASS (${topicExam.questions.length} Qs, subject="${topicExam.subjectArea}", provider=${topicExam.hybridArchitecture.provider})`
  );

  // 3. Document-Based Hybrid Quiz Generation + Short-Doc Anti-Fabrication Cap
  const docQuiz = await generateHybridAssessmentQuestions({
    sourceMode: 'material',
    sourceText: sampleDoc,
    topicTitle: 'Thermodynamics & Entropy',
    questionCount: 6,
    difficulty: 'mixed',
    assessmentMode: 'practice',
    userId: 'hybrid-tester',
    accessToken: null,
  });
  assert.ok(docQuiz.questions.length >= 4 && docQuiz.questions.length <= 6);
  assert.equal(docQuiz.hybridArchitecture.groundingMode, 'document');
  for (const q of docQuiz.questions) {
    assert.ok(Array.isArray(q.options), `Question ${q.number} must include options`);
    assert.equal(q.options.length, 4);
    assert.equal(new Set(q.options).size, 4);
    assert.equal(q.expectedAnswer, q.options[q.correctOptionIndex!]);
    assert.ok(!/\bPage\s+\d+\b/i.test(q.topicTag || ''), 'topicTag must not leak Page N');
  }

  const tinyDocResult = await generateHybridAssessmentQuestions({
    sourceMode: 'text',
    sourceText:
      'Osmosis moves water across a semipermeable membrane toward higher solute concentration. Turgor pressure maintains plant cell rigidity.',
    topicTitle: 'Short Osmosis Note',
    questionCount: 25,
    difficulty: 'intermediate',
    assessmentMode: 'practice',
    userId: 'hybrid-tester',
    accessToken: null,
  });
  assert.ok(
    tinyDocResult.questions.length < 15,
    `Short 2-sentence document must stay strictly bounded without fabrication (got ${tinyDocResult.questions.length})`
  );
  console.log(
    `Test 3 [Document Hybrid Quiz & Anti-Fabrication Cap]: PASS (doc=${docQuiz.questions.length} Qs, tinyDoc=${tinyDocResult.questions.length}/25 Qs)`
  );

  // 4. Deterministic Validators (Quiz Validator + Summary Validator + Reply Validator with Markdown Newlines)
  const validatedQuiz = validateAndFinalizeQuizQuestions({
    questions: [
      {
        id: 'cand-1',
        number: 1,
        type: 'objective',
        maxMarks: 1,
        question: 'According to [Page 2], what does Entropy measure?',
        options: ['Microscopic disorder', 'Thermal conductivity', 'Electrical charge', 'Nuclear binding'],
        correctOptionIndex: 0,
        expectedAnswer: 'Microscopic disorder',
        explanation: 'See [Page 2]: Entropy measures microscopic disorder.',
        topicTag: 'Page 2 - Entropy & Carnot Efficiency',
        cognitiveBand: 'knowledge',
        questionCategory: 'definition',
      },
      {
        id: 'cand-2',
        number: 2,
        type: 'objective',
        maxMarks: 1,
        question: 'Unrelated completely invented astrophysics black hole Hawking radiation claim with zero overlap',
        options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
        correctOptionIndex: 0,
        expectedAnswer: 'Alpha',
        explanation: 'Unrelated',
        topicTag: 'Astrophysics',
        cognitiveBand: 'analysis',
        questionCategory: 'analytical',
      },
    ],
    targetCount: 5,
    difficulty: 'intermediate',
    groundingMode: 'document',
    sourceCorpusTokens: new Set([
      'entropy',
      'measure',
      'measures',
      'microscopic',
      'disorder',
      'thermal',
      'carnot',
      'efficiency',
    ]),
    defaultTopicTag: 'Thermodynamics',
    shuffle: false,
    shuffleFn: (qs) => qs,
  });
  assert.equal(validatedQuiz.length, 1, 'Document validator must drop ungrounded out-of-corpus question');
  assert.ok(!/\[Page 2\]/i.test(validatedQuiz[0].question), 'Must strip [Page N] artifacts from stems');
  assert.equal(validatedQuiz[0].topicTag, 'Entropy & Carnot Efficiency', 'Must strip Page N prefix from topicTag');

  assert.ok(
    validateSummaryEnhancementText(
      'Thermodynamics governs energy conservation and heat transfer.',
      [sampleDoc],
      sampleDoc.toLowerCase()
    ).length > 0
  );
  assert.equal(
    validateSummaryEnhancementText(
      'Quantum chromodynamics describes gluon color confinement inside quarks.',
      [sampleDoc],
      sampleDoc.toLowerCase()
    ),
    ''
  );

  const cleanedGeneralReply = validateHybridConversationalReply({
    reply:
      '### Overview\n\nSupply and demand determine market equilibrium (Page 4).\n\n- **Equilibrium** — quantity supplied equals quantity demanded [Page 12].',
    knowledgeSource: 'general_knowledge',
    availablePages: [],
  });
  assert.ok(!cleanedGeneralReply.includes('Page 4') && !cleanedGeneralReply.includes('Page 12'));
  assert.ok(cleanedGeneralReply.includes('### Overview\n\n'), 'Must preserve Markdown paragraph newlines!');
  assert.ok(cleanedGeneralReply.includes('\n\n- **Equilibrium**'), 'Must preserve Markdown list newlines!');
  console.log('Test 4 [Deterministic Anti-Hallucination & Markdown Preservation Guards]: PASS');

  // 5. Shared RAG Integration & User Isolation (Chat & Tutor)
  const chatRag = await buildChatRagContext({
    message: 'How do you compute Carnot efficiency?',
    history: [],
    studyMaterials: [
      { id: 'mat-owned', userId: 'student-a', title: 'Thermo.pdf', extractedText: sampleDoc },
      { id: 'mat-foreign', userId: 'student-b', title: 'Secret.pdf', extractedText: 'Private foreign exam notes.' },
    ],
    userId: 'student-a',
    hasImage: false,
  });
  assert.ok(chatRag.sources.length >= 1, 'Chat RAG should retrieve relevant Thermodynamics passage');
  assert.ok(
    !chatRag.documentContextPromptBlock.includes('Private foreign exam notes.'),
    'Must isolate foreign user materials'
  );

  const tutorRag = await buildTutorRagContext({
    message: 'Teach me about Carnot efficiency and entropy.',
    quickAction: 'Start guided lesson',
    currentStep: 1,
    tutorMode: 'standard',
    history: [],
    studyMaterials: [{ id: 'mat-owned', userId: 'student-a', title: 'Thermo.pdf', extractedText: sampleDoc }],
    userId: 'student-a',
    hasImage: false,
  });
  assert.ok(tutorRag.sources.length >= 1, 'Tutor RAG should retrieve relevant passage via shared hybrid retriever');
  console.log('Test 5 [Shared Chat/Tutor Hybrid RAG & User Isolation]: PASS');

  // 6. Active 50/50 AI + Deterministic Hybrid Verification (Mocked Groq Provider + Live Express Endpoints)
  const originalFetch = globalThis.fetch;
  const originalGroqKey = process.env.GROQ_API_KEY_1;
  process.env.GROQ_API_KEY_1 = 'gsk_test_mock_hybrid_key_123456';

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('api.groq.com/openai/v1/chat/completions')) {
      const bodyStr = typeof init?.body === 'string' ? init.body : '';
      const parsedBody = bodyStr ? JSON.parse(bodyStr) : {};
      const sysText = String(parsedBody?.messages?.[0]?.content || '');
      const userText = String(parsedBody?.messages?.[1]?.content || '');
      const isStream = Boolean(parsedBody?.stream);

      if (isStream) {
        const sseChunk =
          'data: {"choices":[{"delta":{"content":"### Hybrid Answer\\n\\nMacroeconomic equilibrium equates aggregate demand and aggregate supply.\\n\\n[[CHAT_META:{\\"suggestedTitle\\":\\"Aggregate Supply Equilibrium\\",\\"subjectArea\\":\\"Economics\\"}]]"}}]}\n\n' +
          'data: [DONE]\n\n';
        return new Response(sseChunk, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }

      if (sysText.includes('50% AI Reasoning & Synthesis Layer')) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    enhancedOverview:
                      'Thermodynamics links internal energy conservation (dU = Q - W) and enthalpy with entropy constraints governing Carnot engine efficiency.',
                    conceptEnhancements: [
                      {
                        heading: 'Thermodynamics & First Law',
                        polishedClarification:
                          'Energy changes inside a system balance heat input against mechanical work while enthalpy captures constant-pressure heat flow.',
                      },
                    ],
                    difficultClarifications: [],
                    enhancedTakeaways: [
                      'The First Law tracks internal energy via dU = Q - W.',
                      'Carnot efficiency depends strictly on reservoir Kelvin temperatures Tc and Th.',
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (
        userText.toLowerCase().includes('requested batch count') ||
        sysText.toLowerCase().includes('academic assessment')
      ) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    questions: [
                      {
                        question: 'How does central bank open market purchasing of government bonds affect bank reserves and interest rates?',
                        options: [
                          'It expands bank reserves and lowers short-term policy interest rates.',
                          'It shrinks money supply and raises commercial reserve ratios.',
                          'It eliminates fiscal taxation across all households.',
                          'It fixes gold exchange convertibility permanently.',
                        ],
                        correctOptionIndex: 0,
                        explanation: 'Buying bonds injects reserves into commercial banks, lowering the federal funds rate.',
                        topicTag: 'Open Market Operations',
                        cognitiveBand: 'application',
                        questionCategory: 'cause_effect',
                      },
                      {
                        question: 'Which macroeconomic policy instrument directly adjusts the interest rate charged to commercial banks borrowing from the central bank?',
                        options: [
                          'The discount rate',
                          'Corporate dividend withholding',
                          'Tariff quota schedules',
                          'Capital depreciation allowances',
                        ],
                        correctOptionIndex: 0,
                        explanation: 'The discount rate governs direct central bank lending to commercial banks.',
                        topicTag: 'Monetary Instruments',
                        cognitiveBand: 'knowledge',
                        questionCategory: 'definition',
                      },
                      {
                        question: 'Why does the multiplier effect amplify an initial autonomous investment increase in Keynesian models?',
                        options: [
                          'Each round of household income generates further induced consumption spending.',
                          'Central banks immediately print matching bond certificates.',
                          'Imports exceed exports by a fixed statutory ratio.',
                          'Marginal propensity to save equals unity.',
                        ],
                        correctOptionIndex: 0,
                        explanation: 'Induced consumption passes a fraction (MPC) of each income wave back into aggregate demand.',
                        topicTag: 'Keynesian Multiplier',
                        cognitiveBand: 'analysis',
                        questionCategory: 'analytical',
                      },
                      {
                        question: 'What typically happens when an economy operates beyond full-employment potential GDP and monetary policy tightens?',
                        options: [
                          'Higher interest rates cool investment and dampen inflationary pressure.',
                          'Lower reserve requirements double consumer credit expansion.',
                          'Deflation accelerates velocity through zero interest rates.',
                          'Fiscal deficits automatically vanish within one quarter.',
                        ],
                        correctOptionIndex: 0,
                        explanation: 'Contractionary monetary policy raises borrowing costs to curb excess demand.',
                        topicTag: 'Inflation Stabilization',
                        cognitiveBand: 'comprehension',
                        questionCategory: 'conceptual',
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  suggestedTitle: 'Carnot Efficiency Explained',
                  subjectArea: 'Physics',
                  reply: 'Carnot efficiency equals $1 - T_c / T_h$ in Kelvin.',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  const srv = await startTestServer();
  try {
    // 6a: Active 50/50 Hybrid Summary
    const aiSummary = await generateHybridSummary('Thermodynamics Notes', 'Physics', sampleDoc, 'detailed');
    assert.equal(aiSummary.generationMode, 'ai');
    assert.equal(aiSummary.hybridArchitecture?.deterministicShare, 50);
    assert.equal(aiSummary.hybridArchitecture?.aiShare, 50);

    // 6b: Independent Topic Quiz/Exam over HTTP (must succeed without files & strip answer keys)
    const topicRes = await originalFetch(`${srv.baseUrl}/api/quizzes/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceMode: 'topic',
        sourceText: '',
        topicTitle: 'Macroeconomics Monetary Policy',
        format: 'objective',
        difficulty: 'intermediate',
        questionCount: 5,
        assessmentMode: 'exam',
        timeLimitMinutes: 15,
        useLibraryContext: false,
      }),
    });
    assert.equal(topicRes.status, 200, 'Topic-mode /api/quizzes/generate must succeed with HTTP 200 without uploaded files');
    const topicPayload = (await topicRes.json()) as GeneratedQuizPayload;
    assert.ok(topicPayload.questions.length >= 4);
    assert.equal(topicPayload.hybridArchitecture?.engine, '50/50-hybrid');
    assert.equal(topicPayload.hybridArchitecture?.deterministicShare, 50);
    assert.equal(topicPayload.hybridArchitecture?.aiShare, 50);
    for (const q of topicPayload.questions) {
      assert.equal(q.correctOptionIndex, undefined, 'Sealed endpoint must never leak correctOptionIndex');
      assert.equal(q.expectedAnswer, undefined, 'Sealed endpoint must never leak expectedAnswer');
    }

    // 6c: Section-filtered Summary over HTTP
    const secRes = await originalFetch(`${srv.baseUrl}/api/summaries/extractive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        extractedText: sampleDoc,
        title: 'Thermodynamics Notes',
        summaryLevel: 'detailed',
        selectedSectionIndices: [1],
      }),
    });
    assert.equal(secRes.status, 200, 'Section-filtered summary must succeed with HTTP 200');
    const secPayload = (await secRes.json()) as StructuredSummary;
    assert.equal(secPayload.hybridArchitecture?.engine, '50/50-hybrid');
    assert.ok(
      secPayload.markdown.includes('Entropy') || secPayload.markdown.includes('Carnot'),
      'Section-filtered summary must preserve selected Entropy/Carnot section'
    );

    // 6d: Shared Hybrid Chat Stream Route emits hybridArchitecture in done payload
    const chatStreamRes = await originalFetch(`${srv.baseUrl}/api/ai/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Explain macroeconomic equilibrium',
        needsTitle: true,
        userId: 'hybrid-tester',
      }),
    });
    assert.equal(chatStreamRes.status, 200);
    const chatSse = await chatStreamRes.text();
    assert.ok(chatSse.includes('event: start') && chatSse.includes('event: done'));
    assert.ok(chatSse.includes('"engine":"50/50-hybrid"'), 'Chat SSE done must report 50/50-hybrid engine');

    // 6e: Legacy /api/summaries/generate stays 404
    const legacyRes = await originalFetch(`${srv.baseUrl}/api/summaries/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(legacyRes.status, 404, 'Legacy /api/summaries/generate must remain removed (404)');
    console.log('Test 6 [Active 50/50 AI+Deterministic Flows & Express HTTP Endpoints]: PASS');
  } finally {
    await srv.close();
    globalThis.fetch = originalFetch;
    if (originalGroqKey === undefined) {
      delete process.env.GROQ_API_KEY_1;
    } else {
      process.env.GROQ_API_KEY_1 = originalGroqKey;
    }
  }

  // 7. Strict Priority Sequence (Groq 1 -> Groq 2 -> Groq 3 -> Gemini 3.1 Flash-Lite), Primary Restore & Anti-Duplication
  const origEnvKeys = {
    k1: process.env.GROQ_API_KEY_1,
    k2: process.env.GROQ_API_KEY_2,
    k3: process.env.GROQ_API_KEY_3,
    gem: process.env.GEMINI_API_KEY,
  };
  const origNow = Date.now;
  let timeOffsetMs = 0;

  process.env.GROQ_API_KEY_1 = 'gsk_test_key_1_priority_abcdef';
  process.env.GROQ_API_KEY_2 = 'gsk_test_key_2_failover_abcdef';
  process.env.GROQ_API_KEY_3 = 'gsk_test_key_3_failover_abcdef';
  process.env.GEMINI_API_KEY = 'AIzaSyTestMockGeminiFlashLiteKey_12345';
  resetGroqRotationState();
  clearGenerationCache();

  type MockBehavior = 'ok' | 'rate_limit_5s' | 'server_error' | 'mid_stream_drop';
  const keyBehavior: Record<'key1' | 'key2' | 'key3', MockBehavior> = {
    key1: 'ok',
    key2: 'ok',
    key3: 'ok',
  };
  const callSequenceLog: string[] = [];

  Date.now = () => origNow() + timeOffsetMs;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (url.includes('api.groq.com/openai/v1/chat/completions')) {
      const headers = new Headers(init?.headers);
      const auth = headers.get('authorization') || '';
      const whichKey: 'key1' | 'key2' | 'key3' = auth.includes('key_1')
        ? 'key1'
        : auth.includes('key_2')
          ? 'key2'
          : 'key3';
      callSequenceLog.push(whichKey);

      const bodyStr = typeof init?.body === 'string' ? init.body : '';
      const parsedBody = bodyStr ? JSON.parse(bodyStr) : {};
      const isStream = Boolean(parsedBody?.stream);
      const behavior = keyBehavior[whichKey];

      if (behavior === 'rate_limit_5s') {
        return new Response(JSON.stringify({ error: { message: 'rate_limit_exceeded' } }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'retry-after': '5' },
        });
      }
      if (behavior === 'server_error') {
        return new Response(JSON.stringify({ error: { message: 'backend overload' } }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (isStream && behavior === 'mid_stream_drop') {
        let pulled = 0;
        const stream = new ReadableStream<Uint8Array>({
          pull(controller) {
            const encoder = new TextEncoder();
            if (pulled === 0) {
              pulled += 1;
              controller.enqueue(
                encoder.encode('data: {"choices":[{"delta":{"content":"Partial stream chunk "}}]}\n\n')
              );
              return;
            }
            controller.error(new Error('Simulated mid-stream socket reset'));
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }

      if (isStream) {
        const sseChunk =
          `data: {"choices":[{"delta":{"content":"Streamed from ${whichKey}."}}]}\n\n` +
          'data: [DONE]\n\n';
        return new Response(sseChunk, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }

      return new Response(
        JSON.stringify({
          choices: [{ message: { content: `Completed by ${whichKey}` } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('generativelanguage.googleapis.com')) {
      callSequenceLog.push('gemini-3.1-flash-lite');
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [{ text: 'Completed by Gemini 3.1 Flash-Lite fallback' }],
              },
              finishReason: 'STOP',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return originalFetch(input, init);
  }) as typeof fetch;

  try {
    // 7a: Always tries Groq 1 first when healthy
    callSequenceLog.length = 0;
    const r1 = await runMasterAiGeneration({
      userPrompt: 'Rotation test prompt 1',
      skipCache: true,
      geminiFallback: async () => 'unexpected',
    });
    assert.equal(r1.provider, 'groq-key1');
    assert.deepEqual(callSequenceLog, ['key1']);

    // 7b: Groq 1 (429 retry-after: 5s) -> Groq 2 -> Groq 3
    keyBehavior.key1 = 'rate_limit_5s';
    callSequenceLog.length = 0;
    const r2 = await runMasterAiGeneration({
      userPrompt: 'Rotation test prompt 2',
      skipCache: true,
      geminiFallback: async () => 'unexpected',
    });
    assert.equal(r2.provider, 'groq-key2');
    assert.deepEqual(callSequenceLog, ['key1', 'key2']);

    keyBehavior.key2 = 'server_error';
    callSequenceLog.length = 0;
    const r3 = await runMasterAiGeneration({
      userPrompt: 'Rotation test prompt 3',
      skipCache: true,
      geminiFallback: async () => 'unexpected',
    });
    // key1 is still inside 5s cooldown, so key2 is tried then rotates to key3
    assert.equal(r3.provider, 'groq-key3');
    assert.deepEqual(callSequenceLog, ['key2', 'key3']);

    // 7c: All 3 Groq exhausted -> Hybrid Engine automatically fails over to Gemini 3.1 Flash-Lite
    keyBehavior.key3 = 'rate_limit_5s';
    callSequenceLog.length = 0;
    const r4 = await executeHybridAiRotation({
      systemInstruction: 'You are an academic assistant.',
      userPrompt: 'Rotation test prompt 4 (all Groq exhausted)',
      skipCache: true,
    });
    assert.equal(r4.provider, 'gemini-3.1-flash-lite');
    assert.equal(r4.modelId, 'gemini-3.1-flash-lite');
    assert.ok(r4.text.includes('Gemini 3.1 Flash-Lite'));
    assert.deepEqual(callSequenceLog, ['key3', 'gemini-3.1-flash-lite']);

    // 7d: Advance clock past Groq 1 cooldown (21s > max(5s retry-after, 20s transient)) -> Groq 1 automatically restored as primary
    keyBehavior.key1 = 'ok';
    keyBehavior.key2 = 'ok';
    keyBehavior.key3 = 'ok';
    timeOffsetMs += 21_000;
    callSequenceLog.length = 0;
    const r5 = await runMasterAiGeneration({
      userPrompt: 'Rotation test prompt 5 (primary restore)',
      skipCache: true,
      geminiFallback: async () => 'unexpected',
    });
    assert.equal(r5.provider, 'groq-key1');
    assert.deepEqual(callSequenceLog, ['key1']);

    const diag = getGroqServiceDiagnostics();
    assert.equal(diag.primaryProvider, 'groq-key1');
    assert.equal(diag.lastActiveProvider, 'groq-key1');
    assert.ok(diag.lastPrimaryRestoreAt !== null, 'Diagnostics must record primary restoration timestamp');
    assert.equal(diag.sequenceOrder[0], 'Groq 1');
    assert.equal(diag.sequenceOrder[1], 'Groq 2');
    assert.equal(diag.sequenceOrder[2], 'Groq 3');
    assert.ok(diag.sequenceOrder[3].includes('gemini-3.1-flash-lite'));

    // 7e: Streaming pre-chunk failover, mid-stream anti-duplication guard, & client abort guard
    resetGroqRotationState();
    keyBehavior.key1 = 'rate_limit_5s';
    keyBehavior.key2 = 'ok';
    const streamChunksFailover: string[] = [];
    const s1 = await runMasterAiStream({
      userPrompt: 'Stream failover before chunks',
      onChunk: (c) => streamChunksFailover.push(c),
      geminiFallback: async () => {
        streamChunksFailover.push('SHOULD_NOT_CALL_GEMINI');
      },
    });
    assert.equal(s1.provider, 'groq-key2');
    assert.equal(streamChunksFailover.join(''), 'Streamed from key2.');

    // Mid-stream failure AFTER partial chunk emission must NEVER invoke geminiFallback (prevents duplicate reply)
    resetGroqRotationState();
    keyBehavior.key1 = 'mid_stream_drop';
    let geminiCalledAfterChunk = false;
    const midStreamChunks: string[] = [];
    await assert.rejects(
      () =>
        runMasterAiStream({
          userPrompt: 'Mid-stream anti-duplication guard',
          onChunk: (c) => midStreamChunks.push(c),
          geminiFallback: async () => {
            geminiCalledAfterChunk = true;
          },
        }),
      /socket reset|aborted/i
    );
    assert.equal(midStreamChunks.join(''), 'Partial stream chunk ');
    assert.equal(
      geminiCalledAfterChunk,
      false,
      'Must NEVER call Gemini fallback after partial stream chunks were already emitted'
    );

    // Client external abort must NOT mark Groq 1 exhausted
    resetGroqRotationState();
    keyBehavior.key1 = 'ok';
    const extAbort = new AbortController();
    extAbort.abort(new Error('User cancelled request'));
    await assert.rejects(() =>
      runMasterAiGeneration({
        userPrompt: 'Cancelled request',
        skipCache: true,
        externalSignal: extAbort.signal,
        geminiFallback: async () => 'unexpected',
      })
    );
    const diagAfterAbort = getGroqServiceDiagnostics();
    assert.equal(
      diagAfterAbort.keyStates.key1.exhausted,
      false,
      'Client-initiated abort must never poison Groq 1 health state'
    );

    console.log(
      'Test 7 [AI Rotation Sequence (Groq 1->2->3->Gemini 3.1 Flash-Lite), Recovery & Anti-Duplication]: PASS'
    );
  } finally {
    Date.now = origNow;
    globalThis.fetch = originalFetch;
    resetGroqRotationState();
    clearGenerationCache();
    if (origEnvKeys.k1 === undefined) delete process.env.GROQ_API_KEY_1;
    else process.env.GROQ_API_KEY_1 = origEnvKeys.k1;
    if (origEnvKeys.k2 === undefined) delete process.env.GROQ_API_KEY_2;
    else process.env.GROQ_API_KEY_2 = origEnvKeys.k2;
    if (origEnvKeys.k3 === undefined) delete process.env.GROQ_API_KEY_3;
    else process.env.GROQ_API_KEY_3 = origEnvKeys.k3;
    if (origEnvKeys.gem === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origEnvKeys.gem;
  }

  // 8. End-to-End Automatic Background Rotation Across Live Brainstine HTTP Features
  {
    const savedEnv = {
      k1: process.env.GROQ_API_KEY_1,
      k2: process.env.GROQ_API_KEY_2,
      k3: process.env.GROQ_API_KEY_3,
      gem: process.env.GEMINI_API_KEY,
    };
    const origDateNow = Date.now;
    let simTimeOffsetMs = 0;

    process.env.GROQ_API_KEY_1 = 'gsk_test_e2e_key_1_abcdef12345';
    process.env.GROQ_API_KEY_2 = 'gsk_test_e2e_key_2_abcdef12345';
    process.env.GROQ_API_KEY_3 = 'gsk_test_e2e_key_3_abcdef12345';
    process.env.GEMINI_API_KEY = 'AIzaSyTestMockGeminiE2EKey_12345';
    resetGroqRotationState();
    clearGenerationCache();

    type E2EBehavior = 'ok' | 'rate_limit_body_6s' | 'malformed_json' | 'rate_limit_header_5s';
    const e2eBehavior: Record<'key1' | 'key2' | 'key3', E2EBehavior> = {
      key1: 'ok',
      key2: 'ok',
      key3: 'ok',
    };
    const e2eCallLog: string[] = [];

    Date.now = () => origDateNow() + simTimeOffsetMs;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('api.groq.com/openai/v1/chat/completions')) {
        const headers = new Headers(init?.headers);
        const auth = headers.get('authorization') || '';
        const whichKey: 'key1' | 'key2' | 'key3' = auth.includes('key_1')
          ? 'key1'
          : auth.includes('key_2')
            ? 'key2'
            : 'key3';
        e2eCallLog.push(whichKey);

        const bodyStr = typeof init?.body === 'string' ? init.body : '';
        const parsedBody = bodyStr ? JSON.parse(bodyStr) : {};
        const sysText = String(parsedBody?.messages?.[0]?.content || '');
        const userText = String(parsedBody?.messages?.[1]?.content || '');
        const isStream = Boolean(parsedBody?.stream);
        const behavior = e2eBehavior[whichKey];

        if (behavior === 'rate_limit_body_6s') {
          return new Response(
            JSON.stringify({
              error: {
                message: 'Rate limit reached for tokens per minute. Please try again in 6s.',
                code: 'rate_limit_exceeded',
              },
            }),
            { status: 429, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (behavior === 'rate_limit_header_5s') {
          return new Response(JSON.stringify({ error: { message: 'rate_limit_exceeded' } }), {
            status: 429,
            headers: { 'Content-Type': 'application/json', 'retry-after': '5' },
          });
        }

        if (behavior === 'malformed_json') {
          return new Response(
            JSON.stringify({
              choices: [{ message: { content: '{ "brokenJson": [ truncated here without closing' } }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (isStream) {
          const sse =
            `data: {"choices":[{"delta":{"content":"Automatic stream via ${whichKey}."}}]}\n\n` +
            'data: [DONE]\n\n';
          return new Response(sse, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          });
        }

        if (sysText.includes('50% AI Reasoning & Synthesis Layer')) {
          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      enhancedOverview:
                        'Thermodynamics connects internal energy conservation (dU = Q - W) and enthalpy with Carnot entropy bounds.',
                      conceptEnhancements: [],
                      difficultClarifications: [],
                      enhancedTakeaways: ['First Law relates heat, work, and internal energy.'],
                    }),
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (
          userText.toLowerCase().includes('requested batch count') ||
          sysText.toLowerCase().includes('academic assessment')
        ) {
          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      questions: [
                        {
                          question: 'Which quantity measures energy dispersal in isolated thermodynamic systems?',
                          options: ['Entropy', 'Viscosity', 'Refractive index', 'Capacitive reactance'],
                          correctOptionIndex: 0,
                          explanation: 'Entropy tracks disorder and energy dispersal.',
                          topicTag: 'Thermodynamic Entropy',
                          cognitiveBand: 'knowledge',
                          questionCategory: 'definition',
                        },
                        {
                          question: 'What determines the upper efficiency limit of a reversible Carnot heat engine?',
                          options: [
                            'Absolute reservoir temperatures Tc and Th in Kelvin',
                            'Cylinder wall color alone',
                            'Atmospheric barometric humidity',
                            'Piston mass density',
                          ],
                          correctOptionIndex: 0,
                          explanation: 'Carnot efficiency is 1 - Tc/Th.',
                          topicTag: 'Carnot Cycle',
                          cognitiveBand: 'comprehension',
                          questionCategory: 'conceptual',
                        },
                        {
                          question: 'In the First Law dU = Q - W, how does internal energy change if Q > W?',
                          options: [
                            'Internal energy U increases.',
                            'Internal energy drops to zero.',
                            'Kelvin temperature becomes negative.',
                            'Entropy becomes negative.',
                          ],
                          correctOptionIndex: 0,
                          explanation: 'Positive net heat minus work raises internal energy.',
                          topicTag: 'First Law Balance',
                          cognitiveBand: 'application',
                          questionCategory: 'cause_effect',
                        },
                        {
                          question: 'Why do real heat engines always achieve lower efficiency than an ideal Carnot engine?',
                          options: [
                            'Friction and irreversible thermal losses dissipate usable work.',
                            'Real engines violate energy conservation.',
                            'Ideal Carnot engines operate below absolute zero.',
                            'Enthalpy vanishes in real gases.',
                          ],
                          correctOptionIndex: 0,
                          explanation: 'Irreversibilities generate extra entropy.',
                          topicTag: 'Real Engines',
                          cognitiveBand: 'analysis',
                          questionCategory: 'analytical',
                        },
                      ],
                    }),
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    suggestedTitle: 'Thermodynamics Overview',
                    subjectArea: 'Physics',
                    reply: `Chat reply automatically served by ${whichKey}.`,
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('generativelanguage.googleapis.com')) {
        e2eCallLog.push('gemini-3.1-flash-lite');
        if (url.includes('streamGenerateContent')) {
          const ssePayload =
            `data: ${JSON.stringify({
              candidates: [
                {
                  content: {
                    role: 'model',
                    parts: [{ text: 'Tutor lesson automatically streamed via Gemini 3.1 Flash-Lite.' }],
                  },
                  finishReason: 'STOP',
                },
              ],
            })}\n\n`;
          return new Response(ssePayload, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          });
        }

        const gemQuizJson = JSON.stringify({
          questions: [
            {
              question: 'Which biological organelle generates most cellular ATP through oxidative phosphorylation?',
              options: ['Mitochondrion', 'Golgi apparatus', 'Lysosome', 'Centriole'],
              correctOptionIndex: 0,
              explanation: 'Mitochondria synthesize ATP via the electron transport chain.',
              topicTag: 'Bioenergetics',
              cognitiveBand: 'knowledge',
              questionCategory: 'definition',
            },
            {
              question: 'Where does glycolysis take place inside eukaryotic cells?',
              options: ['Cytosol', 'Mitochondrial matrix', 'Nucleolus', 'Thylakoid lumen'],
              correctOptionIndex: 0,
              explanation: 'Glycolysis converts glucose to pyruvate in the cytosol.',
              topicTag: 'Glycolysis',
              cognitiveBand: 'knowledge',
              questionCategory: 'conceptual',
            },
            {
              question: 'What serves as the terminal electron acceptor in aerobic cellular respiration?',
              options: ['Molecular oxygen (O2)', 'Pyruvate kinase', 'Nitrogen gas (N2)', 'Carbon monoxide'],
              correctOptionIndex: 0,
              explanation: 'Oxygen accepts electrons to form water at Complex IV.',
              topicTag: 'Electron Transport',
              cognitiveBand: 'comprehension',
              questionCategory: 'process',
            },
            {
              question: 'Why does fermentation regenerate NAD+ when oxygen is scarce?',
              options: [
                'To allow glycolysis to continue producing ATP anaerobically',
                'To halt substrate-level phosphorylation permanently',
                'To convert mitochondria into chloroplasts',
                'To double oxygen diffusion rate',
              ],
              correctOptionIndex: 0,
              explanation: 'Glycolysis requires oxidized NAD+ to keep running.',
              topicTag: 'Anaerobic Metabolism',
              cognitiveBand: 'analysis',
              questionCategory: 'cause_effect',
            },
            {
              question: 'How many net ATP molecules are generated per glucose molecule during glycolysis?',
              options: ['2 ATP', '36 ATP', '12 ATP', '18 ATP'],
              correctOptionIndex: 0,
              explanation: 'Glycolysis consumes 2 ATP and produces 4 ATP for a net yield of 2 ATP.',
              topicTag: 'Glycolysis Yield',
              cognitiveBand: 'knowledge',
              questionCategory: 'definition',
            },
          ],
        });

        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: { role: 'model', parts: [{ text: gemQuizJson }] },
                finishReason: 'STOP',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return originalFetch(input, init);
    }) as typeof fetch;

    const e2eServer = await startTestServer();
    try {
      // 8a: Summarizer automatic failover: Groq 1 (429 error body) -> Groq 2 (malformed JSON) -> Groq 3 (success)
      e2eBehavior.key1 = 'rate_limit_body_6s';
      e2eBehavior.key2 = 'malformed_json';
      e2eBehavior.key3 = 'ok';
      e2eCallLog.length = 0;

      const sumRes = await originalFetch(`${e2eServer.baseUrl}/api/summaries/extractive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extractedText: sampleDoc,
          title: 'Thermodynamics Notes',
          summaryLevel: 'detailed',
        }),
      });
      assert.equal(sumRes.status, 200, 'Summarizer must succeed transparently across Groq 1->2->3');
      const sumJson = (await sumRes.json()) as StructuredSummary;
      assert.equal(sumJson.generationMode, 'ai');
      assert.equal(sumJson.hybridArchitecture?.provider, 'groq-key3');
      assert.deepEqual(e2eCallLog, ['key1', 'key2', 'key3']);

      // 8b: Single-flight pending request preservation during Groq 1 -> Groq 2 failover (no duplicates!)
      resetGroqRotationState();
      clearGenerationCache();
      e2eBehavior.key1 = 'rate_limit_header_5s';
      e2eBehavior.key2 = 'ok';
      e2eBehavior.key3 = 'ok';
      e2eCallLog.length = 0;

      const [pendingA, pendingB] = await Promise.all([
        runMasterAiGeneration({
          systemInstruction: 'Return JSON.',
          userPrompt: 'Concurrent failover deduplication check',
          jsonMode: false,
          geminiFallback: async () => 'unexpected',
        }),
        runMasterAiGeneration({
          systemInstruction: 'Return JSON.',
          userPrompt: 'Concurrent failover deduplication check',
          jsonMode: false,
          geminiFallback: async () => 'unexpected',
        }),
      ]);
      assert.equal(pendingA.provider, 'groq-key2');
      assert.equal(pendingB.provider, 'groq-key2');
      assert.equal(pendingA.text, pendingB.text);
      assert.deepEqual(
        e2eCallLog,
        ['key1', 'key2'],
        'Concurrent identical requests must share a single failover path with zero duplicate upstream generations'
      );

      // 8c: All 3 Groq unavailable -> Automatic Gemini 3.1 Flash-Lite across Quiz Maker + AI Tutor SSE Stream
      resetGroqRotationState();
      clearGenerationCache();
      e2eBehavior.key1 = 'rate_limit_header_5s';
      e2eBehavior.key2 = 'rate_limit_header_5s';
      e2eBehavior.key3 = 'rate_limit_header_5s';
      e2eCallLog.length = 0;

      const gemQuizRes = await originalFetch(`${e2eServer.baseUrl}/api/quizzes/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceMode: 'topic',
          sourceText: '',
          topicTitle: 'Cellular Respiration',
          format: 'objective',
          difficulty: 'intermediate',
          questionCount: 5,
          assessmentMode: 'practice',
          useLibraryContext: false,
        }),
      });
      assert.equal(gemQuizRes.status, 200);
      const gemQuizPayload = (await gemQuizRes.json()) as GeneratedQuizPayload;
      assert.equal(gemQuizPayload.hybridArchitecture?.provider, 'gemini-3.1-flash-lite');
      assert.ok(gemQuizPayload.questions.length >= 4);
      assert.deepEqual(e2eCallLog, ['key1', 'key2', 'key3', 'gemini-3.1-flash-lite']);

      e2eCallLog.length = 0;
      const tutorSseRes = await originalFetch(`${e2eServer.baseUrl}/api/ai/tutor/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Teach me glycolysis step by step.',
          quickAction: 'Start guided lesson',
          currentStep: 1,
          tutorMode: 'standard',
          userId: 'hybrid-tester',
        }),
      });
      assert.equal(tutorSseRes.status, 200);
      const tutorSseBody = await tutorSseRes.text();
      assert.ok(tutorSseBody.includes('event: chunk'), 'Tutor stream must deliver Gemini chunks when Groq exhausted');
      assert.ok(tutorSseBody.includes('event: done'), 'Tutor stream must complete cleanly with done event');
      assert.ok(tutorSseBody.includes('Gemini 3.1 Flash-Lite'));
      assert.deepEqual(e2eCallLog, ['gemini-3.1-flash-lite']);

      // 8d: Cooldown expires while key1 is STILL throttled -> seamlessly moves to key2 without losing request, then key1 recovers -> automatically restored
      simTimeOffsetMs += 6_000;
      e2eBehavior.key1 = 'rate_limit_header_5s';
      e2eBehavior.key2 = 'ok';
      e2eBehavior.key3 = 'ok';
      e2eCallLog.length = 0;
      clearGenerationCache();

      const chatFailthroughRes = await originalFetch(`${e2eServer.baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Define enthalpy in thermodynamics.',
          userId: 'hybrid-tester',
        }),
      });
      assert.equal(chatFailthroughRes.status, 200, 'Request must still succeed if recovered key1 fails again');
      const chatFailthroughData = (await chatFailthroughRes.json()) as { reply: string; provider?: string };
      assert.ok(chatFailthroughData.reply.includes('key2'));
      assert.deepEqual(e2eCallLog, ['key1', 'key2']);

      // Now key1 recovers cleanly after cooldown -> next request automatically restores Groq 1
      simTimeOffsetMs += 6_000;
      e2eBehavior.key1 = 'ok';
      e2eCallLog.length = 0;
      clearGenerationCache();

      const chatRestoredRes = await originalFetch(`${e2eServer.baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Explain enthalpy at constant pressure.',
          userId: 'hybrid-tester',
        }),
      });
      assert.equal(chatRestoredRes.status, 200);
      const chatRestoredData = (await chatRestoredRes.json()) as { reply: string };
      assert.ok(chatRestoredData.reply.includes('key1'));
      assert.deepEqual(e2eCallLog, ['key1']);

      console.log(
        'Test 8 [E2E Zero-Intervention Auto-Rotation Across Summarizer, Quiz, Tutor SSE, Chat & Recovery]: PASS'
      );
    } finally {
      await e2eServer.close();
      Date.now = origDateNow;
      globalThis.fetch = originalFetch;
      resetGroqRotationState();
      clearGenerationCache();
      if (savedEnv.k1 === undefined) delete process.env.GROQ_API_KEY_1;
      else process.env.GROQ_API_KEY_1 = savedEnv.k1;
      if (savedEnv.k2 === undefined) delete process.env.GROQ_API_KEY_2;
      else process.env.GROQ_API_KEY_2 = savedEnv.k2;
      if (savedEnv.k3 === undefined) delete process.env.GROQ_API_KEY_3;
      else process.env.GROQ_API_KEY_3 = savedEnv.k3;
      if (savedEnv.gem === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = savedEnv.gem;
    }
  }

  // 9. Internal Reasoning Suppression & Clean Conversational Stream Output
  {
    const stripped = stripInternalReasoning(
      '<think>internal step 1\nstep 2</think>\n\n**Anatomy** is the scientific study of organism structure.<thought>hidden</thought>'
    );
    assert.equal(stripped, '**Anatomy** is the scientific study of organism structure.');

    const unclosedStripped = stripInternalReasoning(
      'Final answer only.\n<think>trailing hidden draft never closed'
    );
    assert.equal(unclosedStripped, 'Final answer only.');

    const streamFilter = createStreamingReasoningFilter();
    const incomingChunks = ['<thi', 'nk>secret plan ', 'step 1</thi', 'nk>\n\n**Anatomy** ', 'studies body structure.'];
    const filteredOut = incomingChunks.map((c) => streamFilter.push(c)).join('') + streamFilter.flush();
    assert.equal(filteredOut, '**Anatomy** studies body structure.');
    assert.ok(!filteredOut.includes('secret plan') && !filteredOut.includes('<think'));

    const validatedReply = validateHybridConversationalReply({
      reply: '<think>reasoning trace</think>**Anatomy** is the branch of biology.\n[[CHAT_META:{"suggestedTitle":"Anatomy Overview"}]]',
      knowledgeSource: 'general_knowledge',
      availablePages: [],
    });
    assert.equal(validatedReply, '**Anatomy** is the branch of biology.');

    // End-to-end SSE verification: Groq emitting <think>...</think> must produce zero leaked reasoning in SSE events
    const origFetch9 = globalThis.fetch;
    const savedK1 = process.env.GROQ_API_KEY_1;
    process.env.GROQ_API_KEY_1 = 'gsk_test_reasoning_key1_12345';
    resetGroqRotationState();
    clearGenerationCache();

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('api.groq.com/openai/v1/chat/completions')) {
        const parsed = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
        assert.equal(parsed.reasoning_effort, 'low');
        assert.equal(parsed.reasoning_format, 'hidden');
        const sse =
          'data: {"choices":[{"delta":{"content":"<thi"}}]}\n\n' +
          'data: {"choices":[{"delta":{"content":"nk>Let me think privately</think>\\n\\n**Anatomy** is the study of structure."}}]}\n\n' +
          'data: [DONE]\n\n';
        return new Response(sse, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }
      return origFetch9(input, init);
    }) as typeof fetch;

    const cleanServer = await startTestServer();
    try {
      const sseRes = await origFetch9(`${cleanServer.baseUrl}/api/ai/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'What is Anatomy?',
          needsTitle: false,
        }),
      });
      assert.equal(sseRes.status, 200);
      const sseText = await sseRes.text();
      assert.ok(!sseText.includes('<think') && !sseText.includes('Let me think privately'));
      assert.ok(sseText.includes('**Anatomy** is the study of structure.'));
      console.log('Test 9 [Internal Reasoning Suppression & Clean SSE Response Filtering]: PASS');
    } finally {
      await cleanServer.close();
      globalThis.fetch = origFetch9;
      resetGroqRotationState();
      clearGenerationCache();
      if (savedK1 === undefined) delete process.env.GROQ_API_KEY_1;
      else process.env.GROQ_API_KEY_1 = savedK1;
    }
  }

  // 10. Source Isolation (Topic Quiz, General vs Document Chat/Tutor), Repeat Quiz Variation, & Summary Synthesis + PDF
  {
    const origFetch10 = globalThis.fetch;
    const savedK10 = process.env.GROQ_API_KEY_1;
    process.env.GROQ_API_KEY_1 = 'gsk_test_isolation_key1_12345';
    resetGroqRotationState();
    clearGenerationCache();

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('api.groq.com/openai/v1/chat/completions')) {
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
        const sysText = String(body?.messages?.[0]?.content || '');
        if (sysText.includes('50% AI Reasoning & Synthesis Layer')) {
          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      enhancedOverview:
                        'Thermodynamics unites internal energy conservation and entropy laws governing reversible and real heat engines.',
                      conceptEnhancements: [
                        {
                          heading: 'Thermodynamics & First Law',
                          polishedClarification:
                            'Internal energy varies directly with net thermal transfer and mechanical work while enthalpy tracks constant-pressure heat exchange.',
                        },
                      ],
                      difficultClarifications: [],
                      enhancedTakeaways: ['Energy conservation constrains every physical process.'],
                    }),
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    reply: 'General academic explanation completed accurately.',
                    suggestedTitle: 'General Concept',
                    subjectArea: 'Chemistry',
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return origFetch10(input, init);
    }) as typeof fetch;

    const isoServer = await startTestServer();
    try {
      // 10a: Topic quiz "Atoms" with stale Kekule benzene text must remain 100% isolated from stale sourceText
      delete process.env.GROQ_API_KEY_1;
      const topicIsolationRes = await origFetch10(`${isoServer.baseUrl}/api/quizzes/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceMode: 'topic',
          topicTitle: 'Atoms',
          sourceText:
            'Kekule structure of benzene uses alternating single and double carbon bonds in a conjugated aromatic ring.',
          materialId: 'stale-organic-pdf',
          useLibraryContext: false,
          questionCount: 5,
          difficulty: 'intermediate',
          assessmentMode: 'practice',
        }),
      });
      assert.equal(topicIsolationRes.status, 200);
      const topicIsoPayload = (await topicIsolationRes.json()) as GeneratedQuizPayload;
      assert.equal(topicIsoPayload.hybridArchitecture?.groundingMode, 'topic');
      assert.ok(
        topicIsoPayload.questions.every(
          (q) => !q.question.toLowerCase().includes('kekule') && !q.question.toLowerCase().includes('benzene')
        ),
        'Topic quiz must NEVER leak stale sourceText from previously viewed PDFs'
      );

      // 10b: General Chat & Attached-Doc Chat strict boundary over HTTP
      process.env.GROQ_API_KEY_1 = 'gsk_test_isolation_key1_12345';
      const generalChatRes = await origFetch10(`${isoServer.baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'How do Kekule resonance rings behave?',
          studyMaterials: [
            {
              id: 'hidden-kekule',
              userId: 'user-iso',
              title: 'Organic Benzene.pdf',
              extractedText: 'Kekule aromatic ring resonance stabilization energy in benzene.',
            },
          ],
          userId: 'user-iso',
        }),
      });
      assert.equal(generalChatRes.status, 200);
      const generalChatData = (await generalChatRes.json()) as {
        ragMeta?: { searchedDocumentsCount: number; knowledgeSource: string };
      };
      assert.equal(
        generalChatData.ragMeta?.searchedDocumentsCount,
        0,
        'General Chat without attached document must NOT search unattached library materials'
      );
      assert.equal(generalChatData.ragMeta?.knowledgeSource, 'general_knowledge');

      const attachedChatRes = await origFetch10(`${isoServer.baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Explain Kekule benzene resonance rings',
          attachedDocumentId: 'doc-thermo',
          studyMaterials: [
            {
              id: 'doc-thermo',
              userId: 'user-iso',
              title: 'Thermo.pdf',
              extractedText: sampleDoc,
            },
            {
              id: 'doc-organic',
              userId: 'user-iso',
              title: 'Organic.pdf',
              extractedText: 'Kekule structure of benzene with six carbons and conjugated pi electrons.',
            },
          ],
          userId: 'user-iso',
        }),
      });
      assert.equal(attachedChatRes.status, 200);
      const attachedChatData = (await attachedChatRes.json()) as {
        sources: Array<{ documentId: string }>;
        ragMeta?: { searchedDocumentsCount: number };
      };
      assert.equal(attachedChatData.ragMeta?.searchedDocumentsCount, 1, 'Attached mode must restrict search strictly to attached document');
      assert.equal(attachedChatData.sources.length, 0, 'Must never cross-mix Organic.pdf when Thermo.pdf is attached');

      // 10c: Repeat quiz attempt per-user stem variation + user isolation
      delete process.env.GROQ_API_KEY_1;
      const multiSectionNotes = Array.from({ length: 12 }, (_, idx) => {
        const topics = [
          'Atomic Structure: Protons carry a positive charge inside the dense atomic nucleus while electrons occupy quantized orbitals.',
          'Isotopes: Isotopes are atoms of the same element sharing equal proton counts but differing in neutron number.',
          'Covalent Bonding: Covalent bonding forms when nonmetal atoms share valence electron pairs to stabilize outer shells.',
          'Ionic Lattice: Ionic compounds form electrostatic crystal lattices through complete electron transfer between metals and nonmetals.',
          'Stoichiometry: Stoichiometry calculates molar ratios connecting balanced reactant mass to product yield.',
          'Chemical Equilibrium: Dynamic equilibrium occurs when forward reaction rate equals reverse reaction rate in closed vessels.',
          'Acids and Bases: Bronsted-Lowry acids donate protons while bases accept protons during conjugate pair transfer.',
          'Thermochemistry: Exothermic reactions release net enthalpy to the surroundings whereas endothermic reactions absorb heat.',
          'Electrochemistry: Galvanic cells convert spontaneous redox free energy into electrical potential across anode and cathode.',
          'Reaction Kinetics: Catalysts lower activation energy barriers without altering overall thermodynamic equilibrium constants.',
          'Ideal Gas Law: Gas pressure scales proportionally with Kelvin temperature and molar density at fixed volume.',
          'Periodic Trends: Ionization energy increases across periods as effective nuclear charge strengthens valence attraction.',
        ];
        return `[Page ${idx + 1}]\n## Section ${idx + 1}\n${topics[idx]}`;
      }).join('\n\n');

      const attempt1UserA = await generateHybridAssessmentQuestions({
        sourceMode: 'material',
        sourceText: multiSectionNotes,
        topicTitle: 'General Chemistry Mastery',
        questionCount: 5,
        difficulty: 'mixed',
        assessmentMode: 'practice',
        userId: 'student-repeat-a',
      });
      const attempt2UserA = await generateHybridAssessmentQuestions({
        sourceMode: 'material',
        sourceText: multiSectionNotes,
        topicTitle: 'General Chemistry Mastery',
        questionCount: 5,
        difficulty: 'mixed',
        assessmentMode: 'practice',
        userId: 'student-repeat-a',
      });
      const stems1A = attempt1UserA.questions.map((q) => q.question);
      const stems2A = attempt2UserA.questions.map((q) => q.question);
      const identicalPosCount = stems1A.filter((s, idx) => stems2A[idx] === s).length;
      assert.ok(
        identicalPosCount < stems1A.length,
        'Repeat quiz attempt for same user must vary question set/order instead of repeating identically'
      );

      // 10d: Summary conceptual synthesis rendering + valid PDF export
      process.env.GROQ_API_KEY_1 = 'gsk_test_isolation_key1_12345';
      const richSummary = await generateHybridSummary('Thermodynamics Notes', 'Physics', sampleDoc, 'detailed');
      assert.ok(
        richSummary.markdown.includes('Internal energy varies directly with net thermal transfer'),
        'Synthesized clarification prose must render inside summary markdown'
      );
      assert.ok(!/AI Clarification/i.test(richSummary.markdown), 'Markdown must never expose internal AI Clarification label');
      const pdfBytes = buildSummaryPdfBytes(richSummary);
      const pdfHeader = new TextDecoder().decode(pdfBytes.slice(0, 8));
      assert.ok(pdfHeader.startsWith('%PDF-1.'), `Exported summary PDF must have valid PDF header (got ${pdfHeader})`);
      assert.ok(pdfBytes.byteLength > 800, 'Exported summary PDF must contain complete document stream');

      console.log('Test 10 [Source Isolation, Repeat Quiz Variation, Summary Synthesis & PDF Export]: PASS');
    } finally {
      await isoServer.close();
      globalThis.fetch = origFetch10;
      resetGroqRotationState();
      clearGenerationCache();
      if (savedK10 === undefined) delete process.env.GROQ_API_KEY_1;
      else process.env.GROQ_API_KEY_1 = savedK10;
    }
  }

  // 11. COS 102 Hybrid Multi-Batch Summary Guard, Incomplete-Output Rejection & Adversarial Quiz Validation
  {
    const cosLower = COS_102_PROBLEM_SOLVING_DOC.toLowerCase();
    assert.equal(
      validateSummaryEnhancementText(
        'Problem solving divides complex tasks into manageable subproblems such as',
        ['Problem solving divides complex tasks into manageable subproblems.'],
        cosLower
      ),
      '',
      'validateSummaryEnhancementText must reject incomplete prose ending in dangling "such as"'
    );
    assert.equal(
      validateSummaryEnhancementText(
        'Heuristics prioritize speed (without mathematical optimality',
        ['A heuristic trades guaranteed exactness for speed.'],
        cosLower
      ),
      '',
      'validateSummaryEnhancementText must reject unbalanced parentheses'
    );

    const cosValidAiBatch = JSON.stringify({
      questions: [
        {
          // Should BE REJECTED: dangling option fragment
          question: 'What is the purpose of pseudocode during algorithm design?',
          options: [
            'Human-readable English-like control notation independent of strict compiler syntax',
            'Refers to an intermediate syntax tree that',
            'Hardware instruction decoder buffer for assembly',
            'Graphical flowchart oval terminal marker',
          ],
          correctOptionIndex: 0,
          explanation: 'Pseudocode expresses algorithmic control structures independently of compiler syntax.',
        },
        {
          // Should BE REJECTED: mixing symbolic operator token with full English prose sentence
          question: 'Which Python operator computes floor division toward negative infinity?',
          options: [
            '//',
            'Raises the left operand to the power of the right operand in expressions',
            'Tests equality between two distinct operands in conditional checks',
            'Stores overlapping subproblem results inside dynamic memory tables',
          ],
          correctOptionIndex: 0,
          explanation: 'In Python, // computes floor division returning an integer quotient.',
        },
        {
          // Should BE REJECTED: verb action clause mixed with short bare noun labels
          question: 'Which property characterizes a heuristic search strategy?',
          options: [
            'Trades guaranteed global mathematical optimality for rapid approximate solutions',
            'Flowchart',
            'Pseudocode',
            'Compiler',
          ],
          correctOptionIndex: 0,
          explanation: 'A heuristic trades guaranteed exactness for rapid approximate solutions.',
        },
        {
          // Should BE REJECTED: explanation explicitly contradicts correctOptionIndex
          question: 'Which problem-solving strategy breaks a task into independent recursive subproblems?',
          options: [
            'Divide and conquer',
            'Greedy selection',
            'Dynamic programming',
            'Trial and error',
          ],
          correctOptionIndex: 0,
          explanation: 'The correct answer is Greedy selection because it splits subproblems recursively.',
        },
        {
          // Should BE ACCEPTED: clean, balanced 4 options, grounded COS 102 Python operator MCQ
          question: 'What numeric output does evaluating the Python floor division expression 10 // 3 produce?',
          options: ['3', '1', '16', '30'],
          correctOptionIndex: 0,
          explanation: 'Evaluating 10 // 3 returns the integer quotient 3 by truncating any fractional remainder.',
          supportingEvidence: 'In Python arithmetic, the floor division operator // divides two operands and for example 10 // 3 evaluates to 3.',
          topicTag: 'Python Operators',
          cognitiveBand: 'application',
          questionCategory: 'application',
        },
      ],
    });

    const parsedAdv = validateAndFinalizeQuizQuestions({
      questions: (await import('./hybridIntelligenceEngine.ts')).parseAiQuizBatch(
        cosValidAiBatch,
        'COS 102',
        'application'
      ),
      targetCount: 5,
      difficulty: 'mixed',
      groundingMode: 'document',
      sourceCorpusTokens: new Set(
        COS_102_PROBLEM_SOLVING_DOC.toLowerCase().match(/[a-z0-9]{2,}/g) || []
      ),
      defaultTopicTag: 'COS 102',
      shuffle: false,
    });
    assert.equal(parsedAdv.length, 1, `Expected only the 1 valid AI question to survive adversarial filters, got ${parsedAdv.length}`);
    assert.equal(parsedAdv[0]?.expectedAnswer, '3');

    // Mock hybrid summary pass on COS 102: contradictory AI overview must revert cleanly & late Python section must remain intact
    const origFetch11 = globalThis.fetch;
    const savedK11 = process.env.GROQ_API_KEY_1;
    process.env.GROQ_API_KEY_1 = 'gsk_test_cos102_key1_12345';
    resetGroqRotationState();
    clearGenerationCache();

    globalThis.fetch = (async () => {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  enhancedOverview:
                    'Unlike an algorithm, an unsolvable problem is defined as a finite procedure that guarantees exact solutions for every input.',
                  conceptEnhancements: [],
                  difficultClarifications: [],
                  enhancedTakeaways: [],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const hybridCosSummary = await generateHybridSummary(
        'COS 102 Problem Solving',
        'General Studies',
        COS_102_PROBLEM_SOLVING_DOC,
        'detailed'
      );
      assert.equal(hybridCosSummary.subjectArea, 'Computer Science');
      assert.ok(
        hybridCosSummary.mainConcepts.some((c) => /Python/i.test(c.heading)) ||
          hybridCosSummary.markdown.includes('//'),
        'Hybrid COS 102 summary must preserve late Python section'
      );
      assert.ok(
        !hybridCosSummary.topicOverview.includes('unsolvable problem is defined as a finite procedure that guarantees exact'),
        'Contradictory AI overview override must be rejected or reverted by completeness verification'
      );
    } finally {
      globalThis.fetch = origFetch11;
      resetGroqRotationState();
      clearGenerationCache();
      if (savedK11 === undefined) delete process.env.GROQ_API_KEY_1;
      else process.env.GROQ_API_KEY_1 = savedK11;
    }

    console.log('Test 11 [COS 102 Hybrid Guard, Incomplete Prose Rejection & Adversarial Quiz Verification]: PASS');
  }

  // 12. COS 102 Hybrid Modes (Simple / Detailed / Comprehensive) + Multi-Section Batch Retry, Cross-Batch Recovery & Honest Fallback
  {
    const origFetch12 = globalThis.fetch;
    const savedK12 = process.env.GROQ_API_KEY_1;
    process.env.GROQ_API_KEY_1 = 'gsk_test_batch_recovery_key1_12345';

    // Build an 8-section document exceeding 14,000 serialized chars to force multi-section Stage A batching
    const longMultiChapterDoc = [
      COS_102_PROBLEM_SOLVING_DOC,
      `[Page 7]\n## Structured Testing and Debugging Methods\nSoftware engineers conduct unit testing, integration testing, and boundary-value analysis to isolate defects systematically. Advantages of unit testing include rapid localization of regressions during continuous refactoring. Disadvantages of unit testing include extra test harness maintenance overhead when interfaces evolve rapidly.\n`.repeat(3),
      `[Page 8]\n## Complexity Asymptotics and Memory Management\nBig-O notation characterizes asymptotic upper bounds on algorithmic time and auxiliary space growth as input size N scales cleanly toward infinity. Advantages of hash indexing include expected constant-time lookup across large associative dictionaries. Disadvantages of hash indexing include potential worst-case bucket collisions and lack of sorted traversal order.\n`.repeat(3),
      `[Page 9]\n## Modular Decomposition and Recursion Design\nRecursive problem decomposition reduces complex hierarchical structures into explicit base cases paired with self-similar inductive steps cleanly.\nWell-defined module interfaces minimize tight coupling across software subsystems while supporting independent unit verification.\nTail-call optimization and explicit memoization prevent redundant stack growth when evaluating overlapping recursive subproblems.\n`,
    ].join('\n\n');

    try {
      // 12a. COS 102 Offline Hybrid simple / detailed / comprehensive comparison (no API key active)
      delete process.env.GROQ_API_KEY_1;
      clearGenerationCache();
      const hySimple = await generateHybridSummary('COS 102', 'Computer Science', COS_102_PROBLEM_SOLVING_DOC, 'simple');
      const hyDetailed = await generateHybridSummary('COS 102', 'Computer Science', COS_102_PROBLEM_SOLVING_DOC, 'detailed');
      const hyComp = await generateHybridSummary('COS 102', 'Computer Science', COS_102_PROBLEM_SOLVING_DOC, 'comprehensive');
      assert.ok(hySimple.wordCount < hyDetailed.wordCount && hyDetailed.wordCount <= hyComp.wordCount);
      assert.equal(hyDetailed.validationReport?.missingTopics.length ?? 0, 0);
      assert.equal(hyComp.validationReport?.missingTopics.length ?? 0, 0);
      assert.ok((hyComp.processesAndMechanisms || []).some((p) => p.steps.length === 7));

      // 12b. Multi-section batch test: Batch 2 returns partial section coverage on first try and recovers missing headings on retry
      process.env.GROQ_API_KEY_1 = 'gsk_test_batch_recovery_key1_12345';
      resetGroqRotationState();
      clearGenerationCache();
      let batchCallCount = 0;
      let sawRetryMissing = false;

      globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
        const bodyStr = typeof init?.body === 'string' ? init.body : '';
        const parsedBody = bodyStr ? JSON.parse(bodyStr) : {};
        const sysText = String(parsedBody?.messages?.[0]?.content || '');
        const userText = String(parsedBody?.messages?.[1]?.content || '');

        if (sysText.includes('section-level academic understanding')) {
          batchCallCount++;
          if (sysText.includes('(retry-missing)')) sawRetryMissing = true;
          const jsonPart = userText.split(':\n').slice(1).join(':\n');
          const reqPayload = JSON.parse(jsonPart) as {
            batch?: string;
            sections: Array<{ heading: string; text?: string }>;
          };
          // Return only the first section on Batch 2's initial attempt to force missing-section retry
          const sectionsToReturn =
            sysText.includes('(initial)') && String(reqPayload.batch || '').startsWith('2/') && reqPayload.sections.length > 1
              ? reqPayload.sections.slice(0, 1)
              : reqPayload.sections;

          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      sectionSyntheses: sectionsToReturn.map((s) => {
                        const sentences = String(s.text || '')
                          .replace(/\s+/g, ' ')
                          .trim()
                          .split(/(?<=[.!?])\s+/)
                          .filter((seg) => seg.trim().length >= 20 && !/[.:;,-]\s*$/.test(seg.trim().slice(0, -1)));
                        const grounded = sentences.slice(0, 2).join(' ').trim();
                        return {
                          heading: s.heading,
                          keySynthesis:
                            grounded.length >= 24
                              ? grounded
                              : `${s.heading} explains core definitions, systematic steps, examples, and practical considerations.`,
                        };
                      }),
                    }),
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    enhancedOverview:
                      'COS 102 integrates systematic seven-step problem solving, algorithms versus heuristics, flowchart and pseudocode design, binary logic, Python operators, and software testing.',
                    conceptEnhancements: [],
                    difficultClarifications: [],
                    enhancedTakeaways: [
                      'Algorithms guarantee exact optimal results while heuristics trade exactness for speed.',
                      'Flowcharts and pseudocode exhibit complementary advantages and disadvantages before Python implementation.',
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const batchedRecovered = await generateHybridSummary(
        'COS 102 Extended Study Guide',
        'Computer Science',
        longMultiChapterDoc,
        'comprehensive'
      );
      assert.ok(batchCallCount >= 3, `Expected multi-section batching + retry (>= 3 batch calls), ran ${batchCallCount}`);
      assert.ok(sawRetryMissing, 'Expected incomplete Batch 2 to trigger targeted retry-missing attempt');
      assert.equal(batchedRecovered.generationMode, 'ai');
      assert.ok(
        batchedRecovered.mainConcepts.some((c) => /Modular Decomposition/i.test(c.heading)),
        'Final chapter must survive multi-section batched hybrid synthesis'
      );
      assert.ok(
        (batchedRecovered.processesAndMechanisms || []).some((p) => p.steps.length === 7),
        'All 7 ordered problem-solving steps must remain intact after hybrid synthesis & repair'
      );

      // 12c. All batches failing must abort AI batch mode cleanly & fall back honestly to extractive
      resetGroqRotationState();
      clearGenerationCache();
      globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
        const bodyStr = typeof init?.body === 'string' ? init.body : '';
        const parsedBody = bodyStr ? JSON.parse(bodyStr) : {};
        const sysText = String(parsedBody?.messages?.[0]?.content || '');
        if (sysText.includes('section-level academic understanding')) {
          return new Response(JSON.stringify({ error: { message: 'upstream unavailable' } }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ error: { message: 'should not be called' } }), { status: 503 });
      }) as typeof fetch;

      const allBatchFailed = await generateHybridSummary(
        'COS 102 Extended Fallback Test',
        'Computer Science',
        longMultiChapterDoc,
        'detailed'
      );
      assert.equal(
        allBatchFailed.generationMode,
        'extractive',
        'When all section batches fail, hybrid engine must fall back cleanly to verified deterministic mode'
      );
      assert.equal(allBatchFailed.hybridArchitecture?.aiShare, 0);
      assert.ok(
        allBatchFailed.validationReport?.notes.some((n) => /fallback triggered|batches failed/i.test(n)),
        'Must attach explicit failure diagnostic note when all AI batches fail'
      );
    } finally {
      globalThis.fetch = origFetch12;
      resetGroqRotationState();
      clearGenerationCache();
      if (savedK12 === undefined) delete process.env.GROQ_API_KEY_1;
      else process.env.GROQ_API_KEY_1 = savedK12;
    }

    console.log('Test 12 [COS 102 Multi-Mode Hybrid, Section Batch Retry & Honest Failure Fallback]: PASS');
  }

  // 13. Quiz Regeneration Loop (Recovering Rejected Generic/Tautological Batch), Format Adherence (Theory/Mixed) & Honest InsufficientSourceNote
  {
    const origFetch13 = globalThis.fetch;
    const savedK13 = process.env.GROQ_API_KEY_1;
    process.env.GROQ_API_KEY_1 = 'gsk_test_quiz_regen_key1_12345';
    resetGroqRotationState();
    clearGenerationCache();

    let callSeq = 0;
    globalThis.fetch = (async () => {
      callSeq += 1;
      if (callSeq === 1) {
        // Attempt 1 mixes 1 valid question + 2 invalid questions (generic single-word "Available" + empty tautology "Both X and Y rely on Z.")
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    questions: [
                      {
                        type: 'objective',
                        question: 'Which pigment initiates light absorption inside Photosystem II?',
                        options: ['Chlorophyll a', 'Available', 'Multiple', 'Primary'],
                        correctOptionIndex: 0,
                        explanation: 'Both Photosystem II and pigments rely on light.',
                        topicTag: 'Photosynthesis',
                        cognitiveBand: 'knowledge',
                        questionCategory: 'definition',
                      },
                      {
                        type: 'objective',
                        question: 'Why does ATP synthase require a proton gradient across the thylakoid membrane?',
                        options: [
                          'Chemiosmotic proton flow through the turbine drives ADP phosphorylation',
                          'Dark carbon fixation directly breaks apart water molecules in stroma',
                          'Chlorophyll fluorescence converts oxygen gas back into glucose sugar',
                          'Ribulose bisphosphate releases photons during stomatal transpiration',
                        ],
                        correctOptionIndex: 0,
                        explanation:
                          'Protons diffuse down their electrochemical gradient through ATP synthase, because the rotational catalysis couples proton motive force to phosphorylating ADP into ATP rather than light emission.',
                        topicTag: 'Light Reactions',
                        cognitiveBand: 'analysis',
                        questionCategory: 'cause_effect',
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // Attempt 2 supplies clean replacements so targetCount=4 is met without relaxing gates
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  questions: [
                    {
                      type: 'objective',
                      question: 'Where does the Calvin cycle fix atmospheric carbon dioxide inside plant cells?',
                      options: ['Chloroplast stroma', 'Thylakoid lumen', 'Mitochondrial cristae', 'Cytosolic ribosome'],
                      correctOptionIndex: 0,
                      explanation:
                        'Carbon fixation occurs in the chloroplast stroma because soluble enzymes including RuBisCO and NADPH/ATP products accumulate outside the thylakoid membranes.',
                      topicTag: 'Calvin Cycle',
                      cognitiveBand: 'knowledge',
                      questionCategory: 'conceptual',
                    },
                    {
                      type: 'objective',
                      question: 'Which direct electron donor replenishes the oxidized reaction center of Photosystem II?',
                      options: ['Water photolysis', 'NADPH oxidation', 'Pyruvate reduction', 'Ribulose regeneration'],
                      correctOptionIndex: 0,
                      explanation:
                        'Water photolysis splits H2O to replace electrons lost by P680 while releasing oxygen gas, whereas NADPH is formed downstream at Photosystem I.',
                      topicTag: 'Photosystem II',
                      cognitiveBand: 'comprehension',
                      questionCategory: 'process',
                    },
                    {
                      type: 'objective',
                      question: 'Which enzyme catalyzes the initial carboxylation step attaching CO2 to RuBP?',
                      options: ['RuBisCO enzyme', 'ATP synthase', 'Cytochrome b6f', 'PEP carboxykinase'],
                      correctOptionIndex: 0,
                      explanation:
                        'RuBisCO catalyzes carbon fixation onto ribulose bisphosphate to generate two three-carbon phosphoglycerate molecules, whereas cytochrome b6f pumps protons in electron transport.',
                      topicTag: 'Carbon Fixation',
                      cognitiveBand: 'knowledge',
                      questionCategory: 'definition',
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const regenResult = await generateHybridAssessmentQuestions({
        sourceMode: 'topic',
        sourceText: '',
        topicTitle: 'Photosynthesis Bioenergetics',
        questionCount: 4,
        difficulty: 'intermediate',
        format: 'objective',
        assessmentMode: 'practice',
      });
      assert.equal(regenResult.questions.length, 4, 'Regeneration loop must recover exact requested count=4');
      assert.ok(callSeq >= 2, `Expected bounded retry call to AI after validation dropped invalid items, ran ${callSeq}`);
      assert.ok(
        regenResult.questions.every((q) => !(q.options || []).includes('Available')),
        'Rejected generic single-word option item must never appear in final output'
      );

      // Short document requesting 20 mixed questions triggers honest insufficientSourceNote without fabricating
      delete process.env.GROQ_API_KEY_1;
      resetGroqRotationState();
      clearGenerationCache();
      const shortSource =
        'Glycolysis breaks down glucose into pyruvate in the cytoplasm. Mitochondria generate ATP through oxidative phosphorylation across the inner membrane.';
      const shortMixed = await generateHybridAssessmentQuestions({
        sourceMode: 'material',
        sourceText: shortSource,
        topicTitle: 'Cellular Respiration',
        questionCount: 20,
        difficulty: 'mixed',
        format: 'mixed',
        assessmentMode: 'exam',
      });
      assert.ok(shortMixed.questions.length >= 2 && shortMixed.questions.length < 10);
      assert.ok(
        typeof shortMixed.insufficientSourceNote === 'string' &&
          shortMixed.insufficientSourceNote.includes('20'),
        `Expected honest insufficientSourceNote explaining cap vs 20 requested, got ${shortMixed.insufficientSourceNote}`
      );
      assert.ok(shortMixed.questions.some((q) => q.type === 'theory'), 'Mixed format must emit theory question');
      assert.ok(shortMixed.questions.some((q) => q.type === 'objective'), 'Mixed format must emit objective question');
    } finally {
      globalThis.fetch = origFetch13;
      resetGroqRotationState();
      clearGenerationCache();
      if (savedK13 === undefined) delete process.env.GROQ_API_KEY_1;
      else process.env.GROQ_API_KEY_1 = savedK13;
    }
    console.log('Test 13 [Bounded Quiz Regeneration Loop, Anti-Noise Filtering, Mixed Format & InsufficientSourceNote]: PASS');
  }

  console.log('\nALL HYBRID ENGINE TESTS PASSED!');
}

runHybridEngineTests().catch((err) => {
  console.error('HybridEngine Test Suite failed:', err);
  process.exit(1);
});
