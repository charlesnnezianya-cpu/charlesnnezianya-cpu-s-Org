import assert from 'node:assert/strict';
import http from 'node:http';
import { ThinkingLevel } from '@google/genai';
import {
  BRAIN_ENV_CONFIG_SCHEMA,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_FALLBACK_MODEL,
  DEFAULT_GROQ_MODEL,
  DEFAULT_IMAGE_GEN_MODEL,
  getAllTaskConfigurationSummaries,
  getEnvironmentConfigurationStatus,
  getTaskConfigurationSummary,
  resetAiConfigStateForTests,
  resolveGeminiModelSelection,
  resolveGeminiThinkingForModel,
  resolveGroqModelSelection,
  resolveGroqReasoningForModel,
  resolveProviderPrioritySequence,
  sanitizeOptionalSecret,
  validateGeminiModelCandidate,
  validateGroqModelCandidate,
} from './aiModelConfig.ts';
import {
  clearResolvedGeminiModelCache,
  getGeminiFallbackModel,
  getGeminiModel,
  getModelThinkingConfig,
  runWithGeminiModel,
} from './geminiService.ts';
import {
  callGroqChatCompletionSequence,
  getGroqFallbackModel,
  getGroqModel,
  getGroqServiceDiagnostics,
  resetGroqRotationState,
  runMasterAiGeneration,
} from './groqService.ts';
import {
  HuggingFaceOpenWeightProvider,
  OpenWeightHttpImageProvider,
  generateRealisticEducationalVisual,
  getVisualGenerationStatus,
  isHuggingFaceTokenAvailable,
  isLocalImageGenEnabled,
} from './imageGenerationEngine.ts';
import { createApiApp } from './createApiApp.ts';

const ENV_KEYS = [
  'AI_PRIMARY_PROVIDER',
  'GEMINI_MODEL',
  'GEMINI_FALLBACK_MODEL',
  'GEMINI_MODEL_TUTOR',
  'GEMINI_MODEL_EXTRACTION',
  'GEMINI_REASONING_LEVEL',
  'GEMINI_REASONING_CHATBOT',
  'GEMINI_REASONING_TUTOR',
  'GEMINI_REASONING_SUMMARIZATION',
  'GEMINI_REASONING_QUIZ_GENERATION',
  'GROQ_MODEL',
  'GROQ_FALLBACK_MODEL',
  'GROQ_MODEL_SUMMARIZATION',
  'GROQ_REASONING_EFFORT',
  'GROQ_REASONING_CHATBOT',
  'GROQ_REASONING_TUTOR',
  'ALLOW_PAID_GEMINI_MODELS',
  'GROQ_API_KEY',
  'GROQ_API_KEY_1',
  'GROQ_API_KEY_2',
  'GROQ_API_KEY_3',
  'GEMINI_API_KEY',
  'IMAGE_GEN_API_URL',
  'IMAGE_GEN_API_KEY',
  'IMAGE_GEN_MODEL',
  'ALLOW_LOCAL_IMAGE_GEN',
  'HF_TOKEN',
  'ENABLE_GEMINI_IMAGE_GEN',
] as const;

async function withIsolatedEnv(
  overrides: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>>,
  fn: () => Promise<void> | void
): Promise<void> {
  const backup: Record<string, string | undefined> = {};
  for (const k of ENV_KEYS) {
    backup[k] = process.env[k];
  }
  const originalFetch = globalThis.fetch;

  try {
    for (const k of ENV_KEYS) {
      if (Object.prototype.hasOwnProperty.call(overrides, k)) {
        const val = overrides[k];
        if (val === undefined) {
          delete process.env[k];
        } else {
          process.env[k] = val;
        }
      }
    }
    resetAiConfigStateForTests();
    clearResolvedGeminiModelCache();
    resetGroqRotationState();
    await fn();
  } finally {
    globalThis.fetch = originalFetch;
    for (const k of ENV_KEYS) {
      if (backup[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = backup[k];
      }
    }
    resetAiConfigStateForTests();
    clearResolvedGeminiModelCache();
    resetGroqRotationState();
  }
}

async function runTests(): Promise<void> {
  // 1. Missing env vars -> GROQ_FALLBACK_MODEL defaults to llama-3.3-70b-versatile, GEMINI_FALLBACK_MODEL remains unset (null), ALLOW_LOCAL_IMAGE_GEN defaults to false
  await withIsolatedEnv(
    {
      AI_PRIMARY_PROVIDER: undefined,
      GEMINI_MODEL: undefined,
      GEMINI_FALLBACK_MODEL: undefined,
      GEMINI_MODEL_TUTOR: undefined,
      GROQ_MODEL: undefined,
      GROQ_FALLBACK_MODEL: undefined,
      GROQ_MODEL_SUMMARIZATION: undefined,
      GEMINI_REASONING_LEVEL: undefined,
      GROQ_REASONING_EFFORT: undefined,
      GROQ_API_KEY: undefined,
      GROQ_API_KEY_1: undefined,
      GROQ_API_KEY_2: undefined,
      GROQ_API_KEY_3: undefined,
      GEMINI_API_KEY: undefined,
      IMAGE_GEN_API_URL: undefined,
      IMAGE_GEN_API_KEY: undefined,
      IMAGE_GEN_MODEL: undefined,
      ALLOW_LOCAL_IMAGE_GEN: undefined,
      HF_TOKEN: undefined,
      ENABLE_GEMINI_IMAGE_GEN: undefined,
    },
    () => {
      assert.equal(getGeminiModel(), DEFAULT_GEMINI_MODEL);
      assert.equal(getGeminiFallbackModel(), null);
      assert.equal(getGroqModel(), DEFAULT_GROQ_MODEL);
      assert.equal(getGroqFallbackModel(), 'llama-3.3-70b-versatile');
      assert.equal(DEFAULT_GROQ_FALLBACK_MODEL, 'llama-3.3-70b-versatile');
      assert.deepEqual(resolveProviderPrioritySequence(), ['groq', 'gemini']);

      const summary = getTaskConfigurationSummary('chatbot');
      assert.equal(summary.gemini.model, DEFAULT_GEMINI_MODEL);
      assert.equal(summary.gemini.fallbackModel, null);
      assert.equal(summary.groq.model, DEFAULT_GROQ_MODEL);
      assert.equal(summary.groq.fallbackModel, 'llama-3.3-70b-versatile');
      assert.equal(summary.gemini.usedDefaultFallback, false);
      assert.equal(summary.groq.usedDefaultFallback, false);

      assert.equal(isLocalImageGenEnabled(), false);
      assert.equal(isHuggingFaceTokenAvailable(), false);

      const envStatus = getEnvironmentConfigurationStatus();
      assert.equal(envStatus.startupReady, true);
      assert.equal(envStatus.optionalFallbackConfig.groqFallbackModel, 'llama-3.3-70b-versatile');
      assert.equal(envStatus.optionalFallbackConfig.geminiFallbackModel, null);
      assert.equal(envStatus.optionalImageGenerationConfig.allowLocalImageGen, false);
      assert.equal(envStatus.optionalImageGenerationConfig.imageGenModel, DEFAULT_IMAGE_GEN_MODEL);
      assert.equal(envStatus.optionalImageGenerationConfig.hfTokenAvailable, false);

      // Schema must mark all 7 optional variables as non-required and separate primary provider credentials
      const optionalSeven = [
        'GROQ_FALLBACK_MODEL',
        'GEMINI_FALLBACK_MODEL',
        'IMAGE_GEN_API_URL',
        'IMAGE_GEN_API_KEY',
        'IMAGE_GEN_MODEL',
        'ALLOW_LOCAL_IMAGE_GEN',
        'HF_TOKEN',
      ];
      for (const key of optionalSeven) {
        const entry = BRAIN_ENV_CONFIG_SCHEMA.find((e) => e.name === key);
        assert.ok(entry, `Schema must document ${key}`);
        assert.equal(entry.required, false, `${key} must not be marked required`);
        assert.notEqual(entry.category, 'primary_provider_credential');
      }
    }
  );
  console.log('✓ 1. GROQ_FALLBACK_MODEL code default (llama-3.3-70b-versatile), unset GEMINI_FALLBACK_MODEL (null), and ALLOW_LOCAL_IMAGE_GEN=false verified');

  // 2. Valid env model overrides + explicit GEMINI_FALLBACK_MODEL & GROQ_FALLBACK_MODEL respected
  await withIsolatedEnv(
    {
      GEMINI_MODEL: 'models/gemini-2.5-flash',
      GEMINI_FALLBACK_MODEL: 'gemini-3.1-flash-lite',
      GEMINI_MODEL_TUTOR: 'gemini-3.1-flash-lite',
      GROQ_MODEL: 'openai/gpt-oss-120b',
      GROQ_MODEL_SUMMARIZATION: 'llama-3.3-70b-versatile',
      GROQ_FALLBACK_MODEL: undefined,
    },
    () => {
      assert.equal(getGeminiModel('chatbot'), 'gemini-2.5-flash');
      assert.equal(getGeminiModel('tutor'), 'gemini-3.1-flash-lite');
      assert.equal(getGeminiFallbackModel('tutor'), 'gemini-3.1-flash-lite');

      assert.equal(getGroqModel('chatbot'), 'openai/gpt-oss-120b');
      assert.equal(getGroqModel('summarization'), 'llama-3.3-70b-versatile');
      // Even when GROQ_MODEL is overridden, unset GROQ_FALLBACK_MODEL defaults to llama-3.3-70b-versatile
      assert.equal(getGroqFallbackModel('chatbot'), 'llama-3.3-70b-versatile');

      process.env.GROQ_FALLBACK_MODEL = 'openai/gpt-oss-20b';
      assert.equal(getGroqFallbackModel('chatbot'), 'openai/gpt-oss-20b');
    }
  );
  console.log('✓ 2. Global and per-task GEMINI_MODEL / GROQ_MODEL env overrides and explicit fallbacks applied');

  // 3. Invalid, deprecated, paid-without-opt-in, and malformed values fall back safely (never inventing Gemini fallback)
  await withIsolatedEnv(
    {
      GEMINI_MODEL: 'gemini-1.5-pro',
      GEMINI_FALLBACK_MODEL: 'imagen-4.0-generate-001',
      GEMINI_MODEL_TUTOR: 'gemini-3.1-pro', // paid without ALLOW_PAID_GEMINI_MODELS
      GROQ_MODEL: 'llama3-8b-8192', // deprecated Groq model
      GROQ_FALLBACK_MODEL: 'whisper-large-v3', // non-chat model
      GEMINI_REASONING_TUTOR: 'EXTREME', // invalid enum
      GROQ_REASONING_CHATBOT: 'ultra', // invalid effort
      ALLOW_PAID_GEMINI_MODELS: 'false',
    },
    () => {
      const gChat = resolveGeminiModelSelection('chatbot');
      assert.equal(gChat.activeModel, DEFAULT_GEMINI_MODEL);
      assert.equal(gChat.usedDefaultFallback, true);
      assert.ok(gChat.validationNote);
      assert.equal(gChat.fallbackModel, null);

      const gTutor = resolveGeminiModelSelection('tutor');
      assert.equal(gTutor.activeModel, DEFAULT_GEMINI_MODEL);
      assert.equal(gTutor.usedDefaultFallback, true);

      const qChat = resolveGroqModelSelection('chatbot');
      assert.equal(qChat.activeModel, DEFAULT_GROQ_MODEL);
      assert.equal(qChat.usedDefaultFallback, true);
      assert.equal(qChat.fallbackModel, DEFAULT_GROQ_FALLBACK_MODEL);

      // Cross-provider mistakes rejected
      assert.equal(validateGeminiModelCandidate('openai/gpt-oss-20b').valid, false);
      assert.equal(validateGroqModelCandidate('gemini-3.1-flash-lite').valid, false);

      // Invalid reasoning env values fall back to task defaults
      const tSummary = getTaskConfigurationSummary('tutor');
      assert.equal(tSummary.gemini.requestedThinkingLevel, ThinkingLevel.MEDIUM);
      const cSummary = getTaskConfigurationSummary('chatbot');
      assert.equal(cSummary.groq.requestedReasoningEffort, 'low');

      // Opt-in enables paid model
      process.env.ALLOW_PAID_GEMINI_MODELS = 'true';
      assert.equal(validateGeminiModelCandidate('gemini-3.1-pro').valid, true);
    }
  );
  console.log('✓ 3. Invalid, deprecated, non-chat, paid, and malformed configs safely handled without inventing Gemini fallback');

  // 4. Per-task reasoning differentiation & env tuning
  await withIsolatedEnv(
    {
      GEMINI_MODEL: undefined,
      GROQ_MODEL: undefined,
      GEMINI_REASONING_LEVEL: undefined,
      GEMINI_REASONING_CHATBOT: undefined,
      GEMINI_REASONING_TUTOR: undefined,
      GROQ_REASONING_EFFORT: undefined,
      GROQ_REASONING_CHATBOT: undefined,
      GROQ_REASONING_TUTOR: undefined,
    },
    () => {
      const chat = getTaskConfigurationSummary('chatbot');
      const tutor = getTaskConfigurationSummary('tutor');
      const summarization = getTaskConfigurationSummary('summarization');
      const quiz = getTaskConfigurationSummary('quiz_generation');
      const grading = getTaskConfigurationSummary('grading');
      const extraction = getTaskConfigurationSummary('extraction');
      const probe = getTaskConfigurationSummary('probe');

      assert.equal(chat.gemini.appliedThinkingLevel, ThinkingLevel.LOW);
      assert.equal(chat.groq.appliedReasoningEffort, 'low');

      assert.equal(tutor.gemini.appliedThinkingLevel, ThinkingLevel.MEDIUM);
      assert.equal(tutor.groq.appliedReasoningEffort, 'medium');

      assert.equal(summarization.gemini.appliedThinkingLevel, ThinkingLevel.MEDIUM);
      assert.equal(summarization.groq.appliedReasoningEffort, 'medium');

      assert.equal(quiz.gemini.appliedThinkingLevel, ThinkingLevel.MEDIUM);
      assert.equal(quiz.groq.appliedReasoningEffort, 'medium');

      assert.equal(grading.gemini.appliedThinkingLevel, ThinkingLevel.MEDIUM);
      assert.equal(grading.groq.appliedReasoningEffort, 'medium');

      assert.equal(extraction.gemini.appliedThinkingLevel, ThinkingLevel.MINIMAL);
      assert.equal(extraction.groq.appliedReasoningEffort, 'low');

      assert.equal(probe.gemini.appliedThinkingLevel, ThinkingLevel.MINIMAL);
      assert.equal(probe.groq.appliedReasoningEffort, 'low');

      // Per-task reasoning tuning overrides defaults deliberately
      process.env.GEMINI_REASONING_CHATBOT = 'MEDIUM';
      process.env.GROQ_REASONING_TUTOR = 'high';
      assert.equal(getTaskConfigurationSummary('chatbot').gemini.appliedThinkingLevel, ThinkingLevel.MEDIUM);
      assert.equal(getTaskConfigurationSummary('tutor').groq.appliedReasoningEffort, 'high');
    }
  );
  console.log('✓ 4. Per-task reasoning profiles differentiate chatbot/tutor/summarization/quiz/grading/extraction/probe');

  // 5. Explicit capability handling & runtime recovery when reasoning parameters are unsupported
  await withIsolatedEnv(
    {
      GEMINI_MODEL: undefined,
      GROQ_MODEL: undefined,
      GROQ_API_KEY: 'gsk_test_primary_key_1234567890',
      GROQ_API_KEY_2: undefined,
      GROQ_API_KEY_3: undefined,
    },
    async () => {
      const llamaCap = resolveGroqReasoningForModel('llama-3.3-70b-versatile', 'medium');
      assert.equal(llamaCap.supported, false);
      assert.equal(llamaCap.appliedEffort, null);
      assert.ok(llamaCap.reason?.includes('does not support'));

      const g25Cap = resolveGeminiThinkingForModel('gemini-2.5-flash', ThinkingLevel.MEDIUM);
      assert.equal(g25Cap.supported, false);
      assert.equal(g25Cap.thinkingConfig, undefined);

      const g4Cap = resolveGeminiThinkingForModel('gemini-4-hydrogen', ThinkingLevel.MINIMAL);
      assert.equal(g4Cap.supported, true);
      assert.equal(g4Cap.appliedLevel, ThinkingLevel.LOW);
      assert.deepEqual(g4Cap.thinkingConfig, { thinkingLevel: ThinkingLevel.LOW });

      process.env.GEMINI_MODEL = 'gemini-3.1-flash-lite';
      let geminiCalls = 0;
      const geminiThinkingSeen: Array<unknown> = [];
      const gemRecover = await runWithGeminiModel(
        async (modelId) => {
          geminiCalls++;
          const cfg = getModelThinkingConfig('tutor', modelId);
          geminiThinkingSeen.push(cfg.thinkingConfig ?? null);
          if (geminiCalls === 1) {
            throw Object.assign(new Error('400 thinking_level is not supported on this model'), { status: 400 });
          }
          return 'ok-after-thinking-omit';
        },
        { task: 'tutor', maxRetries: 1 }
      );
      assert.equal(gemRecover.result, 'ok-after-thinking-omit');
      assert.equal(geminiCalls, 2);
      assert.deepEqual(geminiThinkingSeen[0], { thinkingLevel: ThinkingLevel.MEDIUM });
      assert.equal(geminiThinkingSeen[1], null);

      const groqBodies: Array<Record<string, unknown>> = [];
      globalThis.fetch = (async (_url: string | URL | globalThis.Request, init?: RequestInit) => {
        const parsed = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        groqBodies.push(parsed);
        if (groqBodies.length === 1) {
          return new Response(
            JSON.stringify({ error: { message: 'reasoning_format is unsupported for this deployment' } }),
            { status: 400, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'Groq recovered cleanly.' } }] }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }) as typeof fetch;

      const groqRecover = await callGroqChatCompletionSequence(
        [{ role: 'user', content: 'Explain mitosis concisely.' }],
        { task: 'tutor' }
      );
      assert.equal(groqRecover.text, 'Groq recovered cleanly.');
      assert.equal(groqBodies.length, 2);
      assert.equal(groqBodies[0].reasoning_effort, 'medium');
      assert.equal(groqBodies[0].reasoning_format, 'hidden');
      assert.equal(groqBodies[1].reasoning_effort, 'medium');
      assert.equal(groqBodies[1].reasoning_format, undefined);
    }
  );
  console.log('✓ 5. Unsupported reasoning settings handled explicitly statically & at runtime');

  // 6. Clean separation between Model Fallback and Bidirectional Provider Fallback + Handled Request Logs
  await withIsolatedEnv(
    {
      AI_PRIMARY_PROVIDER: undefined,
      GROQ_MODEL: undefined, // default primary: openai/gpt-oss-20b
      GROQ_FALLBACK_MODEL: undefined, // default fallback: llama-3.3-70b-versatile
      GEMINI_MODEL: undefined, // default primary: gemini-3.1-flash-lite
      GEMINI_FALLBACK_MODEL: undefined, // unset unless explicitly configured
      GROQ_API_KEY: 'gsk_test_primary_secret_key_abcdef',
      GROQ_API_KEY_2: 'gsk_test_secondary_secret_key_abcdef',
      GROQ_API_KEY_3: undefined,
      GEMINI_API_KEY: 'AIzaTestFakeGeminiKey1234567890',
    },
    async () => {
      const capturedLogs: string[] = [];
      const origConsoleLog = console.log;
      console.log = (...args: unknown[]) => {
        capturedLogs.push(args.map((a) => String(a)).join(' '));
      };

      try {
        // 6a. Groq MODEL fallback stays inside Groq (openai/gpt-oss-20b -> llama-3.3-70b-versatile), never hitting Gemini
        const groqModelsTried: string[] = [];
        let geminiCalledUnexpectedly = false;
        globalThis.fetch = (async (_url: string | URL | globalThis.Request, init?: RequestInit) => {
          const parsed = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
          groqModelsTried.push(String(parsed.model));
          if (parsed.model === 'openai/gpt-oss-20b') {
            return new Response(
              JSON.stringify({ error: { message: 'model_overloaded: openai/gpt-oss-20b temporarily overloaded' } }),
              { status: 503, headers: { 'content-type': 'application/json' } }
            );
          }
          return new Response(
            JSON.stringify({ choices: [{ message: { content: 'Handled by Groq model fallback.' } }] }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }) as typeof fetch;

        const res6a = await runMasterAiGeneration({
          task: 'quiz_generation',
          userPrompt: 'Explain enzyme inhibition.',
          skipCache: true,
          geminiFallback: async () => {
            geminiCalledUnexpectedly = true;
            return 'should not run';
          },
        });
        assert.equal(geminiCalledUnexpectedly, false);
        assert.equal(res6a.modelId, 'llama-3.3-70b-versatile');
        assert.deepEqual(groqModelsTried, ['openai/gpt-oss-20b', 'llama-3.3-70b-versatile']);

        const handled6a = capturedLogs.filter((l) => l.includes('[AI Request Handled]')).pop() || '';
        assert.ok(handled6a.includes('"provider":"groq"'));
        assert.ok(handled6a.includes('"modelId":"llama-3.3-70b-versatile"'));
        assert.ok(handled6a.includes('"modelFallbackUsed":true'));
        assert.ok(handled6a.includes('"providerFallbackUsed":false'));

        // 6b. When GEMINI_FALLBACK_MODEL is unset, Gemini only calls primary gemini-3.1-flash-lite (does NOT invent a Gemini fallback model)
        globalThis.fetch = (async () => {
          return new Response(
            JSON.stringify({ error: { message: 'Rate limit exceeded' } }),
            { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '30' } }
          );
        }) as typeof fetch;

        const geminiNoFallbackTried: string[] = [];
        await assert.rejects(
          () =>
            runMasterAiGeneration({
              task: 'summarization',
              userPrompt: 'Summarize glycolysis cleanly.',
              skipCache: true,
              geminiFallback: async () => {
                const { result } = await runWithGeminiModel(
                  async (modelId) => {
                    geminiNoFallbackTried.push(modelId);
                    throw Object.assign(new Error('503 model overloaded'), { status: 503 });
                  },
                  { task: 'summarization', maxRetries: 0 }
                );
                return result;
              },
            }),
          /temporarily unavailable/
        );
        assert.deepEqual(geminiNoFallbackTried, ['gemini-3.1-flash-lite']);

        // 6c. When GEMINI_FALLBACK_MODEL IS explicitly set to a valid supported model, Gemini model fallback executes
        resetGroqRotationState();
        process.env.GEMINI_FALLBACK_MODEL = 'gemini-2.5-flash';
        const geminiModelsTried: string[] = [];
        const geminiRef = { modelId: getGeminiModel('summarization'), fallbackUsed: false };
        const res6c = await runMasterAiGeneration({
          task: 'summarization',
          userPrompt: 'Summarize oxidative phosphorylation.',
          skipCache: true,
          geminiModelUsedRef: geminiRef,
          geminiFallback: async () => {
            const { result, modelUsed, fallbackUsed } = await runWithGeminiModel(
              async (modelId) => {
                geminiModelsTried.push(modelId);
                if (modelId === 'gemini-3.1-flash-lite') {
                  throw Object.assign(new Error('503 model overloaded'), { status: 503 });
                }
                return 'Handled by explicitly configured Gemini fallback model.';
              },
              { task: 'summarization', maxRetries: 0 }
            );
            geminiRef.modelId = modelUsed;
            geminiRef.fallbackUsed = fallbackUsed;
            return result;
          },
        });
        assert.equal(res6c.provider, 'gemini-2.5-flash');
        assert.equal(res6c.modelId, 'gemini-2.5-flash');
        assert.deepEqual(geminiModelsTried, ['gemini-3.1-flash-lite', 'gemini-2.5-flash']);

        const handled6c = capturedLogs.filter((l) => l.includes('[AI Request Handled]')).pop() || '';
        assert.ok(handled6c.includes('"provider":"gemini"'));
        assert.ok(handled6c.includes('"modelId":"gemini-2.5-flash"'));
        assert.ok(handled6c.includes('"modelFallbackUsed":true'));
        assert.ok(handled6c.includes('"providerFallbackUsed":true'));

        // 6d. Bidirectional provider fallback: Gemini primary fails (even with GEMINI_FALLBACK_MODEL unset) -> falls back to Groq provider
        delete process.env.GEMINI_FALLBACK_MODEL;
        resetGroqRotationState();
        process.env.AI_PRIMARY_PROVIDER = 'gemini';
        assert.deepEqual(resolveProviderPrioritySequence(), ['gemini', 'groq']);

        const groqReverseModels: string[] = [];
        globalThis.fetch = (async (_url: string | URL | globalThis.Request, init?: RequestInit) => {
          const parsed = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
          groqReverseModels.push(String(parsed.model));
          return new Response(
            JSON.stringify({ choices: [{ message: { content: 'Handled by Groq after Gemini provider failure.' } }] }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }) as typeof fetch;

        const res6d = await runMasterAiGeneration({
          task: 'tutor',
          userPrompt: 'Walk through Bayesian inference.',
          skipCache: true,
          geminiFallback: async () => {
            throw Object.assign(new Error('PERMISSION_DENIED: API key quota disabled'), { status: 403 });
          },
        });
        assert.equal(res6d.text, 'Handled by Groq after Gemini provider failure.');
        assert.equal(res6d.modelId, 'openai/gpt-oss-20b');
        assert.deepEqual(groqReverseModels, ['openai/gpt-oss-20b']);

        const handled6d = capturedLogs.filter((l) => l.includes('[AI Request Handled]')).pop() || '';
        assert.ok(handled6d.includes('"provider":"groq"'));
        assert.ok(handled6d.includes('"modelId":"openai/gpt-oss-20b"'));
        assert.ok(handled6d.includes('"providerFallbackUsed":true'));

        // 6e. Diagnostics & summaries expose config without leaking raw API keys
        const diag = getGroqServiceDiagnostics();
        assert.equal(diag.geminiSecondaryFallbackModel, null);
        const diagJson = JSON.stringify({
          diagnostics: diag,
          tasks: getAllTaskConfigurationSummaries(),
        });
        assert.equal(diagJson.includes('gsk_test_'), false);
        assert.equal(diagJson.includes('AIzaTestFake'), false);
      } finally {
        console.log = origConsoleLog;
      }
    }
  );
  console.log('✓ 6. Model fallback, bidirectional Groq<->Gemini provider fallback, unset Gemini fallback & no key leakage verified');

  // 7. Placeholder secrets rejected cleanly, ALLOW_LOCAL_IMAGE_GEN=false default, and graceful app startup + AI execution with all 7 optional env vars absent
  await withIsolatedEnv(
    {
      GROQ_API_KEY: 'gsk_test_primary_secret_key_abcdef',
      GROQ_API_KEY_2: undefined,
      GROQ_API_KEY_3: undefined,
      GEMINI_API_KEY: 'AIzaTestFakeGeminiKey1234567890',
      GROQ_FALLBACK_MODEL: undefined,
      GEMINI_FALLBACK_MODEL: undefined,
      IMAGE_GEN_API_URL: undefined,
      IMAGE_GEN_API_KEY: undefined,
      IMAGE_GEN_MODEL: undefined,
      ALLOW_LOCAL_IMAGE_GEN: undefined,
      HF_TOKEN: undefined,
      ENABLE_GEMINI_IMAGE_GEN: undefined,
    },
    async () => {
      // Placeholder secret rejection
      assert.equal(sanitizeOptionalSecret('hf_...'), null);
      assert.equal(sanitizeOptionalSecret('MY_HF_TOKEN'), null);
      assert.equal(sanitizeOptionalSecret('your-api-key'), null);
      assert.equal(sanitizeOptionalSecret('placeholder'), null);
      assert.equal(sanitizeOptionalSecret(''), null);

      process.env.HF_TOKEN = 'hf_...';
      assert.equal(new HuggingFaceOpenWeightProvider().isConfigured(), false);
      delete process.env.HF_TOKEN;

      // Localhost IMAGE_GEN_API_URL blocked by default when ALLOW_LOCAL_IMAGE_GEN is unset
      process.env.IMAGE_GEN_API_URL = 'http://127.0.0.1:7860/sdapi/v1/txt2img';
      assert.equal(isLocalImageGenEnabled(), false);
      assert.equal(new OpenWeightHttpImageProvider().isConfigured(), false);
      assert.equal(
        getEnvironmentConfigurationStatus().optionalImageGenerationConfig.imageGenApiUrlConfigured,
        false
      );
      process.env.IMAGE_GEN_API_URL = 'not-a-valid-url';
      assert.equal(new OpenWeightHttpImageProvider().isConfigured(), false);
      assert.equal(
        getEnvironmentConfigurationStatus().optionalImageGenerationConfig.imageGenApiUrlConfigured,
        false
      );
      delete process.env.IMAGE_GEN_API_URL;
      assert.equal(getVisualGenerationStatus().openWeightEndpointConfigured, false);

      // HF provider reports credential unavailable cleanly
      await assert.rejects(
        () =>
          new HuggingFaceOpenWeightProvider().generateImage({
            conceptTitle: 'Mitosis',
            subjectDiscipline: 'Biology',
            prompt: 'Anaphase chromosome separation',
          }),
        /HF_TOKEN.*unavailable/i
      );

      await assert.rejects(
        () =>
          generateRealisticEducationalVisual({
            conceptTitle: 'Mitosis',
            subjectDiscipline: 'Biology',
            prompt: 'Anaphase chromosome separation',
          }),
        /disabled|unavailable/i
      );

      // Start full Brainstine Express app with all 7 optional variables completely absent
      const app = createApiApp();
      const server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;

      try {
        const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
        assert.equal(healthRes.status, 200);
        const healthJson = (await healthRes.json()) as {
          ok: boolean;
          aiConfigured: boolean;
          externalImageGenerationConfigured: boolean;
          allowLocalImageGen: boolean;
        };
        assert.equal(healthJson.ok, true);
        assert.equal(healthJson.aiConfigured, true);
        assert.equal(healthJson.externalImageGenerationConfigured, false);
        assert.equal(healthJson.allowLocalImageGen, false);

        const visualStatusRes = await fetch(`http://127.0.0.1:${port}/api/visuals/status`);
        assert.equal(visualStatusRes.status, 200);
        const visualStatusJson = (await visualStatusRes.json()) as {
          configured: boolean;
          hfTokenAvailable: boolean;
          allowLocalImageGen: boolean;
        };
        assert.equal(visualStatusJson.configured, false);
        assert.equal(visualStatusJson.hfTokenAvailable, false);
        assert.equal(visualStatusJson.allowLocalImageGen, false);

        const visualGenRes = await fetch(`http://127.0.0.1:${port}/api/visuals/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conceptTitle: 'Cellular Respiration',
            subjectDiscipline: 'Biology',
            prompt: 'Diagram of mitochondrial cristae',
          }),
        });
        assert.equal(visualGenRes.status, 503);
        const visualGenJson = (await visualGenRes.json()) as {
          configured: boolean;
          hfTokenAvailable: boolean;
          code: string;
        };
        assert.equal(visualGenJson.configured, false);
        assert.equal(visualGenJson.hfTokenAvailable, false);
        assert.equal(visualGenJson.code, 'visual_provider_unconfigured');
      } finally {
        await new Promise<void>((resolve, reject) =>
          server.close((err) => (err ? reject(err) : resolve()))
        );
      }

      // Core AI text features still operate normally when all 7 optional variables are unset
      globalThis.fetch = (async () => {
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'Normal AI tutor response.' } }] }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }) as typeof fetch;

      const aiRes = await runMasterAiGeneration({
        task: 'tutor',
        userPrompt: 'Explain ATP synthase clearly.',
        skipCache: true,
        geminiFallback: async () => 'fallback',
      });
      assert.equal(aiRes.text, 'Normal AI tutor response.');
      assert.equal(aiRes.modelId, 'openai/gpt-oss-20b');
    }
  );
  console.log('✓ 7. Brainstine starts cleanly, disables external image gen, rejects placeholders & serves core AI with all 7 optional env vars unset');
  console.log('ALL MODEL CONFIG TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('Model config test suite failed:', err);
  process.exit(1);
});

