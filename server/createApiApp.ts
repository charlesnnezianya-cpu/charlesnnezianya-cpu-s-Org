import crypto from 'crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import {
  extractPdfContentLocal,
  extractTextFromImageLocal,
  isReadableAcademicText,
} from './localOcrService.ts';
import type {
  ExtractionResult,
  GeneratedQuizPayload,
  GradedQuestionResult,
  ImageActionType,
  MaterialSourceType,
  QuizDifficulty,
  QuizFormat,
  QuizGradingResponse,
  QuizQuestion,
  QuizSourceMode,
  StudentAnswer,
  StructuredSummary,
  SummaryLevel,
  TutorMode,
} from '../src/types/brainstine.ts';
import {
  AiInvalidResponseError,
  ensureResolvedGeminiModel,
  getConfiguredGeminiModel,
  getGeminiClient,
  getGeminiModel,
  getModelThinkingConfig,
  getResolvedModelState,
  inspectGeminiQuotaError,
  isGeminiConfigured,
  parseAiJsonResponse,
  probeSingleModelQuick,
  runWithGeminiModel,
} from './geminiService.ts';
import {
  buildSafeApiError,
  logServerError,
  logServerWarn,
  sendSafeApiError,
} from './errorHandler.ts';
import {
  getGroqKeyConfig,
  callGroqChatCompletionSequence,
  callGroqChatStreamSequence,
  probeIndividualGroqKey,
  testGroqKeyFailover,
  getGroqServiceDiagnostics,
  getConfiguredGroqModel,
  getGroqModel,
} from './groqService.ts';
import {
  getEnvironmentConfigurationStatus,
  logAiRequestHandled,
} from './aiModelConfig.ts';
import {
  analyzeDocumentIntelligence,
  buildExtractedDocumentSections,
  getSupabaseServerConfig,
  setBoundedCacheEntry,
} from './documentEngine.ts';
import { generateHybridAssessmentQuestions } from './quizEngine.ts';
import { generateHybridSummary } from './summaryEngine.ts';
import {
  generateRealisticEducationalVisual,
  getVisualGenerationStatus,
} from './imageGenerationEngine.ts';
import {
  auditHostHardwareForInference,
  getRegisteredModelSpec,
  AdaptiveExecutionRouter,
  executeUniversalAiImageGeneration,
} from './brainstineImageEngine.ts';
import { HybridVisualEngine } from './universalVisualEngine.ts';
import {
  buildChatRagContext,
  resolveAuthorizedUserFromBearer,
} from './chatRagService.ts';
import { buildTutorRagContext } from './tutorRagService.ts';
import {
  CONVERSATION_SCHEMA_TYPE,
  buildHybridArchitectureMeta,
  executeHybridStreamingTurn,
  generatePlainAiOrVisionText,
  generateStructuredAiOrVisionJson,
  isConversationalReplyComplete,
  validateHybridConversationalReply,
} from './hybridIntelligenceEngine.ts';
import {
  AssessmentHttpError,
  checkPracticeQuestionAnswer,
  createServerAssessmentSession,
  discardAssessmentSession,
  getAssessmentSealKey,
  getSupabaseAssessmentConfig,
  listActiveAssessmentSessions,
  restoreServerAssessmentSession,
  saveAssessmentProgress,
  sealAssessmentSessionToken,
  startServerAssessmentSession,
  submitAndGradeServerAssessment,
} from './assessmentService.ts';
import {
  fetchVerifiedSupabaseUserFromBearer,
  isResendConfigured,
  processAuthenticatedWelcomeEmail,
  type WelcomeAuthEvent,
} from './welcomeEmailService.ts';
import {
  consumeWebAuthnChallenge,
  generateWebAuthnChallenge,
  getCredentialByEmail,
  getCredentialById,
  getCredentialByUserId,
  registerCredential,
  removeCredentialByUserId,
  updateCredentialSignCount,
  verifyWebAuthnAssertion,
  verifyWebAuthnRegistration,
} from './biometricStore.ts';

function buildVisualAidBundlePayload(
  primaryUserMessage: string,
  assistantReply: string,
  subjectArea?: string
) {
  const signalText = [primaryUserMessage, assistantReply].filter(Boolean).join('\n');
  const renderedList = HybridVisualEngine.generateVisualBundleSync(
    signalText,
    subjectArea || 'General Studies',
    2
  );
  const visualAids = renderedList
    .filter((v) => v.specification.needsVisual && Boolean(v.imageUrl))
    .map((v) => ({
      visualType: v.visualType,
      methodUsed: v.methodUsed,
      title: v.title,
      caption: v.caption,
      imageUrl: v.imageUrl!,
      exactResolution:
        v.exactResolution || (v.modality === 'photography' ? '1376x768' : '1024x1024'),
      labels: v.specification.requiredLabels,
      labelDetails:
        v.labelDetails || v.specification.requiredLabels.map((l) => ({ label: l })),
      annotations: v.specification.annotations,
      discipline: v.specification.discipline.replace(/_/g, ' '),
      attribution: v.attribution,
      license: v.license,
      modality: v.modality,
    }));

  return {
    visualAid: visualAids[0] ?? null,
    visualAids,
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const limit = Math.max(1, Math.min(concurrency, items.length));

  const runners = Array.from({ length: limit }, async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  });

  await Promise.all(runners);
  return results;
}

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
const EXTRACTION_CACHE_TTL_MS = 15 * 60 * 1000;
const extractionCache = new Map<string, { result: ExtractionResult; expiresAt: number }>();

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
]);

function chunkText(text: string, maxChars = 12000, overlap = 350): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const paragraphs = cleaned.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (current.length + trimmed.length + 2 <= maxChars) {
      current = current ? `${current}\n\n${trimmed}` : trimmed;
    } else if (trimmed.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      let start = 0;
      while (start < trimmed.length) {
        let end = Math.min(start + maxChars, trimmed.length);
        if (end < trimmed.length) {
          const sentEnd = trimmed.lastIndexOf('. ', end);
          const spaceEnd = trimmed.lastIndexOf(' ', end);
          if (sentEnd > start + Math.floor(maxChars * 0.55)) {
            end = sentEnd + 1;
          } else if (spaceEnd > start + Math.floor(maxChars * 0.55)) {
            end = spaceEnd;
          }
        }
        chunks.push(trimmed.slice(start, end).trim());
        if (end >= trimmed.length) break;
        const rawOverlap = Math.max(start + 1, end - overlap);
        const spaceForward = trimmed.indexOf(' ', rawOverlap);
        start = spaceForward > rawOverlap && spaceForward < end ? spaceForward + 1 : rawOverlap;
      }
    } else {
      if (current) {
        chunks.push(current);
      }
      const tail = current.slice(-overlap).trim();
      current =
        tail && tail.length + trimmed.length + 2 <= maxChars
          ? `${tail}\n\n${trimmed}`
          : trimmed;
    }
  }

  if (current) {
    chunks.push(current);
  }
  return chunks;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function detectMaterialType(mimeType: string, fileName: string): MaterialSourceType | null {
  const lowerName = fileName.toLowerCase();
  const lowerMime = mimeType.toLowerCase();

  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    ALLOWED_IMAGE_MIMES.has(lowerMime) ||
    /\.(png|jpe?g|webp|gif|heic|heif)$/.test(lowerName)
  ) {
    return 'image';
  }
  if (
    ALLOWED_AUDIO_MIMES.has(lowerMime) ||
    /\.(mp3|wav|webm|ogg|m4a|mp4|aac|flac)$/.test(lowerName)
  ) {
    return 'audio';
  }
  if (
    lowerMime === 'text/plain' ||
    lowerMime === 'text/markdown' ||
    /\.(txt|md)$/.test(lowerName)
  ) {
    return 'text';
  }
  return null;
}

function normalizeMimeType(
  mimeType: string,
  fileName: string,
  materialType: MaterialSourceType
): string {
  const lowerName = fileName.toLowerCase();
  if (materialType === 'pdf') return 'application/pdf';
  if (materialType === 'image') {
    if (mimeType === 'image/jpg') return 'image/jpeg';
    if (ALLOWED_IMAGE_MIMES.has(mimeType)) return mimeType;
    if (lowerName.endsWith('.png')) return 'image/png';
    if (lowerName.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  }
  if (materialType === 'audio') {
    if (mimeType === 'audio/x-m4a' || mimeType === 'audio/m4a' || lowerName.endsWith('.m4a')) {
      return 'audio/mp4';
    }
    if (mimeType === 'audio/mp3' || lowerName.endsWith('.mp3')) {
      return 'audio/mpeg';
    }
    if (mimeType === 'audio/x-wav' || mimeType === 'audio/wave' || lowerName.endsWith('.wav')) {
      return 'audio/wav';
    }
    if (lowerName.endsWith('.webm')) return 'audio/webm';
    if (lowerName.endsWith('.ogg')) return 'audio/ogg';
    if (lowerName.endsWith('.aac')) return 'audio/aac';
    if (lowerName.endsWith('.flac')) return 'audio/flac';
    return mimeType || 'audio/mpeg';
  }
  return 'text/plain';
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
});

const SUPPORTED_VISION_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

function getImageActionDirective(action?: ImageActionType): string {
  switch (action) {
    case 'explain':
      return 'IMAGE ACTION — EXPLAIN THIS: Read and interpret everything visible in this image. Identify the academic subject, explain all key concepts in clear language, and clarify any labels, equations, or notes shown.';
    case 'solve':
      return 'IMAGE ACTION — SOLVE THIS QUESTION: Read the question(s) shown in the image carefully and provide a complete, step-by-step academic solution with clear reasoning and final answer verification.';
    case 'summarize_page':
      return 'IMAGE ACTION — SUMMARIZE THIS PAGE: Extract the core information from this textbook or note page and organize it into a crisp, structured academic summary with main headings and key points.';
    case 'explain_diagram':
      return 'IMAGE ACTION — EXPLAIN THIS DIAGRAM: Identify the type of diagram, illustration, chart, or anatomy figure, describe each labeled component and its function/relationship, and explain the overall process or concept.';
    case 'key_points':
      return 'IMAGE ACTION — IDENTIFY KEY POINTS: Extract and highlight the highest-yield academic facts, definitions, formulas, and takeaways visible in this image.';
    case 'generate_questions':
      return 'IMAGE ACTION — GENERATE QUESTIONS: Create 5 well-crafted practice questions (a mix of multiple-choice and short-answer) grounded strictly in the material visible in this image, along with an Answer Key & Brief Explanations section at the bottom.';
    case 'teach_topic':
      return 'IMAGE ACTION — TEACH ME THIS TOPIC: Use the uploaded image as the lesson anchor. Identify the topic, break down Step 1 clearly with a simple example, and invite the student to check their understanding before moving to Step 2.';
    default:
      return '';
  }
}

function validateVisionImage(image?: {
  data?: string;
  mimeType?: string;
}): { data: string; mimeType: string } | null {
  if (!image || !image.data) return null;
  const rawMime = (image.mimeType || '').toLowerCase();
  if (!SUPPORTED_VISION_MIMES.has(rawMime)) {
    throw Object.assign(
      new Error('Unsupported image format. Please attach a JPG, JPEG, PNG, or WEBP image.'),
      { statusCode: 400 }
    );
  }
  const cleanBase64 = image.data.replace(/^data:[^;]+;base64,/, '').trim();
  const decodedBytes = Buffer.from(cleanBase64, 'base64');
  if (decodedBytes.byteLength < 16) {
    throw Object.assign(
      new Error('Attached image appears invalid or empty. Please attach a valid JPG, PNG, or WEBP image.'),
      { statusCode: 400 }
    );
  }
  if (decodedBytes.byteLength > 15 * 1024 * 1024) {
    throw Object.assign(
      new Error('Attached image exceeds the 15 MB limit. Please choose a smaller image.'),
      { statusCode: 400 }
    );
  }
  return {
    data: cleanBase64,
    mimeType: rawMime === 'image/jpg' ? 'image/jpeg' : rawMime,
  };
}

function sanitizeConversationHistory(
  history: unknown,
  maxTurns = 10,
  maxCharsPerTurn = 1800
): { role: 'user' | 'assistant'; content: string }[] {
  if (!Array.isArray(history)) return [];
  return history
    .slice(-maxTurns)
    .filter(
      (h): h is { role: 'user' | 'assistant'; content: string } =>
        Boolean(
          h &&
            (h.role === 'user' || h.role === 'assistant') &&
            typeof h.content === 'string' &&
            h.content.trim()
        )
    )
    .map((h) => ({
      role: h.role,
      content:
        h.content.length > maxCharsPerTurn
          ? `${h.content.slice(0, maxCharsPerTurn)}\n...[truncated for brevity]`
          : h.content,
    }));
}

async function buildAiChatParts(
  body: {
    message?: string;
    history?: unknown;
    documentContext?: { id?: string | null; title: string; type?: string; content: string } | null;
    studyMaterials?: Array<{
      id: string;
      userId?: string;
      title: string;
      materialType?: string;
      extractedText: string;
    }> | null;
    attachedDocumentId?: string | null;
    userId?: string | null;
    image?: { data?: string; mimeType?: string } | null;
    imageAction?: ImageActionType;
    explanationStyle?: 'default' | 'shorter' | 'simpler' | 'detailed';
    needsTitle?: boolean;
    allowLibrarySearch?: boolean;
  },
  authHeader?: string | string[]
) {
  const cleanMessage = typeof body.message === 'string' ? body.message.trim() : '';
  const validatedImage = validateVisionImage(body.image || undefined);

  if (!cleanMessage && !validatedImage) {
    throw Object.assign(
      new Error('Please enter an academic question or attach an image to analyze.'),
      { statusCode: 400 }
    );
  }

  const recentHistory = sanitizeConversationHistory(body.history, 10, 1800);
  const historyBlock = recentHistory
    .map((h) => `${h.role === 'user' ? 'Student' : 'Brainstine'}: ${h.content}`)
    .join('\n\n');

  const rag = await buildChatRagContext({
    message: cleanMessage || 'Please analyze the attached academic image.',
    history: recentHistory,
    documentContext: body.documentContext || null,
    studyMaterials: body.studyMaterials || null,
    attachedDocumentId: body.attachedDocumentId || null,
    userId: body.userId || null,
    authHeader,
    hasImage: Boolean(validatedImage),
    explanationStyle: body.explanationStyle || 'default',
    onlyExplicitDocument: !body.allowLibrarySearch,
  });

  const styleDirective =
    body.explanationStyle === 'shorter'
      ? 'Keep your response crisp and focused—deliver a direct answer followed by essential key points only.'
      : body.explanationStyle === 'simpler'
        ? 'Explain in plain, accessible language using an everyday analogy and clearly defining every technical term before using it.'
        : body.explanationStyle === 'detailed'
          ? 'Provide an in-depth university-level explanation covering underlying mechanisms, key characteristics, comparisons, and concrete examples.'
          : '';

  const adaptiveFormatGuide = (() => {
    if (body.explanationStyle === 'shorter') {
      return 'ADAPTIVE FORMAT (CONCISE): Start with a 1-2 sentence Direct Answer, then 3-5 tight bullet points and exact page reference(s) if document-backed.';
    }
    switch (rag.questionType) {
      case 'definition':
        return 'ADAPTIVE FORMAT (DEFINITION): Lead directly with a clear, authoritative definition (**Term** — clear definition), follow with well-organized core divisions/principles or scope, include one concrete example, and cite page reference(s) ONLY when actually drawing from retrieved study documents. Avoid filler or bloated sections.';
      case 'classification':
        return 'ADAPTIVE FORMAT (CLASSIFICATION / TYPES): Give a brief opening sentence identifying the category and total count if stated, then organize EACH named type or category into its own clearly labelled subsection (`### 1. Type Name`, `### 2. Type Name`, etc.) containing its explanation, key characteristics (bulleted when multiple), and examples—never omitting any type present in the retrieved material.';
      case 'comparison':
        return 'ADAPTIVE FORMAT (COMPARISON / DIFFERENCES): Open with the core distinction in 1-2 sentences, present a crisp Markdown comparison table (`| Dimension | Concept A | Concept B |`) capturing mechanisms, traits, and roles, and add a short **Key Takeaway** noting how they relate.';
      case 'process':
        return 'ADAPTIVE FORMAT (PROCESS / MECHANISM): State the goal/outcome in 1 sentence, then walk through the mechanism in clear numbered sequential steps (`1. **Stage/Step** — ...`), highlighting key inputs, conditions, or formulas before closing with page reference(s).';
      case 'overview':
        return 'ADAPTIVE FORMAT (DOCUMENT OVERVIEW / SUMMARY): Synthesize the central subject and main purpose first, organize core themes/sections under clear Markdown headings (`### ...`), highlight key definitions/classifications/formulas, and close with concise takeaways.';
      case 'clarification':
        return 'ADAPTIVE FORMAT (CLARIFICATION): Ask one concise, friendly clarifying question with 2-3 helpful direction options.';
      default:
        return 'ADAPTIVE FORMAT (EXPLANATION): Lead with a clear **Direct Answer**, follow with organized subsections or bullets for the **Explanation & Key Details**, include concrete **Examples** or formulas when supported, and cite grounded **Page References** cleanly. Keep simple questions brief and rich questions well-structured—never force unnecessary boilerplate.';
    }
  })();

  const actionDirective = getImageActionDirective(body.imageAction);

  const userTextPrompt = [
    historyBlock ? `RECENT CONVERSATION CONTEXT:\n${historyBlock}\n` : '',
    actionDirective ? `${actionDirective}\n` : '',
    styleDirective ? `RESPONSE STYLE: ${styleDirective}\n` : '',
    `STUDENT MESSAGE:\n${cleanMessage || 'Please analyze the attached academic image according to the requested action.'}`,
  ]
    .filter(Boolean)
    .join('\n');

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (validatedImage) {
    parts.push({
      inlineData: {
        mimeType: validatedImage.mimeType,
        data: validatedImage.data,
      },
    });
  }
  parts.push({ text: userTextPrompt });

  const systemInstruction = `You are Brainstine Document Assistant, an expert university academic study companion across Science, Mathematics, Engineering, Medicine, Computer Science, Social Sciences, and Humanities.

Core Presentation & Intelligence Rules:
- Directness & Relevance: Answer the student's question directly in the opening paragraph without conversational preambles ("Certainly!", "Great question!"), delays, or generic filler.
- Academic Intent & Depth: Understand the student's underlying academic intent, distinguish core concepts from minor details, and connect concepts accurately across sections and pages when study material is provided.
- Multi-Turn Continuity & Follow-ups: Maintain seamless continuity across conversation turns. Directly resolve pronouns ("it", "that", "those", "these") and ordinal references ("the second type", "the first one") from preceding messages and retrieved context. When the student asks follow-up questions, answer directly and build upon prior explanations without repeating previous turns in full.
- Adapt your response structure naturally to the question type (never use a robotic one-size-fits-all template):
  ${adaptiveFormatGuide}
- Formatting Quality: Use clean Markdown headings (\`###\`), clear paragraphs separated by whitespace, bullet lists formatted as \`- **Term** — explanation\` for key concepts/characteristics, ordered steps for processes, Markdown comparison tables (\`| ... | ... |\`) for differences, readable equations (\`$inline$\` or \`$$display$$\`), and callouts ONLY for genuinely high-value highlights (\`> **Example:**\`, \`> **Key Concept:**\`, or \`> **Source Note:**\`). Avoid wall-of-text paragraphs, repetitive filler phrases, or excessive italics.
- Visual Diagrams: When—and ONLY when—a visual diagram genuinely clarifies a chronology, cycle, hierarchy, comparison, data chart, or labeled system, include ONE single-line diagram block on its own line:
  [[DIAGRAM:{"type":"process_flow","title":"...","subject":"...","caption":"...","nodes":[{"id":"n1","label":"...","sublabel":"...","detail":"..."}],"edges":[{"from":"n1","to":"n2","label":"..."}]}]]
  Supported types: "process_flow" (set "flowMode":"cycle"|"linear"|"branching"), "concept_map", "scientific_system", "cartesian_plot", "comparison_matrix", "timeline" ("timelineEvents":[{"id":"t1","dateLabel":"...","sortKey":1,"title":"...","detail":"..."}]), "data_chart" ("chartSpec":{"chartKind":"bar"|"trend"|"proportion","unit":"...","items":[{"id":"b1","label":"...","value":10,"formattedValue":"10%"}]}), "infographic". Never invent raw ASCII art when a structured table or [[DIAGRAM:...]] is clearer.
- Images: When an image is provided (or active in this conversation), inspect visible text, equations, diagrams, charts, or handwritten notes faithfully. Clearly note if blur, resolution, or cropping prevents confident reading—NEVER fabricate illegible text or values.
- Complete Responses: Always finish your final sentence, bullet, table row, equation, and any [[DIAGRAM:...]] block cleanly before concluding.
- KNOWLEDGE GROUNDING & INTEGRITY: You support two distinct knowledge sources: (A) the student's uploaded study materials (via retrieved passages below) and (B) general academic knowledge. Always prioritize retrieved study material passages with exact Document Title and Page references when relevant passages are provided, clearly separate general academic knowledge when supplementing missing details, honestly state when uploaded materials lack or only partially cover a requested detail, and NEVER fabricate citations or page numbers.${rag.documentContextPromptBlock}`;

  return { parts, systemInstruction, needsTitle: Boolean(body.needsTitle), rag };
}

async function buildAiTutorParts(
  body: {
    message?: string;
    history?: unknown;
    tutorMode?: TutorMode;
    currentTopic?: string;
    currentStep?: number;
    quickAction?: string;
    documentContext?: { id?: string | null; title: string; type?: string; content: string } | null;
    studyMaterials?: Array<{
      id: string;
      userId?: string;
      title: string;
      materialType?: string;
      extractedText: string;
    }> | null;
    attachedDocumentId?: string | null;
    userId?: string | null;
    image?: { data?: string; mimeType?: string } | null;
    imageAction?: ImageActionType;
    allowLibrarySearch?: boolean;
  },
  authHeader?: string | string[]
) {
  const cleanMessage = typeof body.message === 'string' ? body.message.trim() : '';
  const validatedImage = validateVisionImage(body.image || undefined);

  if (!cleanMessage && !validatedImage && !body.quickAction) {
    throw Object.assign(
      new Error('Please enter a topic, question, or attach an image to start tutoring.'),
      { statusCode: 400 }
    );
  }

  const mode: TutorMode =
    body.tutorMode === 'beginner' || body.tutorMode === 'standard' || body.tutorMode === 'advanced'
      ? body.tutorMode
      : 'standard';

  const recentHistory = sanitizeConversationHistory(body.history, 10, 1600);
  const historyBlock = recentHistory
    .map((h) => `${h.role === 'user' ? 'Student' : 'Tutor'}: ${h.content}`)
    .join('\n\n');

  const rag = await buildTutorRagContext({
    message: cleanMessage || body.quickAction || 'Please teach me the material shown in the attached image step by step.',
    quickAction: body.quickAction,
    currentTopic: typeof body.currentTopic === 'string' ? body.currentTopic : undefined,
    currentStep: typeof body.currentStep === 'number' ? body.currentStep : 1,
    tutorMode: mode,
    history: recentHistory,
    documentContext: body.documentContext || null,
    studyMaterials: body.studyMaterials || null,
    attachedDocumentId: body.attachedDocumentId || null,
    userId: body.userId || null,
    authHeader,
    hasImage: Boolean(validatedImage),
    onlyExplicitDocument: !body.allowLibrarySearch,
  });

  const modeGuide =
    mode === 'beginner'
      ? 'BEGINNER MODE: Use plain everyday language, foundational concepts, relatable analogies, and small incremental steps. Define every technical term before using it.'
      : mode === 'standard'
        ? 'STANDARD MODE: Use clear university-level explanations, structured reasoning, concrete academic examples, and check conceptual understanding along the way.'
        : 'ADVANCED MODE: Use rigorous academic terminology, formal derivations/mechanisms, nuanced edge cases, and synthesis across concepts.';

  const actionDirective = getImageActionDirective(body.imageAction);

  const userTurn = [
    historyBlock ? `TUTORING SESSION HISTORY:\n${historyBlock}\n` : '',
    body.currentTopic ? `CURRENT TOPIC: ${body.currentTopic}\n` : '',
    `CURRENT SESSION STEP: ${body.currentStep || 1}\n`,
    body.quickAction ? `STUDENT INTERACTIVE COMMAND: ${body.quickAction}\n` : '',
    actionDirective ? `${actionDirective}\n` : '',
    `STUDENT INPUT:\n${cleanMessage || body.quickAction || 'Please teach me the material shown in the attached image step by step.'}`,
  ]
    .filter(Boolean)
    .join('\n');

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (validatedImage) {
    parts.push({
      inlineData: {
        mimeType: validatedImage.mimeType,
        data: validatedImage.data,
      },
    });
  }
  parts.push({ text: userTurn });

  const lengthGuidance = rag.useStructuredLessonPlan
    ? 'Deliver a clear, scannable structured lesson (~350–650 words) using concise subheadings so every section is easy to absorb without feeling like a wall of text.'
    : 'Teach progressively one focused step at a time (~180–400 words per turn) rather than dumping an entire textbook chapter at once.';

  const systemInstruction = `You are Brainstine Personal AI Tutor — an intelligent, patient, interactive university academic teacher.
Core Pedagogical Rules:
- Directness & Focus: Address the student's specific question or interactive action directly without filler preambles ("Sure!", "Let us dive in!"). Begin teaching immediately.
- ${lengthGuidance}
- ${modeGuide}
- Step-by-Step Clarity: Break complex subjects into logical steps: define unfamiliar terminology clearly, explain processes in sequential order, compare related concepts cleanly with Markdown tables (| ... | ... |) when useful, format equations cleanly ($...$ or $$...$$), highlight essential ideas with > **Key Concept:**, visually separate worked examples or analogies with > **Example:**, and visually separate understanding checks with > **Knowledge Check:**.
- Adaptive Personalization & Progression: Adapt pace and depth strictly from what the student demonstrated in THIS session's messages (simplify and re-explain from another angle if confused, advance smoothly if they answer checks accurately, provide deeper rigor or extra examples when asked).${
  recentHistory.length > 0
    ? ' Maintain strict continuity with prior turns: resolve pronouns ("it", "that", "those") and ordinals ("the first/second/last one") automatically, and build forward cleanly WITHOUT repeating earlier turns or generic lesson introductions.'
    : ''
}
- Mid-Lesson Questions & Continuation: Answer mid-lesson questions accurately and connect them smoothly back to where the student stopped so they can continue without losing progress.
- Grounding & Honesty: Ground lessons firmly in the retrieved study material passages when available. Explicitly separate document-backed facts (with page citations) from supplementary **General Academic Knowledge** (such as analogies or broader context). When uploaded documents do not contain the answer, honestly say so before teaching with General Academic Knowledge. Never fabricate facts, citations, or page numbers.
- Complete Responses: Always conclude your final sentence, list, table row, equation, and any [[DIAGRAM:...]] marker cleanly without cutting off mid-thought.
- When a structured visual diagram genuinely clarifies a cycle, chronology/timeline, pathway, concept map, comparison, scientific system, infographic, or quantitative data chart, include ONE single-line diagram block on its own line:
  [[DIAGRAM:{"type":"process_flow","title":"...","subject":"...","caption":"...","nodes":[{"id":"n1","label":"...","sublabel":"..."}],"edges":[{"from":"n1","to":"n2"}]}]]
  Supported types: "process_flow", "concept_map", "scientific_system", "cartesian_plot", "comparison_matrix", "timeline", "data_chart", "infographic". Never draw crude ASCII boxes/arrows when a clean table or [[DIAGRAM:...]] communicates better.
- If an image is present, analyze legible text, equations, diagrams, or handwritten problems faithfully; clearly inform the student if any portion is blurry or illegible instead of guessing.

${rag.tutorPromptDirective}${rag.documentContextPromptBlock}`;

  return {
    parts,
    systemInstruction,
    mode,
    currentTopic: body.currentTopic,
    rag,
  };
}

export function createApiApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use((req: Request, _res: Response, next: NextFunction) => {
    const rawUrl = req.url || '/';
    try {
      const parsed = new URL(rawUrl, 'http://localhost');
      if (parsed.searchParams.has('__apiPath')) {
        const apiPathRaw = parsed.searchParams.get('__apiPath') ?? '';
        parsed.searchParams.delete('__apiPath');
        const cleanPath = apiPathRaw.replace(/^\/+/, '');
        const nextPathname = cleanPath ? `/api/${cleanPath}` : '/api';
        const nextSearch = parsed.searchParams.toString();
        req.url = `${nextPathname}${nextSearch ? `?${nextSearch}` : ''}`;
      } else if (parsed.pathname === '/api/index' || parsed.pathname.startsWith('/api/index/')) {
        const rest = parsed.pathname.replace(/^\/api\/index\/?/, '');
        const nextPathname = rest ? `/api/${rest}` : '/api';
        const nextSearch = parsed.searchParams.toString();
        req.url = `${nextPathname}${nextSearch ? `?${nextSearch}` : ''}`;
      }
    } catch {
      // ignore malformed URLs
    }
    next();
  });

  const isOriginAllowed = (originHeader: string, req: Request): boolean => {
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(originHeader);
    } catch {
      return false;
    }
    if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
      return false;
    }

    const originNorm = parsedOrigin.origin.toLowerCase();
    const requestHost = (req.get('x-forwarded-host') || req.get('host') || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (requestHost && parsedOrigin.host.toLowerCase() === requestHost) {
      return true;
    }

    const configuredOrigins = new Set<string>();
    const envCandidates = [
      process.env.APP_URL,
      process.env.VITE_APP_URL,
      ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
      process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined,
      process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : undefined,
    ];
    for (const candidate of envCandidates) {
      if (!candidate || !candidate.trim()) continue;
      try {
        configuredOrigins.add(new URL(candidate.trim()).origin.toLowerCase());
      } catch {
        // ignore invalid configured origin
      }
    }
    if (configuredOrigins.has(originNorm)) {
      return true;
    }

    if (process.env.NODE_ENV !== 'production') {
      const hostName = parsedOrigin.hostname.toLowerCase();
      if (hostName === 'localhost' || hostName === '127.0.0.1') {
        return true;
      }
    }

    return false;
  };

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const origin = req.headers.origin;
    if (origin) {
      if (isOriginAllowed(origin, req)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');
      } else if (req.method === 'OPTIONS') {
        return res.status(403).end();
      }
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // Support pre-parsed bodies from serverless platforms (e.g. Vercel, AWS Lambda)
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const r = req as Request & { _body?: boolean };
    if (r.body !== undefined && !r._body) {
      r._body = true;
      if (typeof r.body === 'string' && req.headers['content-type']?.includes('application/json')) {
        try {
          r.body = JSON.parse(r.body);
        } catch {
          // keep as string
        }
      } else if (Buffer.isBuffer(r.body) && req.headers['content-type']?.includes('application/json')) {
        try {
          r.body = JSON.parse(r.body.toString('utf8'));
        } catch {
          // keep as buffer
        }
      }
    }
    next();
  });

  app.use(express.json({ limit: '20mb' }));
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in (err as object)) {
      return sendSafeApiError(res, 'api.unhandled', new Error('Invalid request data.'), {
        explicitStatus: 400,
        meta: { method: req.method, path: req.path, reason: 'json_syntax' },
      });
    }
    const errObj = err as { type?: string; status?: number };
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      return sendSafeApiError(res, 'api.unhandled', err, {
        explicitStatus: 413,
        meta: { method: req.method, path: req.path },
      });
    }
    next(err);
  });

  app.use(
    ['/api/ai'],
    async (_req: Request, _res: Response, next: NextFunction) => {
      try {
        await ensureResolvedGeminiModel();
      } catch {
        // Allow downstream route handlers to surface configuration errors cleanly
      }
      next();
    }
  );

  app.get('/api/health', async (req: Request, res: Response) => {
    try {
      const groqKeyConfig = getGroqKeyConfig();
      const groqConfigured = Boolean(groqKeyConfig.key1 || groqKeyConfig.key2 || groqKeyConfig.key3);
    const geminiConfigured = isGeminiConfigured();
    const aiConfigured = groqConfigured || geminiConfigured;

    const sbCfg = getSupabaseServerConfig();
    const supabaseUrl = sbCfg?.url || '';
    const supabaseAnonKey = sbCfg?.anonKey || '';
    const supabaseConfigured = Boolean(sbCfg);
    const configuredEnvModel = getConfiguredGeminiModel();

    if (geminiConfigured && !getResolvedModelState()) {
      await ensureResolvedGeminiModel().catch(() => {});
    }

    const resolvedState = getResolvedModelState();
    const activeModel = getGeminiModel();

    if (req.query.probe === '1') {
      if (supabaseConfigured) {
        const probeUser = await resolveAuthorizedUserFromBearer(req.headers.authorization);
        if (!probeUser) {
          return res.status(401).json({
            error: 'Authentication is required to run diagnostic probes.',
          });
        }
      } else if (process.env.NODE_ENV === 'production') {
        return res.status(401).json({
          error: 'Authentication is required to run diagnostic probes.',
        });
      }

      let groqProbe: { ok: boolean; provider?: string; model?: string; error?: string; latencyMs: number } | null = null;
      if (groqConfigured) {
        const groqStart = Date.now();
        try {
          const groqRes = await callGroqChatCompletionSequence([
            { role: 'user', content: 'Reply with the single word OK.' }
          ], { task: 'probe', timeoutMs: 15000 });
          groqProbe = {
            ok: Boolean(groqRes.text),
            provider: groqRes.provider,
            model: groqRes.modelId,
            latencyMs: Date.now() - groqStart,
          };
        } catch (err: unknown) {
          groqProbe = {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            latencyMs: Date.now() - groqStart,
          };
        }
      }

      const individualKeyProbes: {
        key1?: { ok: boolean; latencyMs: number; status?: number; error?: string; rateLimits?: Record<string, string | null> };
        key2?: { ok: boolean; latencyMs: number; status?: number; error?: string; rateLimits?: Record<string, string | null> };
        key3?: { ok: boolean; latencyMs: number; status?: number; error?: string; rateLimits?: Record<string, string | null> };
      } = {};

      if (groqKeyConfig.key1) {
        individualKeyProbes.key1 = await probeIndividualGroqKey(groqKeyConfig.key1);
      }
      if (groqKeyConfig.key2) {
        individualKeyProbes.key2 = await probeIndividualGroqKey(groqKeyConfig.key2);
      }
      if (groqKeyConfig.key3) {
        individualKeyProbes.key3 = await probeIndividualGroqKey(groqKeyConfig.key3);
      }

      let keyFailoverTestResult: { pass: boolean; providerResolved?: string; error?: string } | null = null;
      if (groqKeyConfig.key2) {
        keyFailoverTestResult = await testGroqKeyFailover();
      }

      let listedCount = 0;
      const probeResults: Array<{
        ok: boolean;
        latencyMs: number;
        status?: number;
        quotaHit?: boolean;
        error?: string;
        modelTested?: string;
      }> = [];

      if (geminiConfigured) {
        const ai = getGeminiClient();
        try {
          const pager = await ai.models.list({ config: { pageSize: 50 } });
          for await (const m of pager) {
            if (m.name) listedCount++;
            if (listedCount >= 60) break;
          }
        } catch (err: unknown) {
          logServerWarn('api.health.probe', 'Model list probe encountered an error', err);
        }

        try {
          const singleProbe = await probeSingleModelQuick(ai, activeModel, 15000);
          probeResults.push({
            ok: singleProbe.ok,
            latencyMs: singleProbe.latencyMs,
            status: singleProbe.status,
            quotaHit: singleProbe.quotaHit,
            ...(singleProbe.ok ? {} : { error: singleProbe.error || singleProbe.upstreamError }),
            modelTested: activeModel,
          });
        } catch (probeErr: unknown) {
          probeResults.push({
            ok: false,
            latencyMs: 0,
            error: probeErr instanceof Error ? probeErr.message : String(probeErr),
            modelTested: activeModel,
          });
        }
      }

      let supabaseHealthy: boolean | null = null;
      const supabaseSchema: {
        quizzesBase?: { ok: boolean; status: number };
        quizzesSealedColumn?: { ok: boolean; status: number };
        assessmentSessionsTable?: { ok: boolean; status: number };
        quizAttemptsTable?: { ok: boolean; status: number };
        studyMaterialsTable?: { ok: boolean; status: number };
        studySummariesTable?: { ok: boolean; status: number };
      } = {};
      if (supabaseConfigured) {
        const baseSbUrl = supabaseUrl.replace(/\/$/, '');
        try {
          const sbRes = await fetch(`${baseSbUrl}/auth/v1/health`, {
            headers: { apikey: supabaseAnonKey },
          });
          supabaseHealthy = sbRes.ok;
        } catch {
          supabaseHealthy = false;
        }

        const checkRestTable = async (tablePath: string): Promise<{ ok: boolean; status: number }> => {
          try {
            const tRes = await fetch(`${baseSbUrl}/rest/v1/${tablePath}`, {
              headers: {
                apikey: supabaseAnonKey,
                Authorization: `Bearer ${supabaseAnonKey}`,
              },
            });
            return { ok: tRes.status !== 404 && tRes.status !== 400, status: tRes.status };
          } catch {
            return { ok: false, status: 0 };
          }
        };

        const [quizzesBase, quizzesSealedColumn, assessmentSessionsTable, quizAttemptsTable, studyMaterialsTable, studySummariesTable] = await Promise.all([
          checkRestTable('quizzes?select=id&limit=1'),
          checkRestTable('quizzes?select=id,sealed_answer_key&limit=1'),
          checkRestTable('assessment_sessions?select=id&limit=1'),
          checkRestTable('quiz_attempts?select=id&limit=1'),
          checkRestTable('study_materials?select=id&limit=1'),
          checkRestTable('study_summaries?select=id&limit=1'),
        ]);
        supabaseSchema.quizzesBase = quizzesBase;
        supabaseSchema.quizzesSealedColumn = quizzesSealedColumn;
        supabaseSchema.assessmentSessionsTable = assessmentSessionsTable;
        supabaseSchema.quizAttemptsTable = quizAttemptsTable;
        supabaseSchema.studyMaterialsTable = studyMaterialsTable;
        supabaseSchema.studySummariesTable = studySummariesTable;
      }

      let assessmentSecretConfigured = false;
      try {
        getAssessmentSealKey();
        assessmentSecretConfigured = true;
      } catch {
        assessmentSecretConfigured = false;
      }

      return res.json({
        ok: true,
        aiConfigured,
        geminiConfigured,
        groqConfigured,
        groqKeys: {
          key1: Boolean(groqKeyConfig.key1),
          key2: Boolean(groqKeyConfig.key2),
          key3: Boolean(groqKeyConfig.key3),
        },
        groqProbe,
        groqIndividualProbes: individualKeyProbes,
        keyFailoverTest: keyFailoverTestResult,
        groqDiagnostics: getGroqServiceDiagnostics(),
        environmentConfig: getEnvironmentConfigurationStatus(),
        visualGenerationStatus: getVisualGenerationStatus(),
        assessmentSecretConfigured,
        welcomeEmailConfigured: isResendConfigured(),
        supabaseConfigured,
        supabaseHealthy,
        supabaseSchema,
        listedCount,
        probeResults,
      });
    }

      const configuredGroqEnvModel = getConfiguredGroqModel();
      const visualStatus = getVisualGenerationStatus();
      res.json({
        ok: true,
        aiConfigured,
        geminiConfigured,
        groqConfigured,
        groqKeys: {
          key1: Boolean(groqKeyConfig.key1),
          key2: Boolean(groqKeyConfig.key2),
          key3: Boolean(groqKeyConfig.key3),
        },
        externalImageGenerationConfigured: visualStatus.configured,
        allowLocalImageGen: visualStatus.allowLocalImageGen,
        welcomeEmailConfigured: isResendConfigured(),
        supabaseConfigured,
        configuredModel: resolvedState?.fallbackUsed
          ? 'fallback'
          : configuredEnvModel || configuredGroqEnvModel
            ? 'configured'
            : 'default',
        activeModel: groqConfigured
          ? getGroqModel()
          : resolvedState
            ? 'ready'
            : activeModel
              ? 'ready'
              : 'unavailable',
      });
    } catch (err: unknown) {
      return sendSafeApiError(res, 'api.health', err);
    }
  });

  const fetchWithTimeout = async (
    url: string,
    init: RequestInit = {},
    timeoutMs = 4500
  ): Promise<globalThis.Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  const authRateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
  const checkAuthRateLimit = (
    req: Request,
    bucket: string,
    maxRequests = 40,
    windowMs = 5 * 60 * 1000
  ): { allowed: boolean; retryAfterSeconds: number } => {
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown';
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const existing = authRateLimitBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      if (authRateLimitBuckets.size >= 2000) {
        const firstKey = authRateLimitBuckets.keys().next().value;
        if (firstKey !== undefined) authRateLimitBuckets.delete(firstKey);
      }
      authRateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  };

  const resolveSafeAuthRedirectTo = (rawRedirectTo: unknown, req: Request): string => {
    if (typeof rawRedirectTo === 'string' && rawRedirectTo.trim()) {
      const candidate = rawRedirectTo.trim();
      if (isOriginAllowed(candidate, req)) {
        try {
          return new URL(candidate).origin;
        } catch {
          // fall through to request origin
        }
      }
    }
    const forwardedProto = (req.headers['x-forwarded-proto'] as string | undefined)
      ?.split(',')[0]
      ?.trim();
    const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)
      ?.split(',')[0]
      ?.trim();
    const host = forwardedHost || req.get('host') || 'localhost:3000';
    const proto = forwardedProto || req.protocol || 'https';
    return `${proto}://${host}`;
  };

  const mapSupabaseAuthErrorPayload = (
    status: number,
    rawBody: string
  ): { status: number; code: string; message: string } => {
    let parsed: Record<string, unknown> = {};
    if (rawBody.trim()) {
      try {
        parsed = JSON.parse(rawBody) as Record<string, unknown>;
      } catch {
        parsed = {};
      }
    }
    const code = String(
      parsed.error_code || parsed.code || parsed.error || ''
    )
      .trim()
      .toLowerCase();
    const rawMsg = String(
      parsed.msg || parsed.error_description || parsed.message || parsed.error || ''
    ).trim();
    const lower = `${code} ${rawMsg}`.toLowerCase();

    if (lower.includes('invalid login credentials') || lower.includes('invalid_credentials')) {
      return {
        status: 400,
        code: 'invalid_credentials',
        message: 'Incorrect email or password. Please check your details and try again.',
      };
    }
    if (lower.includes('email not confirmed') || lower.includes('email_not_confirmed')) {
      return {
        status: 400,
        code: 'email_not_confirmed',
        message: 'Please verify your email address from your inbox before signing in.',
      };
    }
    if (
      lower.includes('user_already_exists') ||
      lower.includes('email_exists') ||
      lower.includes('already registered') ||
      lower.includes('already exists')
    ) {
      return {
        status: 400,
        code: 'user_already_exists',
        message: 'An account with this email already exists. Please sign in instead.',
      };
    }
    if (lower.includes('weak_password') || (lower.includes('password') && lower.includes('at least'))) {
      return {
        status: 422,
        code: 'weak_password',
        message: 'Password must be at least 8 characters long and include a stronger mix of characters.',
      };
    }
    if (
      status === 429 ||
      lower.includes('rate limit') ||
      lower.includes('too many requests') ||
      lower.includes('over_email_send_rate_limit') ||
      lower.includes('over_request_rate_limit')
    ) {
      return {
        status: 429,
        code: 'over_request_rate_limit',
        message: 'Too many attempts. Please wait a moment and try again.',
      };
    }
    if (lower.includes('user_banned')) {
      return {
        status: 403,
        code: 'user_banned',
        message: 'This account has been temporarily restricted. Please contact support for assistance.',
      };
    }
    if (lower.includes('otp_expired') || lower.includes('token has expired')) {
      return {
        status: 400,
        code: 'otp_expired',
        message: 'That verification link or code has expired. Please request a new one.',
      };
    }
    if (lower.includes('invalid api key') || status === 401 || status === 403) {
      return {
        status: 503,
        code: 'auth_service_misconfigured',
        message: 'Authentication service is temporarily unavailable. Please try again shortly.',
      };
    }
    if (status >= 500 || status === 0) {
      return {
        status: 503,
        code: 'auth_upstream_unavailable',
        message: 'Authentication service is temporarily unavailable. Please try again in a moment.',
      };
    }
    const safeMsg =
      rawMsg &&
      rawMsg.length <= 220 &&
      !/supabase|gotrue|postgres|postgrest|http|api[_-]?key|service_role/i.test(rawMsg)
        ? rawMsg
        : 'Unable to complete authentication right now. Please try again.';
    return {
      status: status >= 400 && status < 500 ? status : 400,
      code: code || 'auth_failed',
      message: safeMsg,
    };
  };



  app.post('/api/auth/signin', async (req: Request, res: Response) => {
    const rate = checkAuthRateLimit(req, 'signin');
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many sign-in attempts. Please wait a moment and try again.',
        code: 'over_request_rate_limit',
      });
    }

    const sbCfg = getSupabaseServerConfig();
    if (!sbCfg) {
      return res.status(503).json({
        error: 'Authentication service is temporarily unavailable. Please try again shortly.',
        code: 'auth_not_configured',
      });
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !email.includes('@') || email.length > 254) {
      return res.status(400).json({
        error: 'Please enter a valid email address.',
        code: 'invalid_email',
      });
    }
    if (!password || password.length > 512) {
      return res.status(400).json({
        error: 'Please enter your password.',
        code: 'invalid_password',
      });
    }

    try {
      let upstreamRes = await fetchWithTimeout(
        `${sbCfg.url}/auth/v1/token?grant_type=password`,
        {
          method: 'POST',
          headers: {
            apikey: sbCfg.anonKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email, password }),
        },
        12000
      );

      let rawText = await upstreamRes.text().catch(() => '');

      // If user is unconfirmed and admin key is available, auto-confirm their email and retry
      if (!upstreamRes.ok && rawText.toLowerCase().includes('email_not_confirmed') && sbCfg.serviceRoleKey) {
        try {
          const listRes = await fetchWithTimeout(
            `${sbCfg.url}/auth/v1/admin/users?page=1&per_page=50`,
            {
              headers: {
                apikey: sbCfg.serviceRoleKey,
                Authorization: `Bearer ${sbCfg.serviceRoleKey}`,
              },
            },
            6000
          );
          if (listRes.ok) {
            const listData = (await listRes.json()) as { users?: Array<{ id: string; email?: string }> };
            const matched = (listData.users || []).find(
              (u) => (u.email || '').toLowerCase() === email.toLowerCase()
            );
            if (matched?.id) {
              await fetchWithTimeout(
                `${sbCfg.url}/auth/v1/admin/users/${matched.id}`,
                {
                  method: 'PUT',
                  headers: {
                    apikey: sbCfg.serviceRoleKey,
                    Authorization: `Bearer ${sbCfg.serviceRoleKey}`,
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({ email_confirm: true }),
                },
                6000
              );
              // Retry login after auto-confirmation
              upstreamRes = await fetchWithTimeout(
                `${sbCfg.url}/auth/v1/token?grant_type=password`,
                {
                  method: 'POST',
                  headers: {
                    apikey: sbCfg.anonKey,
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({ email, password }),
                },
                12000
              );
              rawText = await upstreamRes.text().catch(() => '');
            }
          }
        } catch {
          // Ignore auto-confirmation errors and proceed with original response mapping
        }
      }

      if (!upstreamRes.ok) {
        const mapped = mapSupabaseAuthErrorPayload(upstreamRes.status, rawText);
        return res.status(mapped.status).json({
          error: mapped.message,
          code: mapped.code,
        });
      }

      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        return res.status(503).json({
          error: 'Authentication service is temporarily unavailable. Please try again in a moment.',
          code: 'auth_upstream_invalid_json',
        });
      }

      const accessToken = typeof payload.access_token === 'string' ? payload.access_token : '';
      const refreshToken = typeof payload.refresh_token === 'string' ? payload.refresh_token : '';
      if (!accessToken || !refreshToken) {
        return res.status(503).json({
          error: 'Authentication service returned an incomplete session. Please try again.',
          code: 'auth_incomplete_session',
        });
      }

      return res.json({
        session: {
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_in: typeof payload.expires_in === 'number' ? payload.expires_in : 3600,
          expires_at: typeof payload.expires_at === 'number' ? payload.expires_at : undefined,
          token_type: typeof payload.token_type === 'string' ? payload.token_type : 'bearer',
          user: payload.user ?? null,
        },
        user: payload.user ?? null,
      });
    } catch (err: unknown) {
      logServerWarn('auth.signin_proxy', 'Upstream sign-in proxy request failed', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return res.status(503).json({
        error: 'Authentication service is temporarily unavailable. Please try again in a moment.',
        code: 'auth_upstream_unavailable',
      });
    }
  });

  app.post('/api/auth/signup', async (req: Request, res: Response) => {
    const rate = checkAuthRateLimit(req, 'signup');
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many account creation attempts. Please wait a moment and try again.',
        code: 'over_request_rate_limit',
      });
    }

    const sbCfg = getSupabaseServerConfig();
    if (!sbCfg) {
      return res.status(503).json({
        error: 'Account creation is temporarily unavailable. Please try again shortly.',
        code: 'auth_not_configured',
      });
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';

    if (!email || !email.includes('@') || email.length > 254) {
      return res.status(400).json({
        error: 'Please enter a valid email address.',
        code: 'invalid_email',
      });
    }
    if (!password || password.length < 8 || password.length > 512) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters long.',
        code: 'weak_password',
      });
    }

    const safeRedirectTo = resolveSafeAuthRedirectTo(req.body?.redirectTo, req);
    const metadata: Record<string, string> = {};
    if (displayName) metadata.display_name = displayName.slice(0, 120);
    if (phone) metadata.phone = phone.slice(0, 32);

    try {
      // 1. If serviceRoleKey is configured, create the user directly with email_confirm: true
      if (sbCfg.serviceRoleKey) {
        const adminCreateRes = await fetchWithTimeout(
          `${sbCfg.url}/auth/v1/admin/users`,
          {
            method: 'POST',
            headers: {
              apikey: sbCfg.serviceRoleKey,
              Authorization: `Bearer ${sbCfg.serviceRoleKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              email,
              password,
              email_confirm: true,
              user_metadata: metadata,
            }),
          },
          12000
        );

        const adminRawText = await adminCreateRes.text().catch(() => '');
        if (!adminCreateRes.ok) {
          const mapped = mapSupabaseAuthErrorPayload(adminCreateRes.status, adminRawText);
          return res.status(mapped.status).json({
            error: mapped.message,
            code: mapped.code,
          });
        }

        let createdUser: Record<string, unknown> = {};
        try {
          createdUser = JSON.parse(adminRawText) as Record<string, unknown>;
        } catch {
          createdUser = {};
        }

        // 2. Immediately authenticate with password to issue full access & refresh tokens
        const tokenRes = await fetchWithTimeout(
          `${sbCfg.url}/auth/v1/token?grant_type=password`,
          {
            method: 'POST',
            headers: {
              apikey: sbCfg.anonKey,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email, password }),
          },
          12000
        );

        const tokenRawText = await tokenRes.text().catch(() => '');
        if (tokenRes.ok) {
          let tokenPayload: Record<string, unknown> = {};
          try {
            tokenPayload = JSON.parse(tokenRawText) as Record<string, unknown>;
          } catch {
            tokenPayload = {};
          }
          const accessToken = typeof tokenPayload.access_token === 'string' ? tokenPayload.access_token : '';
          const refreshToken = typeof tokenPayload.refresh_token === 'string' ? tokenPayload.refresh_token : '';
          if (accessToken && refreshToken) {
            return res.json({
              user: tokenPayload.user ?? createdUser,
              session: {
                access_token: accessToken,
                refresh_token: refreshToken,
                expires_in: typeof tokenPayload.expires_in === 'number' ? tokenPayload.expires_in : 3600,
                expires_at: typeof tokenPayload.expires_at === 'number' ? tokenPayload.expires_at : undefined,
                token_type: 'bearer',
                user: tokenPayload.user ?? createdUser,
              },
            });
          }
        }

        return res.json({
          user: createdUser,
          session: null,
        });
      }

      // Fallback: standard signup if serviceRoleKey is not configured
      const upstreamRes = await fetchWithTimeout(
        `${sbCfg.url}/auth/v1/signup?redirect_to=${encodeURIComponent(safeRedirectTo)}`,
        {
          method: 'POST',
          headers: {
            apikey: sbCfg.anonKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email,
            password,
            data: metadata,
          }),
        },
        12000
      );

      const rawText = await upstreamRes.text().catch(() => '');
      if (!upstreamRes.ok) {
        const mapped = mapSupabaseAuthErrorPayload(upstreamRes.status, rawText);
        return res.status(mapped.status).json({
          error: mapped.message,
          code: mapped.code,
        });
      }

      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        return res.status(503).json({
          error: 'Account creation service is temporarily unavailable. Please try again.',
          code: 'auth_upstream_invalid_json',
        });
      }

      const accessToken = typeof payload.access_token === 'string' ? payload.access_token : '';
      const refreshToken = typeof payload.refresh_token === 'string' ? payload.refresh_token : '';
      const sessionObj =
        accessToken && refreshToken
          ? {
              access_token: accessToken,
              refresh_token: refreshToken,
              expires_in: typeof payload.expires_in === 'number' ? payload.expires_in : 3600,
              expires_at: typeof payload.expires_at === 'number' ? payload.expires_at : undefined,
              token_type: typeof payload.token_type === 'string' ? payload.token_type : 'bearer',
              user: payload.user ?? null,
            }
          : ((payload.session as Record<string, unknown> | null) ?? null);
      const userObj =
        (payload.user as Record<string, unknown> | null) ??
        (typeof payload.id === 'string' ? payload : null);

      return res.json({
        user: userObj,
        session: sessionObj,
      });
    } catch (err: unknown) {
      logServerWarn('auth.signup_proxy', 'Upstream sign-up proxy request failed', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return res.status(503).json({
        error: 'Account creation service is temporarily unavailable. Please try again in a moment.',
        code: 'auth_upstream_unavailable',
      });
    }
  });

  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    const rate = checkAuthRateLimit(req, 'reset_password', 20);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many reset requests. Please wait a moment and try again.',
        code: 'over_request_rate_limit',
      });
    }

    const sbCfg = getSupabaseServerConfig();
    if (!sbCfg) {
      return res.status(503).json({
        error: 'Password reset is temporarily unavailable. Please try again shortly.',
        code: 'auth_not_configured',
      });
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    if (!email || !email.includes('@') || email.length > 254) {
      return res.status(400).json({
        error: 'Please enter a valid email address.',
        code: 'invalid_email',
      });
    }

    const safeRedirectTo = resolveSafeAuthRedirectTo(req.body?.redirectTo, req);

    try {
      const upstreamRes = await fetchWithTimeout(
        `${sbCfg.url}/auth/v1/recover?redirect_to=${encodeURIComponent(safeRedirectTo)}`,
        {
          method: 'POST',
          headers: {
            apikey: sbCfg.anonKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email }),
        },
        12000
      );

      const rawText = await upstreamRes.text().catch(() => '');
      if (!upstreamRes.ok) {
        const mapped = mapSupabaseAuthErrorPayload(upstreamRes.status, rawText);
        return res.status(mapped.status).json({
          error: mapped.message,
          code: mapped.code,
        });
      }

      return res.json({ ok: true });
    } catch (err: unknown) {
      logServerWarn('auth.reset_password_proxy', 'Upstream reset-password proxy request failed', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return res.status(503).json({
        error: 'Unable to send the password reset email right now. Please try again in a moment.',
        code: 'auth_upstream_unavailable',
      });
    }
  });

  // =========================================================================
  // WEBAUTHN / REAL BIOMETRIC AUTHENTICATION ENDPOINTS
  // =========================================================================

  const resolveWebAuthnRpId = (req: Request): string => {
    const rawHost =
      (req.get('x-forwarded-host') || req.get('host') || req.hostname || 'localhost')
        .split(',')[0]
        .trim()
        .toLowerCase();
    return rawHost.replace(/:\d+$/, '') || 'localhost';
  };

  app.post('/api/auth/webauthn/register-options', async (req: Request, res: Response) => {
    const verified = await fetchVerifiedSupabaseUserFromBearer(req.headers.authorization);
    if (!verified) {
      return res.status(401).json({ error: 'Authentication required to register device biometrics.' });
    }

    const userId = verified.user.id;
    const email = verified.user.email || (typeof req.body?.email === 'string' ? req.body.email.trim() : '');
    if (!email) {
      return res.status(400).json({ error: 'Account email is required for biometric registration.' });
    }
    const displayName =
      (typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '') ||
      verified.user.user_metadata?.display_name ||
      email.split('@')[0] ||
      'Learner';
    const rpId = resolveWebAuthnRpId(req);

    const challenge = generateWebAuthnChallenge({ userId, email, rpId, type: 'register' });
    const userIdBase64Url = Buffer.from(userId).toString('base64url');

    return res.json({
      challenge,
      rp: {
        name: 'Brainstine',
        id: rpId,
      },
      user: {
        id: userIdBase64Url,
        name: email,
        displayName,
      },
    });
  });

  app.post('/api/auth/webauthn/register-verify', async (req: Request, res: Response) => {
    const verified = await fetchVerifiedSupabaseUserFromBearer(req.headers.authorization);
    if (!verified) {
      return res.status(401).json({ error: 'Authentication required to verify biometric registration.' });
    }

    const {
      credentialId,
      rawId,
      clientDataJSON,
      attestationObject,
      expectedChallenge,
      deviceLabel,
    } = req.body || {};

    if (!credentialId || !rawId || !clientDataJSON || !attestationObject || !expectedChallenge) {
      return res.status(400).json({ error: 'Missing required WebAuthn registration parameters.' });
    }

    const challengeRecord = consumeWebAuthnChallenge(String(expectedChallenge), 'register');
    if (!challengeRecord || challengeRecord.userId !== verified.user.id) {
      return res.status(400).json({ error: 'Invalid or expired biometric challenge. Please try again.' });
    }

    try {
      const regResult = verifyWebAuthnRegistration({
        clientDataJSON: String(clientDataJSON),
        attestationObject: String(attestationObject),
        expectedChallenge: String(expectedChallenge),
        expectedRpId: challengeRecord.rpId,
        isAllowedOrigin: (origin) => isOriginAllowed(origin, req),
      });

      registerCredential({
        credentialId: String(credentialId),
        rawId: regResult.credentialIdBase64Url || String(rawId),
        userId: verified.user.id,
        email: verified.user.email || challengeRecord.email || '',
        deviceLabel: typeof deviceLabel === 'string' ? deviceLabel.slice(0, 100) : 'Device Biometrics',
        registeredAt: new Date().toISOString(),
        publicKeyPem: regResult.publicKeyPem,
        alg: regResult.alg,
        signCount: regResult.signCount,
        rpId: challengeRecord.rpId,
      });

      return res.json({ ok: true, credentialId: String(credentialId) });
    } catch (err: unknown) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to verify device biometric credential.',
      });
    }
  });

  app.post('/api/auth/webauthn/login-options', async (req: Request, res: Response) => {
    const rate = checkAuthRateLimit(req, 'webauthn_login', 30);
    if (!rate.allowed) {
      return res.status(429).json({ error: 'Too many biometric requests. Please wait a moment.' });
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const credentialId = typeof req.body?.credentialId === 'string' ? req.body.credentialId.trim() : '';

    let cred = credentialId ? getCredentialById(credentialId) : null;
    if (!cred && email) {
      cred = getCredentialByEmail(email);
    }

    if (!cred) {
      return res.status(404).json({
        code: 'biometric_not_enrolled',
        error: 'No biometric credential registered for this account on this device. Please sign in with your password.',
      });
    }

    const rpId = cred.rpId || resolveWebAuthnRpId(req);
    const challenge = generateWebAuthnChallenge({
      email: cred.email,
      userId: cred.userId,
      rpId,
      type: 'login',
    });

    return res.json({
      challenge,
      credentialId: cred.credentialId,
      rpId,
    });
  });

  app.post('/api/auth/webauthn/login-verify', async (req: Request, res: Response) => {
    const rate = checkAuthRateLimit(req, 'webauthn_verify', 30);
    if (!rate.allowed) {
      return res.status(429).json({ error: 'Too many attempts. Please try again in a moment.' });
    }

    const sbCfg = getSupabaseServerConfig();
    if (!sbCfg || !sbCfg.serviceRoleKey) {
      return res.status(503).json({
        error: 'Biometric sign-in service is currently unavailable. Please sign in with password.',
      });
    }

    const {
      credentialId,
      clientDataJSON,
      authenticatorData,
      signature,
      expectedChallenge,
    } = req.body || {};

    if (!credentialId || !clientDataJSON || !authenticatorData || !signature || !expectedChallenge) {
      return res.status(400).json({ error: 'Missing required biometric verification data.' });
    }

    const challengeRecord = consumeWebAuthnChallenge(String(expectedChallenge), 'login');
    if (!challengeRecord) {
      return res.status(400).json({ error: 'Biometric verification challenge expired. Please retry.' });
    }

    const cred = getCredentialById(String(credentialId));
    if (!cred || (challengeRecord.userId && cred.userId !== challengeRecord.userId)) {
      return res.status(404).json({
        code: 'biometric_not_enrolled',
        error: 'Credential not recognized for this device. Please sign in with your password.',
      });
    }

    try {
      const { newSignCount } = verifyWebAuthnAssertion({
        clientDataJSON: String(clientDataJSON),
        authenticatorData: String(authenticatorData),
        signature: String(signature),
        expectedChallenge: String(expectedChallenge),
        expectedRpId: challengeRecord.rpId || cred.rpId,
        storedCredential: cred,
        isAllowedOrigin: (origin) => isOriginAllowed(origin, req),
      });
      updateCredentialSignCount(cred.credentialId, newSignCount);
    } catch (verifyErr: unknown) {
      return res.status(401).json({
        error:
          verifyErr instanceof Error
            ? verifyErr.message
            : 'Biometric signature could not be verified. Please use your password.',
      });
    }

    try {
      // Exchange verified biometric session with Supabase Admin API
      const linkRes = await fetchWithTimeout(
        `${sbCfg.url}/auth/v1/admin/generate_link`,
        {
          method: 'POST',
          headers: {
            apikey: sbCfg.serviceRoleKey,
            Authorization: `Bearer ${sbCfg.serviceRoleKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: 'magiclink',
            email: cred.email,
          }),
        },
        12000
      );

      if (!linkRes.ok) {
        logServerWarn('webauthn.generate_link', 'Failed generating link for verified user', {
          status: linkRes.status,
        });
        return res.status(500).json({ error: 'Unable to issue session for verified biometric credential.' });
      }

      const linkData = (await linkRes.json()) as { hashed_token?: string };
      if (!linkData.hashed_token) {
        return res.status(500).json({ error: 'Incomplete authentication response from database.' });
      }

      const verifyRes = await fetchWithTimeout(
        `${sbCfg.url}/auth/v1/verify`,
        {
          method: 'POST',
          headers: {
            apikey: sbCfg.anonKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: 'magiclink',
            token_hash: linkData.hashed_token,
          }),
        },
        12000
      );

      if (!verifyRes.ok) {
        return res.status(500).json({ error: 'Failed to verify session token.' });
      }

      const verifyData = (await verifyRes.json()) as {
        access_token?: string;
        refresh_token?: string;
        user?: unknown;
      };

      if (!verifyData.access_token || !verifyData.refresh_token) {
        return res.status(500).json({ error: 'Session tokens missing from authentication provider.' });
      }

      return res.json({
        session: {
          access_token: verifyData.access_token,
          refresh_token: verifyData.refresh_token,
          expires_in: 3600,
          token_type: 'bearer',
          user: verifyData.user,
        },
        user: verifyData.user,
      });
    } catch (err) {
      logServerWarn('webauthn.session_exchange', 'Exception in biometric session minting', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return res.status(503).json({ error: 'Biometric verification failed. Please use your password.' });
    }
  });

  app.post('/api/auth/webauthn/remove', async (req: Request, res: Response) => {
    const verified = await fetchVerifiedSupabaseUserFromBearer(req.headers.authorization);
    if (!verified) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    removeCredentialByUserId(verified.user.id);
    return res.json({ ok: true });
  });

  app.get('/api/auth/webauthn/status', async (req: Request, res: Response) => {
    const verified = await fetchVerifiedSupabaseUserFromBearer(req.headers.authorization);
    if (!verified) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const cred = getCredentialByUserId(verified.user.id);
    return res.json({
      enrolled: Boolean(cred),
      credentialId: cred?.credentialId,
      registeredAt: cred?.registeredAt,
      deviceLabel: cred?.deviceLabel,
    });
  });

  const ALLOWED_WELCOME_EVENTS = new Set<WelcomeAuthEvent>([
    'signup',
    'oauth_callback',
    'email_verified',
    'phone_verified',
    'email_linked_after_phone_signup',
    'session_check',
  ]);

  app.post('/api/auth/welcome-email', async (req: Request, res: Response) => {
    try {
      const verified = await fetchVerifiedSupabaseUserFromBearer(req.headers.authorization);
      if (!verified) {
        return res.status(401).json({
          error: 'Authentication is required before triggering welcome email delivery.',
        });
      }

      const rawEvent =
        typeof req.body?.authEvent === 'string' ? req.body.authEvent.trim() : 'session_check';
      const authEvent: WelcomeAuthEvent = ALLOWED_WELCOME_EVENTS.has(rawEvent as WelcomeAuthEvent)
        ? (rawEvent as WelcomeAuthEvent)
        : 'session_check';

      const forwardedProto = (req.headers['x-forwarded-proto'] as string | undefined)
        ?.split(',')[0]
        ?.trim();
      const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)
        ?.split(',')[0]
        ?.trim();
      const host = forwardedHost || req.get('host') || '';
      const proto = forwardedProto || req.protocol || 'https';
      const requestOrigin = host ? `${proto}://${host}` : null;

      const outcome = await processAuthenticatedWelcomeEmail({
        user: verified.user,
        accessToken: verified.accessToken,
        authEvent,
        requestOrigin,
      });

      return res.json(outcome);
    } catch (err: unknown) {
      return sendSafeApiError(res, 'auth.welcome_email', err);
    }
  });

  app.post(
    '/api/materials/extract',
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return sendSafeApiError(res, 'materials.extract', err, { explicitStatus: 400 });
          }
          return sendSafeApiError(
            res,
            'materials.extract',
            err,
            { explicitStatus: 400, meta: { multerCode: err.code } }
          );
        }
        if (err) {
          return sendSafeApiError(res, 'materials.extract', err, { explicitStatus: 400 });
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      try {
        let uploadedFile:
          | { buffer: Buffer; originalname: string; mimetype: string; size: number }
          | undefined = req.file
          ? {
              buffer: req.file.buffer,
              originalname: req.file.originalname,
              mimetype: req.file.mimetype,
              size: req.file.size,
            }
          : undefined;

        if (uploadedFile && uploadedFile.size === 0) {
          return res.status(400).json({ error: 'The uploaded file is empty (0 bytes).' });
        }

        const signedStorageUrl =
          typeof req.body?.signedStorageUrl === 'string' ? req.body.signedStorageUrl.trim() : '';

        if (!uploadedFile && signedStorageUrl) {
          const supabaseUrlRaw = (
            process.env.VITE_SUPABASE_URL ||
            process.env.SUPABASE_URL ||
            ''
          ).trim();
          let expectedHost = '';
          try {
            if (supabaseUrlRaw) {
              expectedHost = new URL(supabaseUrlRaw).hostname.toLowerCase();
            }
          } catch {
            expectedHost = '';
          }

          let parsedSignedUrl: URL;
          try {
            parsedSignedUrl = new URL(signedStorageUrl);
          } catch (urlErr: unknown) {
            return sendSafeApiError(
              res,
              'materials.extract',
              urlErr,
              { explicitStatus: 400, meta: { stage: 'parse_staged_url' } }
            );
          }

          const parsedHost = parsedSignedUrl.hostname.toLowerCase();
          const isPrivateOrLocalHost =
            parsedHost === 'localhost' ||
            parsedHost === '127.0.0.1' ||
            parsedHost === '::1' ||
            parsedHost === '0.0.0.0' ||
            parsedHost.endsWith('.local') ||
            parsedHost.endsWith('.internal') ||
            /^10\./.test(parsedHost) ||
            /^192\.168\./.test(parsedHost) ||
            /^172\.(1[6-9]|2\d|3[0-1])\./.test(parsedHost) ||
            /^169\.254\./.test(parsedHost);

          const isSupabaseHost = expectedHost
            ? parsedHost === expectedHost
            : parsedHost.endsWith('.supabase.co') && parsedHost.split('.').length >= 3;

          if (
            parsedSignedUrl.protocol !== 'https:' ||
            Boolean(parsedSignedUrl.username) ||
            Boolean(parsedSignedUrl.password) ||
            isPrivateOrLocalHost ||
            !isSupabaseHost ||
            !parsedSignedUrl.pathname.startsWith('/storage/v1/object/sign/study-materials/')
          ) {
            return sendSafeApiError(
              res,
              'materials.extract',
              new Error('Invalid staged file URL origin or path'),
              { explicitStatus: 400, meta: { stage: 'validate_staged_url' } }
            );
          }

          const fetchAc = new AbortController();
          const fetchTimer = setTimeout(() => fetchAc.abort(), 35000);
          let fileArrayBuf: ArrayBuffer;
          let responseMime = '';
          try {
            const fileRes = await fetch(parsedSignedUrl.toString(), {
              signal: fetchAc.signal,
              redirect: 'error',
            });
            if (!fileRes.ok) {
              return sendSafeApiError(
                res,
                'materials.extract',
                new Error(`Failed to retrieve staged file (status ${fileRes.status})`),
                { explicitStatus: 400, meta: { stage: 'fetch_staged_file', upstreamStatus: fileRes.status } }
              );
            }
            const lenHeader = Number(fileRes.headers.get('content-length') || 0);
            if (lenHeader > MAX_FILE_SIZE_BYTES) {
              return res.status(400).json({
                error: 'File exceeds the 25 MB maximum upload limit. Please compress or split the file.',
              });
            }
            responseMime = (fileRes.headers.get('content-type') || '').split(';')[0].trim();
            fileArrayBuf = await fileRes.arrayBuffer();
          } finally {
            clearTimeout(fetchTimer);
          }

          if (fileArrayBuf.byteLength === 0) {
            return res.status(400).json({ error: 'The uploaded file is empty.' });
          }
          if (fileArrayBuf.byteLength > MAX_FILE_SIZE_BYTES) {
            return res.status(400).json({
              error: 'File exceeds the 25 MB maximum upload limit. Please compress or split the file.',
            });
          }

          const providedName =
            typeof req.body?.fileName === 'string' && req.body.fileName.trim()
              ? path.basename(req.body.fileName.trim())
              : 'study-material';
          const providedMime =
            typeof req.body?.mimeType === 'string' && req.body.mimeType.trim()
              ? req.body.mimeType.trim()
              : responseMime || 'application/octet-stream';

          uploadedFile = {
            buffer: Buffer.from(fileArrayBuf),
            originalname: providedName,
            mimetype: providedMime,
            size: fileArrayBuf.byteLength,
          };
        }

        if (!uploadedFile) {
          const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
          const titleInput = typeof req.body?.title === 'string' ? req.body.title.trim() : '';

          if (!rawText) {
            return res.status(400).json({
              error: 'Please upload a supported file or paste study text to extract.',
            });
          }
          if (rawText.length < 20) {
            return res.status(400).json({
              error:
                'Pasted text is too short to summarize. Please provide at least 20 characters of study content.',
            });
          }

          const resolvedTextTitle = titleInput || 'Pasted Study Notes';
          const textCacheKey = `v2:text:${crypto
            .createHash('sha256')
            .update(`${resolvedTextTitle}\0${rawText}`)
            .digest('hex')}`;
          const cachedTextResult = extractionCache.get(textCacheKey);
          if (cachedTextResult && cachedTextResult.expiresAt > Date.now()) {
            res.setHeader('Cache-Control', 'no-store');
            return res.json(cachedTextResult.result);
          }

          const chunks = chunkText(rawText);
          const { contentHash, detectedSubject, sections } = buildExtractedDocumentSections(rawText, {
            title: resolvedTextTitle,
          });
          const result: ExtractionResult = {
            extractionId: `ext-${contentHash.slice(0, 12)}-${Date.now().toString(36)}`,
            contentHash,
            detectedSubject,
            sections,
            title: resolvedTextTitle,
            materialType: 'text',
            fileName: null,
            fileSizeBytes: Buffer.byteLength(rawText, 'utf8'),
            mimeType: 'text/plain',
            extractedText: rawText,
            chunks,
            chunkCount: chunks.length,
            wordCount: countWords(rawText),
            characterCount: rawText.length,
            pageCount: null,
            extractionMethod: 'direct-text',
          };
          setBoundedCacheEntry(
            extractionCache,
            textCacheKey,
            { result, expiresAt: Date.now() + EXTRACTION_CACHE_TTL_MS },
            60
          );
          res.setHeader('Cache-Control', 'no-store');
          return res.json(result);
        }

        const file = uploadedFile;
        const materialType = detectMaterialType(file.mimetype, file.originalname);
        if (!materialType) {
          return res.status(400).json({
            error: `Unsupported file format (${file.originalname}). Please upload a PDF, image (PNG, JPG, WEBP), audio file (MP3, WAV, M4A, WEBM, OGG), or plain text (.txt, .md).`,
          });
        }

        const normalizedMime = normalizeMimeType(file.mimetype, file.originalname, materialType);
        const baseTitle = path.basename(file.originalname, path.extname(file.originalname));
        const requestedTitle =
          typeof req.body?.title === 'string' && req.body.title.trim()
            ? req.body.title.trim()
            : baseTitle;

        const fileHash = crypto.createHash('sha256').update(file.buffer).digest('hex');
        const fileCacheKey = `v3:file:${materialType}:${fileHash}:${requestedTitle}:${file.originalname}`;
        const cachedFileResult = extractionCache.get(fileCacheKey);
        if (cachedFileResult && cachedFileResult.expiresAt > Date.now()) {
          res.setHeader('Cache-Control', 'no-store');
          return res.json(cachedFileResult.result);
        }

        let extractedText = '';
        let pageCount: number | null = null;
        let extractionMethod: ExtractionResult['extractionMethod'] = 'direct-text';

        if (materialType === 'text') {
          extractedText = file.buffer.toString('utf8').trim();
          extractionMethod = 'direct-text';
          if (!extractedText) {
            return res.status(400).json({ error: 'The uploaded text file is empty.' });
          }
        } else if (materialType === 'pdf') {
          let pdfResult: Awaited<ReturnType<typeof extractPdfContentLocal>> | null = null;
          try {
            pdfResult = await extractPdfContentLocal(file.buffer);
            pageCount = pdfResult.pageCount;

            if (pdfResult.status === 'empty') {
              return res.status(400).json({
                error: pdfResult.errorMessage || 'The uploaded PDF file is empty (0 bytes).',
              });
            }
            if (pdfResult.status === 'corrupt') {
              return res.status(422).json({
                error:
                  pdfResult.errorMessage ||
                  'This file does not appear to be a valid PDF document or may be corrupted. Please re-export the PDF and try again.',
              });
            }
            if (pdfResult.status === 'encrypted') {
              return res.status(422).json({
                error:
                  pdfResult.errorMessage ||
                  'This PDF is password-protected or encrypted. Please remove the password protection and try again.',
              });
            }

            if (pdfResult.text && isReadableAcademicText(pdfResult.text)) {
              extractedText = pdfResult.text;
              extractionMethod = pdfResult.extractionMethod;
            }
          } catch (pdfErr) {
            logServerWarn('materials.extract.pdf_local', 'Local PDF extraction/OCR failed', pdfErr);
          }

          if (!extractedText && file.buffer.byteLength > 18 * 1024 * 1024) {
            return res.status(422).json({
              error:
                'This scanned PDF is larger than 18 MB and contains no selectable text layer. Please compress or split it into smaller parts under 18 MB.',
            });
          }

          if (!extractedText && isGeminiConfigured() && file.buffer.byteLength <= 18 * 1024 * 1024) {
            try {
              const ai = getGeminiClient();
              const base64Pdf = file.buffer.toString('base64');
              const {
                result: pdfAiResponse,
                modelUsed: pdfModelUsed,
                fallbackUsed: pdfModelFallback,
              } = await runWithGeminiModel(
                (model, signal) =>
                  ai.models.generateContent({
                    model,
                    contents: {
                      parts: [
                        {
                          inlineData: {
                            mimeType: 'application/pdf',
                            data: base64Pdf,
                          },
                        },
                        {
                          text: 'Extract all legible academic text, headings, definitions, formulas, and tables from this PDF document faithfully. Mark page sections with [Page N] where identifiable. If the PDF is encrypted or password-protected, output strictly: [PDF_ENCRYPTED]. If the PDF contains no legible text or is completely blank, output strictly: [NO_TEXT_DETECTED]. Never emit conversational filler.',
                        },
                      ],
                    },
                    config: {
                      ...getModelThinkingConfig('extraction', model),
                      abortSignal: signal,
                    },
                  }),
                { task: 'extraction', maxRetries: 1, timeoutMs: 42000 }
              );
              logAiRequestHandled({
                task: 'extraction',
                provider: 'gemini',
                providerChannel: `${pdfModelUsed}-pdf-ocr`,
                modelId: pdfModelUsed,
                modelFallbackUsed: pdfModelFallback,
                providerFallbackUsed: false,
              });
              const candidateText = (pdfAiResponse.text ?? '').trim();
              if (/\[PDF_ENCRYPTED\]/i.test(candidateText)) {
                return res.status(422).json({
                  error:
                    'This PDF is password-protected or encrypted. Please remove the password protection and try again.',
                });
              }
              if (
                candidateText &&
                !/\[NO_TEXT_DETECTED\]/i.test(candidateText) &&
                isReadableAcademicText(candidateText)
              ) {
                extractedText = candidateText;
                extractionMethod = 'pdf-ocr';
              }
            } catch (aiPdfErr) {
              logServerWarn('materials.extract.pdf_ai_fallback', 'AI PDF extraction fallback failed', aiPdfErr);
              const rawAiErr = aiPdfErr instanceof Error ? aiPdfErr.message : String(aiPdfErr ?? '');
              const lowerAiErr = rawAiErr.toLowerCase();
              const quotaInfo = inspectGeminiQuotaError(aiPdfErr);
              const errStatus =
                (aiPdfErr as { status?: number })?.status ??
                (aiPdfErr as { statusCode?: number })?.statusCode;
              const isOperationalOutage =
                quotaInfo.isQuotaError ||
                errStatus === 429 ||
                errStatus === 503 ||
                errStatus === 504 ||
                (aiPdfErr instanceof Error && aiPdfErr.name === 'AbortError') ||
                lowerAiErr.includes('timed out') ||
                lowerAiErr.includes('timeout') ||
                lowerAiErr.includes('fetch failed') ||
                lowerAiErr.includes('unavailable') ||
                lowerAiErr.includes('overloaded');
              if (isOperationalOutage) {
                return sendSafeApiError(res, 'materials.extract', aiPdfErr);
              }
            }
          }

          if (!extractedText) {
            return res.status(422).json({
              error:
                'Could not extract readable text from this PDF. It may be blank, too blurry to read, or encrypted. Please upload a clearer scan or a PDF with selectable text.',
            });
          }
        } else if (materialType === 'image') {
          try {
            const localOcr = await extractTextFromImageLocal(file.buffer);
            extractedText = localOcr.text;
            extractionMethod = 'image-ocr';
          } catch (imgErr) {
            logServerWarn('materials.extract.image_ocr', 'Local image OCR failed', imgErr);
          }

          if (
            (!extractedText || !isReadableAcademicText(extractedText) || extractedText.length < 10) &&
            isGeminiConfigured() &&
            file.buffer.byteLength <= 15 * 1024 * 1024
          ) {
            try {
              const ai = getGeminiClient();
              const base64Img = file.buffer.toString('base64');
              const {
                result: imgAiResponse,
                modelUsed: imgModelUsed,
                fallbackUsed: imgModelFallback,
              } = await runWithGeminiModel(
                (model, signal) =>
                  ai.models.generateContent({
                    model,
                    contents: {
                      parts: [
                        {
                          inlineData: {
                            mimeType: normalizedMime,
                            data: base64Img,
                          },
                        },
                        {
                          text: 'Extract all legible text, equations, labels, and notes visible in this image accurately. If no legible text appears, output strictly: [NO_TEXT_DETECTED]. Never emit conversational filler.',
                        },
                      ],
                    },
                    config: {
                      ...getModelThinkingConfig('extraction', model),
                      abortSignal: signal,
                    },
                  }),
                { task: 'extraction', maxRetries: 1, timeoutMs: 35000 }
              );
              logAiRequestHandled({
                task: 'extraction',
                provider: 'gemini',
                providerChannel: `${imgModelUsed}-image-ocr`,
                modelId: imgModelUsed,
                modelFallbackUsed: imgModelFallback,
                providerFallbackUsed: false,
              });
              const candidateImgText = (imgAiResponse.text ?? '').trim();
              if (
                candidateImgText &&
                !/\[NO_TEXT_DETECTED\]/i.test(candidateImgText) &&
                candidateImgText.length >= 10
              ) {
                extractedText = candidateImgText;
                extractionMethod = 'image-ocr';
              }
            } catch (aiImgErr) {
              logServerWarn('materials.extract.image_ai_fallback', 'AI image OCR fallback failed', aiImgErr);
            }
          }

          if (
            !extractedText ||
            !isReadableAcademicText(extractedText) ||
            extractedText.length < 10
          ) {
            return res.status(422).json({
              error:
                'No legible academic text could be detected in this image. Please upload a clearer, higher-contrast photo or scan.',
            });
          }
        } else if (materialType === 'audio') {
          if (!isGeminiConfigured()) {
            return res.status(422).json({
              error:
                'Audio lecture transcription requires AI configuration. Please upload a PDF or text document, or paste your notes directly.',
            });
          }
          if (file.buffer.byteLength > 20 * 1024 * 1024) {
            return res.status(422).json({
              error:
                'This audio recording exceeds the 20 MB inline AI transcription limit. Please trim or compress the recording under 20 MB.',
            });
          }
          const ai = getGeminiClient();
          const base64Audio = file.buffer.toString('base64');
          const {
            result: transcriptResponse,
            modelUsed: audioModelUsed,
            fallbackUsed: audioModelFallback,
          } = await runWithGeminiModel(
            (model, signal) =>
              ai.models.generateContent({
                model,
                contents: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: normalizedMime,
                        data: base64Audio,
                      },
                    },
                    {
                      text: 'Transcribe this academic lecture or study voice note accurately with proper punctuation, paragraph breaks by topic, and clear academic terminology. If the audio contains only silence, background noise, or no intelligible speech, output strictly: [NO_SPEECH_DETECTED]. Never ask the user to upload a file or emit conversational filler.',
                    },
                  ],
                },
                config: {
                  ...getModelThinkingConfig('extraction', model),
                  abortSignal: signal,
                },
              }),
            { task: 'extraction', maxRetries: 2, timeoutMs: 85000 }
          );
          logAiRequestHandled({
            task: 'extraction',
            provider: 'gemini',
            providerChannel: `${audioModelUsed}-audio-transcription`,
            modelId: audioModelUsed,
            modelFallbackUsed: audioModelFallback,
            providerFallbackUsed: false,
          });
          extractedText = (transcriptResponse.text ?? '').trim();
          extractionMethod = 'audio-transcription';

          if (
            !extractedText ||
            /\[NO_SPEECH_DETECTED\]/i.test(extractedText) ||
            /please provide the audio file/i.test(extractedText) ||
            extractedText.length < 10
          ) {
            return res.status(422).json({
              error:
                'Could not transcribe speech from this audio file. Please verify the recording contains audible speech.',
            });
          }
        }

        const chunks = chunkText(extractedText);
        const { contentHash, detectedSubject, sections } = buildExtractedDocumentSections(
          extractedText,
          { title: requestedTitle }
        );
        const result: ExtractionResult = {
          extractionId: `ext-${contentHash.slice(0, 12)}-${Date.now().toString(36)}`,
          contentHash,
          detectedSubject,
          sections,
          title: requestedTitle,
          materialType,
          fileName: file.originalname,
          fileSizeBytes: file.size,
          mimeType: normalizedMime,
          extractedText,
          chunks,
          chunkCount: chunks.length,
          wordCount: countWords(extractedText),
          characterCount: extractedText.length,
          pageCount,
          extractionMethod,
        };

        setBoundedCacheEntry(
          extractionCache,
          fileCacheKey,
          { result, expiresAt: Date.now() + EXTRACTION_CACHE_TTL_MS },
          60
        );

        res.setHeader('Cache-Control', 'no-store');
        return res.json(result);
      } catch (err: unknown) {
        return sendSafeApiError(res, 'materials.extract', err);
      }
    }
  );

  app.post('/api/materials/sections', (req: Request, res: Response) => {
    try {
      const { extractedText, title, subjectArea } = (req.body || {}) as {
        extractedText?: string;
        title?: string;
        subjectArea?: string;
      };

      if (!extractedText || typeof extractedText !== 'string' || extractedText.trim().length < 20) {
        return res.status(400).json({
          error: 'Insufficient study material text to segment sections.',
        });
      }

      const boundedText = extractedText.trim().slice(0, 1_200_000);
      const result = buildExtractedDocumentSections(boundedText, {
        title: (title || 'Study Material').trim(),
        subjectArea: (subjectArea || '').trim(),
      });

      res.setHeader('Cache-Control', 'no-store');
      return res.json(result);
    } catch (err: unknown) {
      return sendSafeApiError(res, 'materials.sections', err);
    }
  });

  app.post('/api/summaries/extractive', async (req: Request, res: Response) => {
    try {
      const {
        extractedText,
        title,
        subjectArea,
        summaryLevel,
        selectedSectionIndices,
        selectedSectionTexts,
      } = (req.body || {}) as {
        extractedText?: string;
        title?: string;
        subjectArea?: string;
        summaryLevel?: SummaryLevel;
        selectedSectionIndices?: number[];
        selectedSectionTexts?: string[];
      };

      let effectiveText = '';
      if (Array.isArray(selectedSectionTexts) && selectedSectionTexts.length > 0) {
        effectiveText = selectedSectionTexts
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .join('\n\n')
          .trim();
      } else if (typeof extractedText === 'string' && extractedText.trim().length >= 20) {
        if (Array.isArray(selectedSectionIndices) && selectedSectionIndices.length > 0) {
          const { sections } = buildExtractedDocumentSections(extractedText.trim().slice(0, 1_200_000), {
            title: (title || 'Document Summary').trim(),
            subjectArea: (subjectArea || '').trim(),
          });
          const indexSet = new Set(
            selectedSectionIndices.filter((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0)
          );
          const picked = sections.filter((s) => indexSet.has(s.index));
          effectiveText =
            picked.length > 0
              ? picked.map((s) => s.text).join('\n\n').trim()
              : extractedText.trim();
        } else {
          effectiveText = extractedText.trim();
        }
      }

      if (!effectiveText || effectiveText.length < 20) {
        return res.status(400).json({
          error:
            'Insufficient study material text. Please extract or select at least one readable section before summarizing.',
        });
      }

      const unicodeWords = (effectiveText.match(/\p{L}{2,}/gu) || []).length;
      if (unicodeWords < 3 && !isReadableAcademicText(effectiveText)) {
        return res.status(422).json({
          error:
            'The provided document content appears unreadable or contains no valid text to summarize.',
        });
      }

      const level: SummaryLevel =
        summaryLevel === 'short' ||
        summaryLevel === 'simple' ||
        summaryLevel === 'detailed' ||
        summaryLevel === 'comprehensive'
          ? summaryLevel
          : 'detailed';

      // Preserve subject inference cleanly from the full document if available so section filtering never loses domain context
      const inferredFromFull =
        typeof extractedText === 'string' && extractedText.trim().length >= 20
          ? analyzeDocumentIntelligence(extractedText.trim().slice(0, 1_200_000), {
              title: (title || 'Document Summary').trim(),
              subjectArea: (subjectArea || '').trim(),
            }).subjectArea
          : (subjectArea || '').trim();

      const resolvedSubjectInput =
        (subjectArea && subjectArea.trim().toLowerCase() !== 'general studies'
          ? subjectArea.trim()
          : '') || inferredFromFull || 'General Studies';

      const boundedText = effectiveText.slice(0, 1_200_000);
      const summary = await generateHybridSummary(
        (title || 'Document Summary').trim(),
        resolvedSubjectInput,
        boundedText,
        level
      );

      res.setHeader('Cache-Control', 'no-store');
      return res.json(summary);
    } catch (err: unknown) {
      return sendSafeApiError(res, 'summaries.document', err);
    }
  });



  const resolveQuizCaller = async (
    req: Request
  ): Promise<{ userId: string; accessToken: string | null }> => {
    const verifiedAuth = await resolveAuthorizedUserFromBearer(req.headers.authorization);
    return {
      userId: verifiedAuth?.userId || 'local-user',
      accessToken: verifiedAuth?.accessToken || null,
    };
  };

  const sendAssessmentError = (res: Response, operation: string, err: unknown) => {
    if (err instanceof AssessmentHttpError) {
      if (err.status >= 500) {
        logServerError(operation, err);
      }
      return res.status(err.status).json({ error: err.message });
    }
    return sendSafeApiError(res, operation, err);
  };

  app.post('/api/quizzes/generate', async (req: Request, res: Response) => {
    try {
      const caller = await resolveQuizCaller(req);
      const {
        sourceMode,
        sourceText,
        topicTitle,
        format,
        difficulty,
        questionCount,
        assessmentMode,
        timeLimitMinutes,
        materialId,
        summaryId,
        useLibraryContext,
      } = (req.body || {}) as {
        sourceMode?: QuizSourceMode;
        sourceText?: string;
        topicTitle?: string;
        format?: QuizFormat;
        difficulty?: QuizDifficulty;
        questionCount?: number;
        assessmentMode?: 'practice' | 'exam';
        timeLimitMinutes?: number | null;
        materialId?: string | null;
        summaryId?: string | null;
        useLibraryContext?: boolean;
      };

      const cleanTitle = (topicTitle || '').trim();
      const cleanSource = (sourceText || '').trim().slice(0, 1_200_000);
      const mode: QuizSourceMode =
        sourceMode === 'material' ||
        sourceMode === 'summary' ||
        sourceMode === 'text' ||
        sourceMode === 'topic' ||
        sourceMode === 'upload'
          ? sourceMode
          : 'topic';

      if (mode === 'topic' && cleanTitle.length < 3) {
        return res.status(400).json({
          error: 'Please enter a subject or topic (at least 3 characters) to generate a quiz.',
        });
      }
      if (mode !== 'topic' && cleanSource.length < 30) {
        return res.status(400).json({
          error:
            'Please select a study material, uploaded file, saved summary, or paste at least 30 characters of text.',
        });
      }

      const validFormat: QuizFormat =
        format === 'theory' || format === 'mixed' ? format : 'objective';
      const validDifficulty: QuizDifficulty =
        difficulty === 'easy' ||
        difficulty === 'intermediate' ||
        difficulty === 'advanced' ||
        difficulty === 'mixed'
          ? difficulty
          : 'intermediate';

      const rawCount =
        typeof questionCount === 'number'
          ? questionCount
          : parseInt(String(questionCount || '10'), 10);
      const totalCount = Number.isFinite(rawCount)
        ? Math.max(1, Math.min(70, rawCount))
        : 10;

      const resolvedAssessmentMode = assessmentMode === 'exam' ? 'exam' : 'practice';
      const resolvedTimeLimit =
        resolvedAssessmentMode === 'exam'
          ? Math.min(180, Math.max(5, Number(timeLimitMinutes) || 20))
          : null;

      const resolvedUseLibrary = mode === 'topic' ? Boolean(useLibraryContext) : false;
      const isolatedSourceText = mode === 'topic' && !resolvedUseLibrary ? '' : cleanSource;
      const isolatedMaterialId =
        mode === 'topic' && !resolvedUseLibrary
          ? null
          : typeof materialId === 'string' && materialId.trim()
            ? materialId.trim()
            : null;
      const isolatedSummaryId =
        mode === 'topic' && !resolvedUseLibrary
          ? null
          : typeof summaryId === 'string' && summaryId.trim()
            ? summaryId.trim()
            : null;

      const safeTitle = cleanTitle || 'Document Assessment';
      const hybridAssessment = await generateHybridAssessmentQuestions({
        sourceMode: mode,
        sourceText: isolatedSourceText,
        topicTitle: safeTitle,
        questionCount: totalCount,
        difficulty: validDifficulty,
        format: validFormat,
        assessmentMode: resolvedAssessmentMode,
        useLibraryContext: resolvedUseLibrary,
        userId: caller.userId,
        accessToken: caller.accessToken,
      });

      const rawQuestions = hybridAssessment.questions;
      if (rawQuestions.length === 0) {
        return res.status(400).json({
          error:
            'Could not extract enough factual sentences from the material to generate grounded quiz questions. Please provide more detailed text.',
        });
      }

      const { session, sanitizedQuestions } = await createServerAssessmentSession({
        userId: caller.userId,
        accessToken: caller.accessToken,
        title: safeTitle,
        subjectArea: hybridAssessment.subjectArea,
        sourceMode: mode,
        materialId: isolatedMaterialId,
        summaryId: isolatedSummaryId,
        format: validFormat,
        difficulty: validDifficulty,
        assessmentMode: resolvedAssessmentMode,
        timeLimitMinutes: resolvedTimeLimit,
        rawQuestions,
      });

      const insufficientSourceNote =
        hybridAssessment.insufficientSourceNote ??
        (sanitizedQuestions.length < totalCount
          ? `Only ${sanitizedQuestions.length} of ${totalCount} requested questions could be reliably grounded in your study material without inventing facts.`
          : null);

      const payload: GeneratedQuizPayload = {
        sessionId: session.sessionId,
        sessionToken: sealAssessmentSessionToken(session),
        quizId: session.quizId,
        title: session.title,
        subjectArea: session.subjectArea,
        format: validFormat,
        difficulty: validDifficulty,
        assessmentMode: session.assessmentMode,
        timeLimitMinutes: session.timeLimitMinutes,
        requestedQuestionCount: totalCount,
        questionCount: sanitizedQuestions.length,
        insufficientSourceNote,
        blueprint: hybridAssessment.blueprint,
        hybridArchitecture: hybridAssessment.hybridArchitecture,
        questions: sanitizedQuestions,
      };

      return res.json(payload);
    } catch (err: unknown) {
      return sendAssessmentError(res, 'quizzes.generate', err);
    }
  });

  app.post('/api/quizzes/sessions/start', async (req: Request, res: Response) => {
    try {
      const caller = await resolveQuizCaller(req);
      const { sessionId, sessionToken, quizId, assessmentMode, timeLimitMinutes, retake } = (
        req.body || {}
      ) as {
        sessionId?: string | null;
        sessionToken?: string | null;
        quizId?: string | null;
        assessmentMode?: 'practice' | 'exam';
        timeLimitMinutes?: number | null;
        retake?: boolean;
      };

      if (!sessionId && !quizId) {
        return res.status(400).json({ error: 'An assessment sessionId or quizId is required.' });
      }

      const started = await startServerAssessmentSession({
        userId: caller.userId,
        accessToken: caller.accessToken,
        sessionId: typeof sessionId === 'string' ? sessionId : null,
        sessionToken: typeof sessionToken === 'string' ? sessionToken : null,
        quizId: typeof quizId === 'string' ? quizId : null,
        assessmentMode:
          assessmentMode === 'exam' || assessmentMode === 'practice' ? assessmentMode : undefined,
        timeLimitMinutes:
          typeof timeLimitMinutes === 'number' ? timeLimitMinutes : undefined,
        retake: Boolean(retake),
      });

      return res.json(started);
    } catch (err: unknown) {
      return sendAssessmentError(res, 'quizzes.generate', err);
    }
  });

  app.get('/api/quizzes/sessions/active', async (req: Request, res: Response) => {
    try {
      const caller = await resolveQuizCaller(req);
      const sessions = await listActiveAssessmentSessions({
        userId: caller.userId,
        accessToken: caller.accessToken,
      });
      return res.json({ sessions });
    } catch (err: unknown) {
      return sendAssessmentError(res, 'quizzes.generate', err);
    }
  });

  app.post('/api/quizzes/sessions/restore', async (req: Request, res: Response) => {
    try {
      const caller = await resolveQuizCaller(req);
      const { sessionId, sessionToken } = (req.body || {}) as {
        sessionId?: string;
        sessionToken?: string | null;
      };
      if (!sessionId || typeof sessionId !== 'string' || !sessionId.trim()) {
        return res.status(400).json({ error: 'An active assessment sessionId is required.' });
      }
      const restored = await restoreServerAssessmentSession({
        userId: caller.userId,
        accessToken: caller.accessToken,
        sessionId: sessionId.trim(),
        sessionToken: typeof sessionToken === 'string' ? sessionToken : null,
      });
      return res.json(restored);
    } catch (err: unknown) {
      return sendAssessmentError(res, 'quizzes.generate', err);
    }
  });

  app.get('/api/quizzes/sessions/:sessionId', async (req: Request, res: Response) => {
    try {
      const caller = await resolveQuizCaller(req);
      const sessionId = String(req.params.sessionId || '').trim();
      if (!sessionId) {
        return res.status(400).json({ error: 'An assessment sessionId is required.' });
      }
      const restored = await restoreServerAssessmentSession({
        userId: caller.userId,
        accessToken: caller.accessToken,
        sessionId,
      });
      return res.json(restored);
    } catch (err: unknown) {
      return sendAssessmentError(res, 'quizzes.generate', err);
    }
  });

  const handleSaveSessionProgress = async (req: Request, res: Response) => {
    try {
      const caller = await resolveQuizCaller(req);
      const sessionId = String(req.params.sessionId || '').trim();
      if (!sessionId) {
        return res.status(400).json({ error: 'An assessment sessionId is required.' });
      }
      const { sessionToken, currentQuestionIndex, answers } = (req.body || {}) as {
        sessionToken?: string | null;
        currentQuestionIndex?: number;
        answers?: Record<string, StudentAnswer> | StudentAnswer[];
      };

      if (
        Array.isArray(answers) && answers.length > 70 ||
        (answers && !Array.isArray(answers) && typeof answers === 'object' && Object.keys(answers).length > 70)
      ) {
        return res.status(400).json({ error: 'Assessment progress exceeds maximum allowed 70 questions.' });
      }

      const saved = await saveAssessmentProgress({
        userId: caller.userId,
        accessToken: caller.accessToken,
        sessionId,
        sessionToken: typeof sessionToken === 'string' ? sessionToken : null,
        currentQuestionIndex:
          typeof currentQuestionIndex === 'number' ? currentQuestionIndex : undefined,
        answers,
      });
      return res.json(saved);
    } catch (err: unknown) {
      return sendAssessmentError(res, 'quizzes.grade', err);
    }
  };

  app.patch('/api/quizzes/sessions/:sessionId/progress', handleSaveSessionProgress);
  app.post('/api/quizzes/sessions/:sessionId/progress', handleSaveSessionProgress);

  const handleDiscardSession = async (req: Request, res: Response) => {
    try {
      const caller = await resolveQuizCaller(req);
      const sessionId = String(req.params.sessionId || req.body?.sessionId || '').trim();
      if (!sessionId) {
        return res.status(400).json({ error: 'An assessment sessionId is required.' });
      }
      const sessionToken = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : null;
      const result = await discardAssessmentSession({
        userId: caller.userId,
        accessToken: caller.accessToken,
        sessionId,
        sessionToken,
      });
      return res.json(result);
    } catch (err: unknown) {
      return sendAssessmentError(res, 'quizzes.generate', err);
    }
  };

  app.post('/api/quizzes/sessions/:sessionId/discard', handleDiscardSession);
  app.delete('/api/quizzes/sessions/:sessionId', handleDiscardSession);
  app.post('/api/quizzes/sessions/discard', handleDiscardSession);

  app.post('/api/quizzes/answer', async (req: Request, res: Response) => {
    try {
      const caller = await resolveQuizCaller(req);
      const { sessionId, sessionToken, questionId, selectedOptionIndex, textResponse } = (req.body || {}) as {
        sessionId?: string;
        sessionToken?: string | null;
        questionId?: string;
        selectedOptionIndex?: number;
        textResponse?: string;
      };

      if (!sessionId || typeof sessionId !== 'string' || !questionId || typeof questionId !== 'string') {
        return res.status(400).json({ error: 'Session ID and question ID are required.' });
      }

      const checked = await checkPracticeQuestionAnswer({
        userId: caller.userId,
        accessToken: caller.accessToken,
        sessionId,
        sessionToken: typeof sessionToken === 'string' ? sessionToken : null,
        questionId,
        selectedOptionIndex: Number(selectedOptionIndex),
        textResponse: typeof textResponse === 'string' ? textResponse : undefined,
      });

      return res.json(checked);
    } catch (err: unknown) {
      return sendAssessmentError(res, 'quizzes.grade', err);
    }
  });

  app.post('/api/quizzes/grade', async (req: Request, res: Response) => {
    try {
      const caller = await resolveQuizCaller(req);
      const { sessionId, sessionToken, answers, timeTakenSeconds, autoSubmitted } = (
        req.body || {}
      ) as {
        sessionId?: string;
        sessionToken?: string | null;
        answers?: StudentAnswer[];
        timeTakenSeconds?: number;
        autoSubmitted?: boolean;
      };

      if (!sessionId || typeof sessionId !== 'string') {
        return res.status(400).json({
          error: 'An active assessment sessionId is required to submit for grading.',
        });
      }

      if (Array.isArray(answers) && answers.length > 70) {
        return res.status(400).json({ error: 'Quiz submission exceeds maximum allowed 70 questions.' });
      }

      const graded = await submitAndGradeServerAssessment({
        userId: caller.userId,
        accessToken: caller.accessToken,
        sessionId,
        sessionToken: typeof sessionToken === 'string' ? sessionToken : null,
        answers: Array.isArray(answers) ? answers : [],
        clientElapsedSeconds: timeTakenSeconds,
        autoSubmitted: Boolean(autoSubmitted),
      });

      return res.json(graded);
    } catch (err: unknown) {
      return sendAssessmentError(res, 'quizzes.grade', err);
    }
  });

  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    try {
      const { parts, systemInstruction, needsTitle, rag } = await buildAiChatParts(
        req.body || {},
        req.headers.authorization
      );
      const textPrompt = parts
        .map((p) => ('text' in p ? p.text : ''))
        .filter(Boolean)
        .join('\n\n');
      const availablePages = rag.sources
        .map((s) => s.pageNumber)
        .filter((p): p is number => typeof p === 'number');

      if (needsTitle) {
        const chatSystemInstruction = `${systemInstruction}\n\nCRITICAL JSON FORMAT REQUIREMENT:\nYou must respond strictly with a valid JSON object matching this schema: {"suggestedTitle": "3 to 6 word academic title", "subjectArea": "Academic discipline", "reply": "Full Markdown-formatted academic answer"}`;
        const chatUserPrompt = `${textPrompt}\n\nRespond with a valid JSON object containing "suggestedTitle", "subjectArea", and "reply".`;

        let resAI = await generateStructuredAiOrVisionJson({
          task: 'chatbot',
          parts,
          systemInstruction,
          jsonSystemInstruction: chatSystemInstruction,
          jsonUserPrompt: chatUserPrompt,
          maxTokens: 2500,
          responseSchema: {
            type: CONVERSATION_SCHEMA_TYPE.OBJECT,
            properties: {
              suggestedTitle: {
                type: CONVERSATION_SCHEMA_TYPE.STRING,
                description: 'Concise 3-6 word academic title for this conversation.',
              },
              subjectArea: {
                type: CONVERSATION_SCHEMA_TYPE.STRING,
                description: 'Academic discipline (e.g., Organic Chemistry, Calculus, Anatomy).',
              },
              reply: {
                type: CONVERSATION_SCHEMA_TYPE.STRING,
                description: 'Full Markdown-formatted academic answer.',
              },
            },
            required: ['suggestedTitle', 'subjectArea', 'reply'],
          },
        });

        let parsed = parseAiJsonResponse<{
          reply?: string;
          suggestedTitle?: string;
          subjectArea?: string;
        }>(resAI.text, 'generating the chat reply');

        let reply = validateHybridConversationalReply({
          reply: String(parsed.reply || ''),
          knowledgeSource: rag.knowledgeSource,
          availablePages,
        });
        if (!reply || !isConversationalReplyComplete(reply)) {
          const retryAI = await generateStructuredAiOrVisionJson({
            task: 'chatbot',
            parts,
            systemInstruction,
            jsonSystemInstruction: chatSystemInstruction,
            jsonUserPrompt: `${chatUserPrompt}\n\nIMPORTANT: Deliver a complete, finished response without truncating mid-sentence or leaving any block open.`,
            maxTokens: 2800,
            skipCache: true,
            responseSchema: {
              type: CONVERSATION_SCHEMA_TYPE.OBJECT,
              properties: {
                suggestedTitle: {
                  type: CONVERSATION_SCHEMA_TYPE.STRING,
                  description: 'Concise 3-6 word academic title for this conversation.',
                },
                subjectArea: {
                  type: CONVERSATION_SCHEMA_TYPE.STRING,
                  description: 'Academic discipline (e.g., Organic Chemistry, Calculus, Anatomy).',
                },
                reply: {
                  type: CONVERSATION_SCHEMA_TYPE.STRING,
                  description: 'Full Markdown-formatted academic answer.',
                },
              },
              required: ['suggestedTitle', 'subjectArea', 'reply'],
            },
          });
          const retryParsed = parseAiJsonResponse<{
            reply?: string;
            suggestedTitle?: string;
            subjectArea?: string;
          }>(retryAI.text, 'retrying the chat reply');
          const retryReply = validateHybridConversationalReply({
            reply: String(retryParsed.reply || ''),
            knowledgeSource: rag.knowledgeSource,
            availablePages,
          });
          if (retryReply && (isConversationalReplyComplete(retryReply) || retryReply.length > reply.length)) {
            resAI = retryAI;
            parsed = retryParsed;
            reply = retryReply;
          }
        }
        if (!reply) {
          throw new AiInvalidResponseError(
            'The AI returned an empty chat reply. Your message has been preserved—please try again.'
          );
        }

        const rawChatPrompt =
          typeof req.body?.message === 'string' && req.body.message.trim()
            ? req.body.message.trim()
            : textPrompt;
        const visualPayload = buildVisualAidBundlePayload(
          rawChatPrompt,
          reply,
          String(parsed.subjectArea || 'General Studies')
        );

        return res.json({
          reply,
          suggestedTitle: String(parsed.suggestedTitle || 'Academic Study Chat').trim(),
          subjectArea: String(parsed.subjectArea || 'General Studies').trim(),
          ...visualPayload,
          sources: rag.sources,
          ragMeta: {
            intent: rag.intent,
            knowledgeSource: rag.knowledgeSource,
            searchedDocumentsCount: rag.searchedDocumentsCount,
            passagesRetrieved: rag.sources.length,
            totalRawDocumentChars: rag.totalRawDocumentChars,
            injectedPassageChars: rag.injectedPassageChars,
            hybridArchitecture: buildHybridArchitectureMeta({
              provider: resAI.provider,
              aiApplied: true,
              groundingMode:
                rag.knowledgeSource === 'study_materials'
                  ? 'document'
                  : rag.knowledgeSource === 'hybrid'
                    ? 'hybrid'
                    : 'general_knowledge',
              groundingValidated: true,
            }),
          },
        });
      }

      let resAI = await generatePlainAiOrVisionText({
        task: 'chatbot',
        parts,
        systemInstruction,
        textPrompt,
        maxTokens: 2500,
      });

      let reply = validateHybridConversationalReply({
        reply: resAI.text,
        knowledgeSource: rag.knowledgeSource,
        availablePages,
      });
      if (!reply || !isConversationalReplyComplete(reply)) {
        const retryAI = await generatePlainAiOrVisionText({
          task: 'chatbot',
          parts,
          systemInstruction,
          textPrompt: `${textPrompt}\n\nIMPORTANT: Provide a complete, finished response without stopping mid-sentence or leaving any block unclosed.`,
          maxTokens: 2800,
          skipCache: true,
        });
        const retryReply = validateHybridConversationalReply({
          reply: retryAI.text,
          knowledgeSource: rag.knowledgeSource,
          availablePages,
        });
        if (retryReply && (isConversationalReplyComplete(retryReply) || retryReply.length > reply.length)) {
          resAI = retryAI;
          reply = retryReply;
        }
      }
      if (!reply) {
        throw new AiInvalidResponseError(
          'The AI returned an empty response. Your message has been preserved—please try again.'
        );
      }

      const rawChatPrompt =
        typeof req.body?.message === 'string' && req.body.message.trim()
          ? req.body.message.trim()
          : textPrompt;
      const visualPayload = buildVisualAidBundlePayload(rawChatPrompt, reply, 'General Studies');

      return res.json({
        reply,
        ...visualPayload,
        sources: rag.sources,
        ragMeta: {
          intent: rag.intent,
          knowledgeSource: rag.knowledgeSource,
          searchedDocumentsCount: rag.searchedDocumentsCount,
          passagesRetrieved: rag.sources.length,
          totalRawDocumentChars: rag.totalRawDocumentChars,
          injectedPassageChars: rag.injectedPassageChars,
          hybridArchitecture: buildHybridArchitectureMeta({
            provider: resAI.provider,
            aiApplied: true,
            groundingMode:
              rag.knowledgeSource === 'study_materials'
                ? 'document'
                : rag.knowledgeSource === 'hybrid'
                  ? 'hybrid'
                  : 'general_knowledge',
            groundingValidated: true,
          }),
        },
      });
    } catch (err: unknown) {
      return sendSafeApiError(res, 'ai.chat', err);
    }
  });

  app.post('/api/ai/chat/stream', async (req: Request, res: Response) => {
    await executeHybridStreamingTurn<{
      suggestedTitle: string;
      subjectArea: string;
    }>({
      req,
      res,
      operationName: 'ai.chat.stream',
      task: 'chatbot',
      prepare: async () => {
        const { parts, systemInstruction, needsTitle, rag } = await buildAiChatParts(
          req.body || {},
          req.headers.authorization
        );
        const hasImage = parts.some((p) => 'inlineData' in p);
        const textPrompt = parts
          .map((p) => ('text' in p ? p.text : ''))
          .filter(Boolean)
          .join('\n\n');
        const availablePages = rag.sources
          .map((s) => s.pageNumber)
          .filter((p): p is number => typeof p === 'number');
        const baseRagMeta = {
          intent: rag.intent,
          knowledgeSource: rag.knowledgeSource,
          searchedDocumentsCount: rag.searchedDocumentsCount,
          passagesRetrieved: rag.sources.length,
          totalRawDocumentChars: rag.totalRawDocumentChars,
          injectedPassageChars: rag.injectedPassageChars,
        };
        const streamInstruction = needsTitle
          ? `${systemInstruction}\n\nOUTPUT FORMAT REQUIREMENT:\nWrite your full Markdown answer directly first. Then on a brand-new final line at the very end, append exactly one metadata marker in this exact format (single-line valid JSON, no code fences):\n[[CHAT_META:{"suggestedTitle":"3 to 6 word title","subjectArea":"Academic Discipline"}]]`
          : systemInstruction;

        return {
          parts,
          systemInstruction: streamInstruction,
          textPrompt,
          hasImage,
          maxTokens: 2500,
          metaPrefix: needsTitle ? '[[CHAT_META:' : undefined,
          sourcesPayload: {
            sources: rag.sources,
            ragMeta: baseRagMeta,
          },
          knowledgeSource: rag.knowledgeSource,
          availablePages,
          emptyErrorMessage:
            'The AI returned an empty response. Your message has been preserved—please try again.',
          buildDonePayload: (cleanReply, meta, provider) => {
            const rawChatPrompt =
              typeof req.body?.message === 'string' && req.body.message.trim()
                ? req.body.message.trim()
                : textPrompt;
            const visualPayload = buildVisualAidBundlePayload(
              rawChatPrompt,
              cleanReply,
              String(meta.subjectArea || 'General Studies')
            );
            return {
              reply: cleanReply,
              ...(needsTitle
                ? {
                    suggestedTitle: String(meta.suggestedTitle || 'Academic Study Chat').trim(),
                    subjectArea: String(meta.subjectArea || 'General Studies').trim(),
                  }
                : {}),
              ...visualPayload,
              sources: rag.sources,
              ragMeta: {
                ...baseRagMeta,
                hybridArchitecture: buildHybridArchitectureMeta({
                  provider,
                  aiApplied: true,
                  groundingMode:
                    rag.knowledgeSource === 'study_materials'
                      ? 'document'
                      : rag.knowledgeSource === 'hybrid'
                        ? 'hybrid'
                        : 'general_knowledge',
                  groundingValidated: true,
                }),
              },
            };
          },
        };
      },
    });
  });

  app.post('/api/ai/tutor', async (req: Request, res: Response) => {
    try {
      const { parts, systemInstruction, currentTopic, rag } = await buildAiTutorParts(
        req.body || {},
        req.headers.authorization
      );
      const textPrompt = parts
        .map((p) => ('text' in p ? p.text : ''))
        .filter(Boolean)
        .join('\n\n');
      const availablePages = rag.sources
        .map((s) => s.pageNumber)
        .filter((p): p is number => typeof p === 'number');

      const tutorSystemInstruction = `${systemInstruction}\n\nCRITICAL JSON FORMAT REQUIREMENT:\nYou must respond strictly with a valid JSON object matching this schema: {"reply": "Markdown tutoring lesson", "topicTitle": "3 to 6 word topic title", "subjectArea": "Academic subject", "currentStageLabel": "Stage label", "advanceStep": true}`;
      const tutorUserPrompt = `${textPrompt}\n\nRespond with a valid JSON object containing "reply", "topicTitle", "subjectArea", "currentStageLabel", and "advanceStep".`;
      const maxTokens = rag.useStructuredLessonPlan ? 3200 : 2500;

      let resAI = await generateStructuredAiOrVisionJson({
        task: 'tutor',
        parts,
        systemInstruction,
        jsonSystemInstruction: tutorSystemInstruction,
        jsonUserPrompt: tutorUserPrompt,
        maxTokens,
        responseSchema: {
          type: CONVERSATION_SCHEMA_TYPE.OBJECT,
          properties: {
            reply: {
              type: CONVERSATION_SCHEMA_TYPE.STRING,
              description: 'Well-formatted Markdown tutoring response.',
            },
            topicTitle: {
              type: CONVERSATION_SCHEMA_TYPE.STRING,
              description: 'Short clear title for this tutoring topic (3-6 words).',
            },
            subjectArea: {
              type: CONVERSATION_SCHEMA_TYPE.STRING,
              description: 'Academic subject area.',
            },
            currentStageLabel: {
              type: CONVERSATION_SCHEMA_TYPE.STRING,
              description:
                'Short label of the current learning stage (e.g., "Foundations & Core Principle", "Worked Example", "Applied Practice").',
            },
            advanceStep: {
              type: CONVERSATION_SCHEMA_TYPE.BOOLEAN,
              description:
                'True if the session progressed to a new conceptual step, false if clarifying/repeating current step.',
            },
          },
          required: ['reply', 'topicTitle', 'subjectArea', 'currentStageLabel', 'advanceStep'],
        },
      });

      let parsed = parseAiJsonResponse<{
        reply?: string;
        topicTitle?: string;
        subjectArea?: string;
        currentStageLabel?: string;
        advanceStep?: boolean;
      }>(resAI.text, 'generating the tutoring lesson');

      let reply = validateHybridConversationalReply({
        reply: String(parsed.reply || ''),
        knowledgeSource: rag.knowledgeSource,
        availablePages,
      });
      if (!reply || !isConversationalReplyComplete(reply)) {
        const retryAI = await generateStructuredAiOrVisionJson({
          task: 'tutor',
          parts,
          systemInstruction,
          jsonSystemInstruction: tutorSystemInstruction,
          jsonUserPrompt: `${tutorUserPrompt}\n\nIMPORTANT: Finish the entire explanation, example, or knowledge check completely without cutting off mid-sentence or leaving any block open.`,
          maxTokens: maxTokens + 300,
          skipCache: true,
          responseSchema: {
            type: CONVERSATION_SCHEMA_TYPE.OBJECT,
            properties: {
              reply: {
                type: CONVERSATION_SCHEMA_TYPE.STRING,
                description: 'Well-formatted Markdown tutoring response.',
              },
              topicTitle: {
                type: CONVERSATION_SCHEMA_TYPE.STRING,
                description: 'Short clear title for this tutoring topic (3-6 words).',
              },
              subjectArea: {
                type: CONVERSATION_SCHEMA_TYPE.STRING,
                description: 'Academic subject area.',
              },
              currentStageLabel: {
                type: CONVERSATION_SCHEMA_TYPE.STRING,
                description:
                  'Short label of the current learning stage (e.g., "Foundations & Core Principle", "Worked Example", "Applied Practice").',
              },
              advanceStep: {
                type: CONVERSATION_SCHEMA_TYPE.BOOLEAN,
                description:
                  'True if the session progressed to a new conceptual step, false if clarifying/repeating current step.',
              },
            },
            required: ['reply', 'topicTitle', 'subjectArea', 'currentStageLabel', 'advanceStep'],
          },
        });
        const retryParsed = parseAiJsonResponse<{
          reply?: string;
          topicTitle?: string;
          subjectArea?: string;
          currentStageLabel?: string;
          advanceStep?: boolean;
        }>(retryAI.text, 'retrying the tutoring lesson');
        const retryReply = validateHybridConversationalReply({
          reply: String(retryParsed.reply || ''),
          knowledgeSource: rag.knowledgeSource,
          availablePages,
        });
        if (retryReply && (isConversationalReplyComplete(retryReply) || retryReply.length > reply.length)) {
          resAI = retryAI;
          parsed = retryParsed;
          reply = retryReply;
        }
      }
      if (!reply) {
        throw new AiInvalidResponseError(
          'Personal AI Tutor returned an empty response. Your topic has been preserved—please try again.'
        );
      }

      const rawTutorPrompt =
        typeof req.body?.message === 'string' && req.body.message.trim()
          ? req.body.message.trim()
          : currentTopic || textPrompt;
      const visualPayload = buildVisualAidBundlePayload(
        rawTutorPrompt,
        reply,
        String(parsed.subjectArea || 'General Studies')
      );

      return res.json({
        reply,
        topicTitle: String(parsed.topicTitle || currentTopic || 'Tutoring Session').trim(),
        subjectArea: String(parsed.subjectArea || 'General Studies').trim(),
        currentStageLabel: String(
          parsed.currentStageLabel || 'Guided Concept Exploration'
        ).trim(),
        advanceStep: Boolean(parsed.advanceStep),
        ...visualPayload,
        sources: rag.sources,
        ragMeta: {
          pedagogicalAction: rag.pedagogicalAction,
          useStructuredLessonPlan: rag.useStructuredLessonPlan,
          knowledgeSource: rag.knowledgeSource,
          searchedDocumentsCount: rag.searchedDocumentsCount,
          passagesRetrieved: rag.sources.length,
          totalRawDocumentChars: rag.totalRawDocumentChars,
          injectedPassageChars: rag.injectedPassageChars,
          hybridArchitecture: buildHybridArchitectureMeta({
            provider: resAI.provider,
            aiApplied: true,
            groundingMode:
              rag.knowledgeSource === 'study_materials'
                ? 'document'
                : rag.knowledgeSource === 'hybrid'
                  ? 'hybrid'
                  : 'general_knowledge',
            groundingValidated: true,
          }),
        },
      });
    } catch (err: unknown) {
      return sendSafeApiError(res, 'ai.tutor', err);
    }
  });

  app.post('/api/ai/tutor/stream', async (req: Request, res: Response) => {
    await executeHybridStreamingTurn<{
      topicTitle: string;
      subjectArea: string;
      currentStageLabel: string;
      advanceStep: boolean;
    }>({
      req,
      res,
      operationName: 'ai.tutor.stream',
      task: 'tutor',
      prepare: async () => {
        const { parts, systemInstruction, currentTopic, rag } = await buildAiTutorParts(
          req.body || {},
          req.headers.authorization
        );
        const hasImage = parts.some((p) => 'inlineData' in p);
        const textPrompt = parts
          .map((p) => ('text' in p ? p.text : ''))
          .filter(Boolean)
          .join('\n\n');
        const availablePages = rag.sources
          .map((s) => s.pageNumber)
          .filter((p): p is number => typeof p === 'number');
        const streamInstruction = `${systemInstruction}\n\nOUTPUT FORMAT REQUIREMENT:\nWrite your full Markdown tutoring response directly first. Then on a brand-new final line at the very end, append exactly one metadata marker in this exact format (single-line valid JSON, no code fences):\n[[TUTOR_META:{"topicTitle":"3 to 6 word topic title","subjectArea":"Academic Discipline","currentStageLabel":"Current Stage Label","advanceStep":true}]]`;
        const maxTokens = rag.useStructuredLessonPlan ? 3200 : 2500;
        const baseRagMeta = {
          pedagogicalAction: rag.pedagogicalAction,
          useStructuredLessonPlan: rag.useStructuredLessonPlan,
          knowledgeSource: rag.knowledgeSource,
          searchedDocumentsCount: rag.searchedDocumentsCount,
          passagesRetrieved: rag.sources.length,
          totalRawDocumentChars: rag.totalRawDocumentChars,
          injectedPassageChars: rag.injectedPassageChars,
        };

        return {
          parts,
          systemInstruction: streamInstruction,
          textPrompt,
          hasImage,
          maxTokens,
          metaPrefix: '[[TUTOR_META:',
          sourcesPayload: {
            sources: rag.sources,
            ragMeta: baseRagMeta,
          },
          knowledgeSource: rag.knowledgeSource,
          availablePages,
          emptyErrorMessage:
            'Personal AI Tutor returned an empty response. Your message has been preserved—please try again.',
          buildDonePayload: (cleanReply, meta, provider) => {
            const rawTutorPrompt =
              typeof req.body?.message === 'string' && req.body.message.trim()
                ? req.body.message.trim()
                : currentTopic || textPrompt;
            const visualPayload = buildVisualAidBundlePayload(
              rawTutorPrompt,
              cleanReply,
              String(meta.subjectArea || 'General Studies')
            );
            return {
              reply: cleanReply,
              topicTitle: String(meta.topicTitle || currentTopic || 'Tutoring Session').trim(),
              subjectArea: String(meta.subjectArea || 'General Studies').trim(),
              currentStageLabel: String(
                meta.currentStageLabel || 'Guided Concept Exploration'
              ).trim(),
              advanceStep: Boolean(meta.advanceStep),
              ...visualPayload,
              sources: rag.sources,
              ragMeta: {
                ...baseRagMeta,
                hybridArchitecture: buildHybridArchitectureMeta({
                  provider,
                  aiApplied: true,
                  groundingMode:
                    rag.knowledgeSource === 'study_materials'
                      ? 'document'
                      : rag.knowledgeSource === 'hybrid'
                        ? 'hybrid'
                        : 'general_knowledge',
                  groundingValidated: true,
                }),
              },
            };
          },
        };
      },
    });
  });

  // --- Brainstine Universal AI Image Engine Internal Endpoints (Decoupled from student-facing tools) ---
  app.get('/api/internal/image-engine/audit', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const hardware = auditHostHardwareForInference();
    const registry = getRegisteredModelSpec();
    return res.json({
      hardware,
      modelRegistry: {
        architectureName: registry.architectureName,
        baseModel: registry.baseGenerativeModel,
        superResolutionModel: registry.superResolutionModel,
        totalWeightsSizeMb: registry.totalWeightsSizeMb,
        artifacts: registry.artifacts.map((a) => ({
          component: a.component,
          name: a.name,
          fileSizeMb: a.fileSizeMb,
          isDownloaded: a.isDownloaded,
          license: a.license,
        })),
      },
    });
  });

  app.post('/api/internal/image-engine/route', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const hardware = auditHostHardwareForInference();
    const router = new AdaptiveExecutionRouter();
    const decision = router.route(req.body || {}, hardware);
    return res.json(decision);
  });

  app.post('/api/internal/image-engine/generate', async (req: Request, res: Response) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 500) : '';
      if (!prompt) {
        return res.status(400).json({ error: 'Prompt is required.' });
      }
      const outcome = await executeUniversalAiImageGeneration(prompt, {
        device: req.body?.device,
        seed: typeof req.body?.seed === 'number' ? req.body.seed : undefined,
      });
      return res.json(outcome);
    } catch (err) {
      return res.status(500).json({
        status: 'NOT_EXECUTED',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.get('/api/visuals/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json(getVisualGenerationStatus());
  });

  app.post('/api/visuals/generate', async (req: Request, res: Response) => {
    try {
      const rate = checkAuthRateLimit(req, 'visual_generate', 12, 5 * 60 * 1000);
      if (!rate.allowed) {
        return res.status(429).json({
          error: 'Too many visual generation requests. Please wait a few minutes before retrying.',
          retryAfterSeconds: rate.retryAfterSeconds,
        });
      }

      if (getSupabaseServerConfig() && process.env.NODE_ENV === 'production') {
        const caller = await resolveAuthorizedUserFromBearer(req.headers.authorization);
        if (!caller) {
          return res.status(401).json({
            error: 'Authentication is required to generate on-demand visual aids.',
          });
        }
      }

      const body = (req.body || {}) as {
        conceptTitle?: unknown;
        subjectDiscipline?: unknown;
        prompt?: unknown;
        aspectRatio?: unknown;
      };

      const conceptTitle =
        typeof body.conceptTitle === 'string' ? body.conceptTitle.trim().slice(0, 180) : '';
      const subjectDiscipline =
        typeof body.subjectDiscipline === 'string'
          ? body.subjectDiscipline.trim().slice(0, 120)
          : 'Academic Studies';
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 480) : '';
      const aspectRatio =
        body.aspectRatio === '4:3' || body.aspectRatio === '1:1' ? body.aspectRatio : '16:9';

      if (conceptTitle.length < 3 && prompt.length < 6) {
        return res.status(400).json({
          error: 'Please provide a concept title or visual description to generate an educational visual.',
        });
      }

      const status = getVisualGenerationStatus();
      if (!status.configured) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({
          configured: false,
          hfTokenAvailable: status.hfTokenAvailable,
          allowLocalImageGen: status.allowLocalImageGen,
          code: 'visual_provider_unconfigured',
          error:
            status.reason ||
            'Optional external realistic image generation is disabled because no external image provider credentials are configured.',
        });
      }

      const generated = await generateRealisticEducationalVisual({
        conceptTitle: conceptTitle || prompt.slice(0, 120),
        subjectDiscipline: subjectDiscipline || 'Academic Studies',
        prompt: prompt || conceptTitle,
        aspectRatio,
      });

      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        configured: true,
        ...generated,
      });
    } catch (err: unknown) {
      return sendSafeApiError(res, 'visuals.generate', err);
    }
  });

  // Never let unknown /api/* requests fall through to HTML 404 or index.html
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      error: 'The requested resource could not be found.',
    });
  });

  // Global Express JSON error middleware so body-parser/multer/unexpected errors never emit HTML 500 on /api/*
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    const statusCandidate =
      (err as { status?: number })?.status ||
      (err as { statusCode?: number })?.statusCode ||
      undefined;
    if (err instanceof SyntaxError && statusCandidate === 400) {
      return sendSafeApiError(res, 'api.unhandled', new Error('Invalid request data.'), {
        explicitStatus: 400,
        meta: { method: req.method, path: req.path, reason: 'json_syntax' },
      });
    }
    return sendSafeApiError(res, 'api.unhandled', err, {
      explicitStatus: statusCandidate,
      meta: { method: req.method, path: req.path },
    });
  });

  return app;
}
