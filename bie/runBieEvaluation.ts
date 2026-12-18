import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { createApiApp } from '../server/createApiApp.ts';
import { BIE_BASELINE_DATASET_V1 } from './dataset.v1.ts';
import { buildBieRunReport, writeBieReportsToDisk } from './reportGenerator.ts';
import {
  type AuditedGradedQuestion,
  auditQuizQuestionDistractors,
  auditQuizQuestionExplanation,
  auditQuizQuestionStem,
  classifyFailureCategory,
  scoreConversationalResponse,
  scoreQuizOutput,
  scoreSummarizerOutput,
} from './scoring.ts';
import type {
  BieEnvironmentSnapshot,
  BieFeatureId,
  BieLayerScores,
  BieTestCase,
  BieTestResult,
} from './types.ts';

const EMPTY_ERROR_LAYERS: BieLayerScores = {
  automaticScore: 0,
  heuristicScore: null,
  rubricScore: null,
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Load .env.local if present (non-overriding)
const envLocalPath = path.join(ROOT_DIR, '.env.local');
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: false });
}

function getEnvSnapshot(providersObserved: Set<string>): BieEnvironmentSnapshot {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const g1 = Boolean((process.env.GROQ_API_KEY_1 || process.env.GROQ_API_KEY)?.trim());
  const g2 = Boolean(process.env.GROQ_API_KEY_2?.trim());
  const g3 = Boolean(process.env.GROQ_API_KEY_3?.trim());
  const supUrl = Boolean((process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL)?.trim());
  const supKey = Boolean((process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY)?.trim());

  return {
    nodeVersion: process.version,
    platform: process.platform,
    executionMode: 'live_local_server',
    credentialsConfigured: {
      gemini: hasGemini,
      groqKey1: g1,
      groqKey2: g2,
      groqKey3: g3,
      supabaseUrl: supUrl,
      supabaseAnonKey: supKey,
    },
    providersObserved: Array.from(providersObserved),
  };
}

function checkMissingCredentials(
  required: BieTestCase['requiresCredentials'],
  env: BieEnvironmentSnapshot
): string | null {
  if (!required || required.length === 0) return null;
  const missing: string[] = [];
  for (const cred of required) {
    if (cred === 'gemini' && !env.credentialsConfigured.gemini) {
      missing.push('GEMINI_API_KEY');
    }
    if (
      cred === 'groq' &&
      !(
        env.credentialsConfigured.groqKey1 ||
        env.credentialsConfigured.groqKey2 ||
        env.credentialsConfigured.groqKey3
      )
    ) {
      missing.push('GROQ_API_KEY / GROQ_API_KEY_1..3');
    }
    if (
      cred === 'supabase' &&
      !(env.credentialsConfigured.supabaseUrl && env.credentialsConfigured.supabaseAnonKey)
    ) {
      missing.push('SUPABASE_URL & SUPABASE_ANON_KEY');
    }
  }
  return missing.length > 0
    ? `Required runtime credential(s) unavailable in environment: ${missing.join(', ')}`
    : null;
}

function renderRightTriangleDiagramBase64(): string {
  const canvas = createCanvas(460, 280);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 460, 280);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('Right Triangle Geometry Problem', 24, 32);

  // Triangle vertices: right angle at A(90, 230), top C(90, 80), right B(290, 230)
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(90, 80);
  ctx.lineTo(90, 230);
  ctx.lineTo(290, 230);
  ctx.closePath();
  ctx.stroke();

  // Right angle marker
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 2;
  ctx.strokeRect(90, 212, 18, 18);

  // Labels
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('3 cm', 28, 160);
  ctx.fillText('4 cm', 168, 256);
  ctx.fillStyle = '#b91c1c';
  ctx.fillText('c = ?', 205, 145);

  return canvas.toBuffer('image/png').toString('base64');
}

async function postJson<T = Record<string, unknown>>(
  baseUrl: string,
  route: string,
  body: unknown,
  timeoutMs = 95000
): Promise<{ status: number; data: T | null; rawText: string; errorMessage?: string }> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
    const rawText = await res.text();
    let parsed: T | null = null;
    try {
      parsed = JSON.parse(rawText) as T;
    } catch {
      parsed = null;
    }
    return {
      status: res.status,
      data: parsed,
      rawText,
      ...(res.ok ? {} : { errorMessage: (parsed as { error?: string } | null)?.error || rawText || `HTTP ${res.status}` }),
    };
  } catch (err: unknown) {
    return {
      status: 0,
      data: null,
      rawText: '',
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function postMultipartFile<T = Record<string, unknown>>(
  baseUrl: string,
  route: string,
  title: string,
  content: string,
  fileName: string,
  timeoutMs = 60000
): Promise<{ status: number; data: T | null; rawText: string; errorMessage?: string }> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const form = new FormData();
    form.append('title', title);
    form.append('file', new Blob([content], { type: 'text/plain' }), fileName);
    const res = await fetch(`${baseUrl}${route}`, {
      method: 'POST',
      body: form,
      signal: ac.signal,
    });
    const rawText = await res.text();
    let parsed: T | null = null;
    try {
      parsed = JSON.parse(rawText) as T;
    } catch {
      parsed = null;
    }
    return {
      status: res.status,
      data: parsed,
      rawText,
      ...(res.ok ? {} : { errorMessage: (parsed as { error?: string } | null)?.error || rawText || `HTTP ${res.status}` }),
    };
  } catch (err: unknown) {
    return {
      status: 0,
      data: null,
      rawText: '',
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

function summarizeExpected(test: BieTestCase): string {
  const parts: string[] = [];
  const e = test.expected;
  if (e.expectedNumbers?.length) {
    parts.push(`numbers=[${e.expectedNumbers.map((n) => `${n.label}:${n.value}`).join(', ')}]`);
  }
  if (e.requiredConceptGroups?.length) {
    parts.push(`concepts=[${e.requiredConceptGroups.map((g) => g.label).join('; ')}]`);
  }
  if (e.expectedIntent) parts.push(`intent=${e.expectedIntent}`);
  if (e.expectedKnowledgeSource) {
    parts.push(
      `knowledgeSource=${Array.isArray(e.expectedKnowledgeSource) ? e.expectedKnowledgeSource.join('|') : e.expectedKnowledgeSource}`
    );
  }
  if (typeof e.expectedMinSources === 'number') parts.push(`minSources=${e.expectedMinSources}`);
  if (typeof e.expectedMaxSources === 'number') parts.push(`maxSources=${e.expectedMaxSources}`);
  if (typeof e.expectedAdvanceStep === 'boolean') parts.push(`advanceStep=${e.expectedAdvanceStep}`);
  if (e.expectedMode) parts.push(`mode=${e.expectedMode}`);
  if (typeof e.expectedMinWords === 'number' || typeof e.expectedMaxWords === 'number') {
    parts.push(`words=[${e.expectedMinWords ?? 0}..${e.expectedMaxWords ?? 'inf'}]`);
  }
  if (typeof e.expectedMinQuestions === 'number' || typeof e.expectedMaxQuestions === 'number') {
    parts.push(`questions=[${e.expectedMinQuestions ?? 0}..${e.expectedMaxQuestions ?? 'inf'}]`);
  }
  if (e.expectedQuestionFormat) parts.push(`format=${e.expectedQuestionFormat}`);
  if (e.requireStrictFormat) {
    parts.push(`strictFormat(${JSON.stringify(e.requireStrictFormat)})`);
  }
  if (e.rubric?.length) {
    parts.push(`rubric=[${e.rubric.map((r) => r.id).join(',')}]`);
  }
  return parts.join(' | ') || test.description;
}

function previewText(input: string, maxLen = 520): string {
  const trimmed = (input || '').trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen)}... [truncated ${trimmed.length - maxLen} chars]`;
}

function extractProvider(data: Record<string, unknown> | null): string | null {
  if (!data) return null;
  const ragMeta = data.ragMeta as Record<string, unknown> | undefined;
  const ha = (ragMeta?.hybridArchitecture || data.hybridArchitecture) as
    | Record<string, unknown>
    | undefined;
  if (typeof ha?.provider === 'string' && ha.provider) return ha.provider;
  if (typeof data.provider === 'string' && data.provider) return data.provider;
  return null;
}

async function runChatbotTest(
  baseUrl: string,
  test: BieTestCase,
  providersObserved: Set<string>,
  diagramBase64: string
): Promise<BieTestResult> {
  const started = Date.now();
  const turns = test.chatbotTurns || [];
  let rollingHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  let lastRes: { status: number; data: Record<string, unknown> | null; rawText: string; errorMessage?: string } | null = null;

  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i];
    const effectiveHistory = turn.history && turn.history.length > 0 ? turn.history : rollingHistory;
    const payload = {
      message: turn.message,
      explanationStyle: turn.explanationStyle || 'default',
      needsTitle: Boolean(turn.needsTitle),
      allowLibrarySearch: Boolean(turn.allowLibrarySearch),
      attachedDocumentId: turn.attachedDocumentId ?? null,
      documentContext: turn.documentContext ?? null,
      history: effectiveHistory,
      ...(turn.image === 'right_triangle_diagram'
        ? { image: { data: diagramBase64, mimeType: 'image/png' } }
        : {}),
    };

    lastRes = await postJson<Record<string, unknown>>(baseUrl, '/api/ai/chat', payload, 90000);
    if (!lastRes.data || lastRes.status < 200 || lastRes.status >= 300) {
      const errMsg = lastRes.errorMessage || `HTTP ${lastRes.status}`;
      return {
        testId: test.id,
        feature: test.feature,
        category: test.category,
        title: test.title,
        status: 'failed',
        score: 0,
        verificationKind: test.verificationKind,
        failureCategory: classifyFailureCategory({
          test,
          httpStatus: lastRes.status,
          errorMessage: errMsg,
          checksFailed: [errMsg],
        }),
        failureExplanation: `Turn ${i + 1} failed: ${errMsg}`,
        expectedSummary: summarizeExpected(test),
        actualOutputPreview: previewText(lastRes.rawText || errMsg),
        checksPassed: [],
        checksFailed: [`HTTP ${lastRes.status}: ${errMsg}`],
        trace: {
          endpoint: '/api/ai/chat',
          httpStatus: lastRes.status,
          provider: extractProvider(lastRes.data),
        },
        durationMs: Date.now() - started,
      };
    }

    const provider = extractProvider(lastRes.data);
    if (provider) providersObserved.add(provider);

    const replyText = String(lastRes.data.reply || '');
    rollingHistory = [
      ...effectiveHistory,
      { role: 'user', content: turn.message },
      { role: 'assistant', content: replyText },
    ];
  }

  const finalData = lastRes?.data || {};
  const finalReply = String(finalData.reply || '');
  const ragMeta = (finalData.ragMeta as Record<string, unknown> | undefined) || null;
  const sources = Array.isArray(finalData.sources) ? finalData.sources : [];
  const provider = extractProvider(finalData);

  const outcome = scoreConversationalResponse({
    test,
    reply: finalReply,
    httpStatus: lastRes?.status || 200,
    ragMeta,
    sourcesCount: sources.length,
  });

  return {
    testId: test.id,
    feature: test.feature,
    category: test.category,
    title: test.title,
    status: outcome.passed ? 'passed' : 'failed',
    score: outcome.score,
    verificationKind: test.verificationKind,
    layerScores: outcome.layerScores,
    failureCategory: outcome.failureCategory,
    failureExplanation: outcome.failureExplanation,
    expectedSummary: summarizeExpected(test),
    actualOutputPreview: previewText(finalReply),
    actualStructuredOutputs: {
      fullReply: finalReply,
    },
    actualStructuredMetrics: {
      replyChars: finalReply.length,
      wordCount: (finalReply.match(/\b[\w'-]+\b/g) || []).length,
      sourcesCount: sources.length,
      knowledgeSource: ragMeta?.knowledgeSource,
      intent: ragMeta?.intent,
    },
    ...(outcome.rubricResults ? { rubricResults: outcome.rubricResults } : {}),
    checksPassed: outcome.checksPassed,
    checksFailed: outcome.checksFailed,
    trace: {
      endpoint: '/api/ai/chat',
      httpStatus: lastRes?.status || 200,
      provider,
      ragMeta,
      sourcesCount: sources.length,
    },
    durationMs: Date.now() - started,
  };
}

async function runTutorTest(
  baseUrl: string,
  test: BieTestCase,
  providersObserved: Set<string>
): Promise<BieTestResult> {
  const started = Date.now();
  const turns = test.tutorTurns || [];
  let rollingHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  let lastRes: { status: number; data: Record<string, unknown> | null; rawText: string; errorMessage?: string } | null = null;

  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i];
    const effectiveHistory = turn.history && turn.history.length > 0 ? turn.history : rollingHistory;
    const payload = {
      message: turn.message,
      tutorMode: turn.tutorMode || 'standard',
      currentTopic: turn.currentTopic,
      currentStep: turn.currentStep ?? i + 1,
      quickAction: turn.quickAction,
      attachedDocumentId: turn.attachedDocumentId ?? null,
      documentContext: turn.documentContext ?? null,
      history: effectiveHistory,
    };

    lastRes = await postJson<Record<string, unknown>>(baseUrl, '/api/ai/tutor', payload, 95000);
    if (!lastRes.data || lastRes.status < 200 || lastRes.status >= 300) {
      const errMsg = lastRes.errorMessage || `HTTP ${lastRes.status}`;
      return {
        testId: test.id,
        feature: test.feature,
        category: test.category,
        title: test.title,
        status: 'failed',
        score: 0,
        verificationKind: test.verificationKind,
        failureCategory: classifyFailureCategory({
          test,
          httpStatus: lastRes.status,
          errorMessage: errMsg,
          checksFailed: [errMsg],
        }),
        failureExplanation: `Tutor turn ${i + 1} failed: ${errMsg}`,
        expectedSummary: summarizeExpected(test),
        actualOutputPreview: previewText(lastRes.rawText || errMsg),
        checksPassed: [],
        checksFailed: [`HTTP ${lastRes.status}: ${errMsg}`],
        trace: {
          endpoint: '/api/ai/tutor',
          httpStatus: lastRes.status,
          provider: extractProvider(lastRes.data),
        },
        durationMs: Date.now() - started,
      };
    }

    const provider = extractProvider(lastRes.data);
    if (provider) providersObserved.add(provider);

    const replyText = String(lastRes.data.reply || '');
    rollingHistory = [
      ...effectiveHistory,
      { role: 'user', content: turn.message },
      { role: 'assistant', content: replyText },
    ];
  }

  const finalData = lastRes?.data || {};
  const finalReply = String(finalData.reply || '');
  const ragMeta = (finalData.ragMeta as Record<string, unknown> | undefined) || null;
  const sources = Array.isArray(finalData.sources) ? finalData.sources : [];
  const provider = extractProvider(finalData);
  const advanceStep =
    typeof finalData.advanceStep === 'boolean' ? finalData.advanceStep : undefined;

  const outcome = scoreConversationalResponse({
    test,
    reply: finalReply,
    httpStatus: lastRes?.status || 200,
    ragMeta,
    sourcesCount: sources.length,
    advanceStep,
  });

  return {
    testId: test.id,
    feature: test.feature,
    category: test.category,
    title: test.title,
    status: outcome.passed ? 'passed' : 'failed',
    score: outcome.score,
    verificationKind: test.verificationKind,
    layerScores: outcome.layerScores,
    failureCategory: outcome.failureCategory,
    failureExplanation: outcome.failureExplanation,
    expectedSummary: summarizeExpected(test),
    actualOutputPreview: previewText(finalReply),
    actualStructuredOutputs: {
      fullReply: finalReply,
    },
    actualStructuredMetrics: {
      replyChars: finalReply.length,
      wordCount: (finalReply.match(/\b[\w'-]+\b/g) || []).length,
      advanceStep,
      currentStageLabel: finalData.currentStageLabel,
      sourcesCount: sources.length,
      knowledgeSource: ragMeta?.knowledgeSource,
      pedagogicalAction: ragMeta?.pedagogicalAction,
    },
    ...(outcome.rubricResults ? { rubricResults: outcome.rubricResults } : {}),
    checksPassed: outcome.checksPassed,
    checksFailed: outcome.checksFailed,
    trace: {
      endpoint: '/api/ai/tutor',
      httpStatus: lastRes?.status || 200,
      provider,
      ragMeta,
      sourcesCount: sources.length,
    },
    durationMs: Date.now() - started,
  };
}

async function runSummarizerTest(
  baseUrl: string,
  test: BieTestCase,
  providersObserved: Set<string>
): Promise<BieTestResult> {
  const started = Date.now();
  const input = test.summarizerInput!;
  let textToSummarize = input.extractedText;
  let extractionMeta: Record<string, unknown> | undefined;

  if (input.useFileExtractionPipeline) {
    const extRes = await postMultipartFile<Record<string, unknown>>(
      baseUrl,
      '/api/materials/extract',
      input.title,
      input.extractedText,
      `${input.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`,
      60000
    );
    if (!extRes.data || extRes.status < 200 || extRes.status >= 300) {
      const errMsg = extRes.errorMessage || `HTTP ${extRes.status}`;
      return {
        testId: test.id,
        feature: test.feature,
        category: test.category,
        title: test.title,
        status: 'failed',
        score: 0,
        verificationKind: test.verificationKind,
        failureCategory: classifyFailureCategory({
          test,
          httpStatus: extRes.status,
          errorMessage: errMsg,
          checksFailed: [errMsg],
        }),
        failureExplanation: `Extraction pipeline failed: ${errMsg}`,
        expectedSummary: summarizeExpected(test),
        actualOutputPreview: previewText(extRes.rawText || errMsg),
        checksPassed: [],
        checksFailed: [`/api/materials/extract failed: ${errMsg}`],
        trace: {
          endpoint: '/api/materials/extract',
          httpStatus: extRes.status,
        },
        durationMs: Date.now() - started,
      };
    }
    textToSummarize = String(extRes.data.extractedText || '');
    extractionMeta = {
      extractionMethod: extRes.data.extractionMethod,
      detectedSubject: extRes.data.detectedSubject,
      sectionCount: Array.isArray(extRes.data.sections) ? extRes.data.sections.length : 0,
      extractedChars: textToSummarize.length,
    };
  }

  const sumRes = await postJson<Record<string, unknown>>(
    baseUrl,
    '/api/summaries/extractive',
    {
      title: input.title,
      subjectArea: input.subjectArea,
      summaryLevel: input.summaryLevel,
      extractedText: textToSummarize,
    },
    140000
  );

  if (!sumRes.data || sumRes.status < 200 || sumRes.status >= 300) {
    const errMsg = sumRes.errorMessage || `HTTP ${sumRes.status}`;
    return {
      testId: test.id,
      feature: test.feature,
      category: test.category,
      title: test.title,
      status: 'failed',
      score: 0,
      verificationKind: test.verificationKind,
      failureCategory: classifyFailureCategory({
        test,
        httpStatus: sumRes.status,
        errorMessage: errMsg,
        checksFailed: [errMsg],
      }),
      failureExplanation: errMsg,
      expectedSummary: summarizeExpected(test),
      actualOutputPreview: previewText(sumRes.rawText || errMsg),
      checksPassed: [],
      checksFailed: [`/api/summaries/extractive HTTP ${sumRes.status}: ${errMsg}`],
      trace: {
        endpoint: '/api/summaries/extractive',
        httpStatus: sumRes.status,
        provider: extractProvider(sumRes.data),
      },
      durationMs: Date.now() - started,
    };
  }

  const provider = extractProvider(sumRes.data);
  if (provider) providersObserved.add(provider);

  const outcome = scoreSummarizerOutput({
    test,
    summary: sumRes.data,
    httpStatus: sumRes.status,
  });

  const markdown = String(sumRes.data.markdown || '');
  const topicOverview = String(sumRes.data.topicOverview || '');

  return {
    testId: test.id,
    feature: test.feature,
    category: test.category,
    title: test.title,
    status: outcome.passed ? 'passed' : 'failed',
    score: outcome.score,
    verificationKind: test.verificationKind,
    layerScores: outcome.layerScores,
    failureCategory: outcome.failureCategory,
    failureExplanation: outcome.failureExplanation,
    expectedSummary: summarizeExpected(test),
    actualOutputPreview: previewText(`${topicOverview}\n\n${markdown}`),
    actualStructuredOutputs: {
      fullReply: `${topicOverview}\n\n${markdown}`.trim(),
    },
    actualStructuredMetrics: {
      summaryLevel: sumRes.data.summaryLevel,
      wordCount: sumRes.data.wordCount,
      originalWordCount: sumRes.data.originalWordCount,
      compressionRatio: sumRes.data.compressionRatio,
      keyTakeawaysCount: Array.isArray(sumRes.data.keyTakeaways)
        ? sumRes.data.keyTakeaways.length
        : 0,
      ...(extractionMeta ? { extractionMeta } : {}),
    },
    checksPassed: outcome.checksPassed,
    checksFailed: outcome.checksFailed,
    trace: {
      endpoint: input.useFileExtractionPipeline
        ? '/api/materials/extract -> /api/summaries/extractive'
        : '/api/summaries/extractive',
      httpStatus: sumRes.status,
      provider,
      diagnostics: (sumRes.data.hybridArchitecture as Record<string, unknown> | undefined) || undefined,
    },
    durationMs: Date.now() - started,
  };
}

async function generateAndAuditQuiz(
  baseUrl: string,
  params: {
    sourceMode: 'topic' | 'material' | 'text' | 'summary';
    topicTitle: string;
    sourceText?: string;
    questionCount: number;
    format?: 'objective' | 'theory' | 'mixed';
    difficulty: 'easy' | 'intermediate' | 'advanced' | 'mixed';
    assessmentMode: 'practice' | 'exam';
    timeLimitMinutes?: number | null;
    useLibraryContext?: boolean;
    verifyAnswerAndGradeEndpoints?: boolean;
  },
  providersObserved: Set<string>
): Promise<{
  ok: boolean;
  status: number;
  errorMessage?: string;
  rawText: string;
  provider: string | null;
  sealedQuestions: Array<Record<string, unknown>>;
  leakedKeyFields: string[];
  gradedQuestions: AuditedGradedQuestion[];
  practiceCheckResult: { correct?: boolean; status?: number } | null;
  gradingScoreCheckPassed?: boolean;
  insufficientSourceNote?: string | null;
  blueprint?: unknown;
}> {
  const requestedFormat = params.format || 'objective';
  const genRes = await postJson<Record<string, unknown>>(
    baseUrl,
    '/api/quizzes/generate',
    {
      sourceMode: params.sourceMode,
      topicTitle: params.topicTitle,
      sourceText: params.sourceText || '',
      questionCount: params.questionCount,
      format: requestedFormat,
      difficulty: params.difficulty,
      assessmentMode: params.assessmentMode,
      timeLimitMinutes: params.timeLimitMinutes ?? undefined,
      useLibraryContext: Boolean(params.useLibraryContext),
    },
    140000
  );

  if (!genRes.data || genRes.status < 200 || genRes.status >= 300) {
    return {
      ok: false,
      status: genRes.status,
      errorMessage: genRes.errorMessage || `HTTP ${genRes.status}`,
      rawText: genRes.rawText,
      provider: extractProvider(genRes.data),
      sealedQuestions: [],
      leakedKeyFields: [],
      gradedQuestions: [],
      practiceCheckResult: null,
    };
  }

  const provider = extractProvider(genRes.data);
  if (provider) providersObserved.add(provider);

  const sessionId = String(genRes.data.sessionId || '');
  let sessionToken =
    typeof genRes.data.sessionToken === 'string' ? genRes.data.sessionToken : null;
  const sealedQuestions = Array.isArray(genRes.data.questions)
    ? (genRes.data.questions as Array<Record<string, unknown>>)
    : [];
  const leakedKeyFields = Array.from(
    new Set(
      sealedQuestions.flatMap((q) =>
        ['correctOptionIndex', 'expectedAnswer', 'explanation', 'markingCriteria'].filter(
          (k) => k in q
        )
      )
    )
  );

  // Start assessment session
  const startRes = await postJson<Record<string, unknown>>(
    baseUrl,
    '/api/quizzes/sessions/start',
    {
      sessionId,
      sessionToken,
      assessmentMode: params.assessmentMode,
      timeLimitMinutes: params.timeLimitMinutes ?? undefined,
    },
    30000
  );
  if (startRes.data && typeof startRes.data.sessionToken === 'string') {
    sessionToken = startRes.data.sessionToken;
  }

  // Optionally test /api/quizzes/answer in practice mode
  let practiceCheckResult: { correct?: boolean; status?: number } | null = null;
  if (
    params.verifyAnswerAndGradeEndpoints &&
    params.assessmentMode === 'practice' &&
    sealedQuestions.length > 0
  ) {
    const firstQ = sealedQuestions[0];
    const firstQId = String(firstQ.id || '');
    const isTheory = firstQ.type === 'theory';
    const ansRes = await postJson<Record<string, unknown>>(
      baseUrl,
      '/api/quizzes/answer',
      isTheory
        ? {
            sessionId,
            sessionToken,
            questionId: firstQId,
            textResponse: 'Sample structured academic explanation for practice verification.',
          }
        : {
            sessionId,
            sessionToken,
            questionId: firstQId,
            selectedOptionIndex: 0,
          },
      30000
    );
    practiceCheckResult = {
      status: ansRes.status,
      correct: typeof ansRes.data?.isCorrect === 'boolean' ? ansRes.data.isCorrect : undefined,
    };
    if (ansRes.data && typeof ansRes.data.sessionToken === 'string') {
      sessionToken = ansRes.data.sessionToken;
    }
  }

  // Submit all questions to /api/quizzes/grade so we can inspect authoritative sealed keys & explanations
  const submissionAnswers = sealedQuestions.map((q) =>
    q.type === 'theory'
      ? {
          questionId: String(q.id || ''),
          textResponse: 'Sample structured response.',
        }
      : {
          questionId: String(q.id || ''),
          selectedOptionIndex: 0,
        }
  );

  const gradeRes = await postJson<Record<string, unknown>>(
    baseUrl,
    '/api/quizzes/grade',
    {
      sessionId,
      sessionToken,
      answers: submissionAnswers,
      timeTakenSeconds: 12,
    },
    30000
  );

  if (!gradeRes.data || gradeRes.status < 200 || gradeRes.status >= 300) {
    return {
      ok: false,
      status: gradeRes.status,
      errorMessage: `/api/quizzes/grade failed: ${gradeRes.errorMessage || gradeRes.status}`,
      rawText: gradeRes.rawText,
      provider,
      sealedQuestions,
      leakedKeyFields,
      gradedQuestions: [],
      practiceCheckResult,
    };
  }

  const gradedResultsRaw = Array.isArray(gradeRes.data.gradedResults)
    ? (gradeRes.data.gradedResults as Array<Record<string, unknown>>)
    : [];

  const gradedQuestions: AuditedGradedQuestion[] = gradedResultsRaw.map((gr, idx) => {
    const opts = Array.isArray(gr.options) ? gr.options.map((o) => String(o)) : [];
    const rawExpectedDisplay = String(gr.expectedAnswerDisplay || '').trim();
    const strippedExpected = rawExpectedDisplay.replace(/^[A-D]\.\s*/, '').trim();
    const qType = gr.type === 'theory' ? 'theory' : 'objective';
    return {
      id: String(gr.questionId || ''),
      number: typeof gr.number === 'number' ? gr.number : idx + 1,
      type: qType,
      question: String(gr.question || ''),
      options: opts,
      correctOptionIndex:
        typeof gr.correctOptionIndex === 'number' ? gr.correctOptionIndex : undefined,
      expectedAnswer: strippedExpected,
      markingCriteria: Array.isArray(gr.markingCriteria)
        ? gr.markingCriteria.map((c) => String(c))
        : undefined,
      explanation: String(gr.explanation || ''),
      topicTag: typeof gr.topicTag === 'string' ? gr.topicTag : undefined,
      cognitiveBand: typeof gr.cognitiveBand === 'string' ? gr.cognitiveBand : undefined,
      questionCategory:
        typeof gr.questionCategory === 'string' ? gr.questionCategory : undefined,
      maxMarks: typeof gr.maxMarks === 'number' ? gr.maxMarks : undefined,
    };
  });

  // Verify server grade arithmetic cleanly
  const allObjective = gradedQuestions.every((q) => (q.type || 'objective') === 'objective');
  const expectedCorrectCount = gradedQuestions.filter((q) => q.correctOptionIndex === 0).length;
  const serverCorrectCount = Number(gradeRes.data.correctCount);
  const serverTotal = Number(gradeRes.data.totalQuestions);
  const serverPercentage = Number(gradeRes.data.percentage ?? gradeRes.data.scorePercentage);
  const serverEarnedMarks = Number(gradeRes.data.earnedMarks);
  const serverMaxMarks = Number(gradeRes.data.maxMarks);
  const gradingScoreCheckPassed = allObjective
    ? serverTotal === gradedQuestions.length && serverCorrectCount === expectedCorrectCount
    : serverTotal === gradedQuestions.length &&
      Number.isFinite(serverPercentage) &&
      Number.isFinite(serverEarnedMarks) &&
      Number.isFinite(serverMaxMarks) &&
      serverMaxMarks >= serverTotal;

  return {
    ok: true,
    status: genRes.status,
    rawText: genRes.rawText,
    provider,
    sealedQuestions,
    leakedKeyFields,
    gradedQuestions,
    practiceCheckResult,
    gradingScoreCheckPassed,
    insufficientSourceNote:
      typeof genRes.data.insufficientSourceNote === 'string'
        ? genRes.data.insufficientSourceNote
        : null,
    blueprint: genRes.data.blueprint,
  };
}

async function runQuizTest(
  baseUrl: string,
  test: BieTestCase,
  providersObserved: Set<string>
): Promise<BieTestResult> {
  const started = Date.now();
  const input = test.quizInput!;

  const primary = await generateAndAuditQuiz(baseUrl, input, providersObserved);
  if (!primary.ok) {
    const errMsg = primary.errorMessage || `HTTP ${primary.status}`;
    return {
      testId: test.id,
      feature: test.feature,
      category: test.category,
      title: test.title,
      status: 'failed',
      score: 0,
      verificationKind: test.verificationKind,
      failureCategory: classifyFailureCategory({
        test,
        httpStatus: primary.status,
        errorMessage: errMsg,
        checksFailed: [errMsg],
      }),
      failureExplanation: errMsg,
      expectedSummary: summarizeExpected(test),
      actualOutputPreview: previewText(primary.rawText || errMsg),
      checksPassed: [],
      checksFailed: [errMsg],
      trace: {
        endpoint: '/api/quizzes/generate -> /api/quizzes/grade',
        httpStatus: primary.status,
        provider: primary.provider,
      },
      durationMs: Date.now() - started,
    };
  }

  let easyBaselineQuestions: AuditedGradedQuestion[] | undefined;
  if (input.compareDifficultyBaselineWith) {
    const baseline = await generateAndAuditQuiz(
      baseUrl,
      {
        ...input,
        difficulty: input.compareDifficultyBaselineWith,
        verifyAnswerAndGradeEndpoints: false,
      },
      providersObserved
    );
    if (baseline.ok) {
      easyBaselineQuestions = baseline.gradedQuestions;
    }
  }

  const outcome = scoreQuizOutput({
    test,
    httpStatus: primary.status,
    sealedQuestions: primary.sealedQuestions,
    gradedQuestions: primary.gradedQuestions,
    sourceText: input.sourceText,
    easyBaselineQuestions,
    practiceCheckResult: primary.practiceCheckResult,
    gradingScoreCheckPassed: primary.gradingScoreCheckPassed,
  });

  const samplePreview = primary.gradedQuestions
    .slice(0, 3)
    .map(
      (q, i) =>
        `Q${i + 1} [${q.cognitiveBand || 'n/a'}]: ${q.question}\n  Ans[${q.correctOptionIndex}]: ${q.expectedAnswer}\n  Why: ${q.explanation}`
    )
    .join('\n\n');

  const cognitiveCounts: Record<string, number> = {};
  for (const q of primary.gradedQuestions) {
    const band = q.cognitiveBand || 'unspecified';
    cognitiveCounts[band] = (cognitiveCounts[band] || 0) + 1;
  }

  return {
    testId: test.id,
    feature: test.feature,
    category: test.category,
    title: test.title,
    status: outcome.passed ? 'passed' : 'failed',
    score: outcome.score,
    verificationKind: test.verificationKind,
    layerScores: outcome.layerScores,
    failureCategory: outcome.failureCategory,
    failureExplanation: outcome.failureExplanation,
    expectedSummary: summarizeExpected(test),
    actualOutputPreview: previewText(samplePreview, 650),
    actualStructuredOutputs: {
      quiz: {
        requestedCount: input.questionCount,
        generatedCount: primary.gradedQuestions.length,
        requestedFormat: input.format || 'objective',
        leakedKeyFields: primary.leakedKeyFields,
        insufficientSourceNote: primary.insufficientSourceNote ?? null,
        gradingScoreCheckPassed: primary.gradingScoreCheckPassed,
        blueprint: primary.blueprint,
        distractorPassCount: outcome.distractorPassCount ?? 0,
        explanationPassCount: outcome.explanationPassCount ?? 0,
        questions: outcome.auditedQuestions || [],
      },
    },
    actualStructuredMetrics: {
      generatedCount: primary.gradedQuestions.length,
      requestedCount: input.questionCount,
      requestedFormat: input.format || 'objective',
      distractorPassCount: outcome.distractorPassCount ?? 0,
      explanationPassCount: outcome.explanationPassCount ?? 0,
      insufficientSourceNote: primary.insufficientSourceNote,
      cognitiveDistribution: cognitiveCounts,
      gradingScoreCheckPassed: primary.gradingScoreCheckPassed,
      ...(easyBaselineQuestions
        ? { easyBaselineCount: easyBaselineQuestions.length }
        : {}),
    },
    ...(outcome.rubricResults ? { rubricResults: outcome.rubricResults } : {}),
    checksPassed: outcome.checksPassed,
    checksFailed: outcome.checksFailed,
    trace: {
      endpoint: '/api/quizzes/generate -> /api/quizzes/sessions/start -> /api/quizzes/grade',
      httpStatus: primary.status,
      provider: primary.provider,
    },
    durationMs: Date.now() - started,
  };
}

function parseCliArgs() {
  const args = process.argv.slice(2);
  let featureFilter: BieFeatureId | null = null;
  let idsFilter: Set<string> | null = null;
  let reportName: string | undefined;
  for (const arg of args) {
    if (arg.startsWith('--feature=')) {
      featureFilter = arg.split('=')[1] as BieFeatureId;
    } else if (arg.startsWith('--ids=')) {
      idsFilter = new Set(
        arg
          .split('=')[1]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      );
    } else if (arg.startsWith('--report-name=')) {
      reportName = arg.split('=')[1]?.trim() || undefined;
    }
  }
  return { featureFilter, idsFilter, reportName };
}

async function main() {
  const { featureFilter, idsFilter, reportName } = parseCliArgs();
  const startedAll = Date.now();
  const executionLogs: string[] = [];
  const providersObserved = new Set<string>();
  const diagramBase64 = renderRightTriangleDiagramBase64();

  const testsToRun = BIE_BASELINE_DATASET_V1.tests.filter((t) => {
    if (featureFilter && t.feature !== featureFilter) return false;
    if (idsFilter && !idsFilter.has(t.id)) return false;
    return true;
  });

  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const envSnap = getEnvSnapshot(providersObserved);
  const startMsg = `BIE Runner started on ${baseUrl} | Dataset=${BIE_BASELINE_DATASET_V1.version} | Tests=${testsToRun.length}`;
  console.log(startMsg);
  executionLogs.push(startMsg);

  const results: BieTestResult[] = [];

  try {
    for (let idx = 0; idx < testsToRun.length; idx++) {
      const test = testsToRun[idx];
      const missingReason = checkMissingCredentials(test.requiresCredentials, envSnap);
      if (missingReason) {
        const blockedRes: BieTestResult = {
          testId: test.id,
          feature: test.feature,
          category: test.category,
          title: test.title,
          status: 'blocked',
          score: 0,
          verificationKind: 'unverified',
          layerScores: {
            automaticScore: null,
            heuristicScore: null,
            rubricScore: null,
          },
          failureCategory: null,
          failureExplanation: null,
          blockedReason: missingReason,
          expectedSummary: summarizeExpected(test),
          actualOutputPreview: `[BLOCKED] ${missingReason}`,
          checksPassed: [],
          checksFailed: [],
          trace: { endpoint: 'n/a' },
          durationMs: 0,
        };
        results.push(blockedRes);
        const line = `[${idx + 1}/${testsToRun.length}] ${test.id} (${test.feature}) -> BLOCKED: ${missingReason}`;
        console.log(line);
        executionLogs.push(line);
        continue;
      }

      const executeSingleTest = async (): Promise<BieTestResult> => {
        if (test.feature === 'chatbot') {
          return runChatbotTest(baseUrl, test, providersObserved, diagramBase64);
        } else if (test.feature === 'tutor') {
          return runTutorTest(baseUrl, test, providersObserved);
        } else if (test.feature === 'summarizer') {
          return runSummarizerTest(baseUrl, test, providersObserved);
        }
        return runQuizTest(baseUrl, test, providersObserved);
      };

      let res = await executeSingleTest();
      const rateLimitMatch = (res.failureExplanation || '').match(/wait about (\d+)\s*seconds/i);
      if (res.status === 'failed' && rateLimitMatch) {
        const waitSecs = Math.min(62, Math.max(5, Number(rateLimitMatch[1]) + 2));
        const cooldownMsg = `[BIE Runner] Transient rate-limit on ${test.id}; cooling down ${waitSecs}s before single retry...`;
        console.log(cooldownMsg);
        executionLogs.push(cooldownMsg);
        await new Promise((r) => setTimeout(r, waitSecs * 1000));
        res = await executeSingleTest();
      }

      results.push(res);
      const line = `[${idx + 1}/${testsToRun.length}] ${test.id} (${test.feature}) -> ${res.status.toUpperCase()} (${res.score}/100, ${res.durationMs}ms, provider=${res.trace.provider || 'n/a'})${res.failureExplanation ? ` :: ${res.failureExplanation}` : ''}`;
      console.log(line);
      executionLogs.push(line);

      // Pacing between live provider calls (prevent tripping 15 RPM single-provider ceiling)
      if (idx < testsToRun.length - 1) {
        const hasGroqPool =
          envSnap.credentialsConfigured.groqKey1 ||
          envSnap.credentialsConfigured.groqKey2 ||
          envSnap.credentialsConfigured.groqKey3;
        const paceMs = hasGroqPool ? 500 : 3200;
        await new Promise((r) => setTimeout(r, paceMs));
      }
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  const runId = `bie-run-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const report = buildBieRunReport({
    runId,
    datasetVersion: BIE_BASELINE_DATASET_V1.version,
    executedAt: new Date().toISOString(),
    totalDurationMs: Date.now() - startedAll,
    configuration: getEnvSnapshot(providersObserved),
    results,
    executionLogs,
  });

  const reportsDir = path.join(__dirname, 'reports');
  const paths = writeBieReportsToDisk(report, reportsDir, { reportName });

  console.log('\n=== BIE EVALUATION SUMMARY ===');
  console.log(
    `Total: ${report.totals.totalTests} | Passed: ${report.totals.passed} | Failed: ${report.totals.failed} | Blocked: ${report.totals.blocked} | PassRate(executed): ${report.totals.overallPassRateExecuted}%`
  );
  console.log(
    `Layer Means (executed): Auto=${report.totals.automaticMeanScoreExecuted ?? 'n/a'} | Heuristic=${report.totals.heuristicMeanScoreExecuted ?? 'n/a'} | Rubric=${report.totals.rubricMeanScoreExecuted ?? 'n/a'} | ReferenceComposite=${report.totals.overallAverageScoreExecuted}`
  );
  for (const f of report.features) {
    console.log(
      `  - ${f.label}: ${f.passed}/${f.executedCount} passed (${f.blocked} blocked) | Auto=${f.automaticAverageScore ?? 'n/a'} | Heur=${f.heuristicAverageScore ?? 'n/a'} | Rubric=${f.rubricAverageScore ?? 'n/a'}`
    );
  }
  console.log(`JSON Report: ${paths.latestJsonPath}`);
  console.log(`MD Report:   ${paths.latestMarkdownPath}`);
  console.log(`Archived:    ${paths.archivedJsonPath}`);
}

main().catch((err) => {
  console.error('Fatal BIE runner error:', err);
  process.exit(1);
});
