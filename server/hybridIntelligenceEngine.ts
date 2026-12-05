import crypto from 'crypto';
import type { Request, Response } from 'express';
import { ThinkingLevel, Type } from '@google/genai';
import {
  analyzeDocumentIntelligence,
  buildStructuredRagIntelligence,
  contentTokens,
  extractBearerToken,
  extractDocumentQueryExpansionTerms,
  extractMatchingStructuredHighlights,
  fetchAuthorizedUserMaterials,
  getOrBuildDocumentChunks,
  getSupabaseServerConfig,
  normalizeText,
  resolveAuthorizedUserFromBearer,
  retrieveRelevantPassages,
  tokenSimilarity,
  type DocumentChunk,
  type IndexedDocumentRecord,
  type RetrievalResult,
} from './documentEngine.ts';
import {
  AUTHORIZED_GEMINI_MODEL,
  getGeminiClient,
  getModelThinkingConfig,
  isGeminiConfigured,
  parseAiJsonResponse,
  runWithGeminiModel,
  withRetry,
  AiInvalidResponseError,
} from './geminiService.ts';
import {
  createStreamingReasoningFilter,
  isGroqConfigured,
  runMasterAiGeneration,
  runMasterAiStream,
  stripInternalReasoning,
} from './groqService.ts';
import { buildSafeApiError, logServerWarn } from './errorHandler.ts';
import {
  stripSourceFilenameFromTitle,
  stripSummarySourceAndPageRefs,
} from '../src/lib/summarySanitizer.ts';
import type {
  AssessmentBlueprint,
  HybridArchitectureMeta,
  QuizCognitiveBand,
  QuizDifficulty,
  QuizQuestion,
  QuizQuestionCategory,
  QuizSourceMode,
  StructuredSummary,
  SummaryLevel,
} from '../src/types/brainstine.ts';

export { extractBearerToken, resolveAuthorizedUserFromBearer };

// ============================================================================
// 60% DETERMINISTIC SYSTEM INTELLIGENCE PRIMITIVES
// ============================================================================

const GENERIC_CROSS_DISCIPLINE_TERMS = new Set([
  'organic', 'inorganic', 'reaction', 'reactions', 'reactant', 'reactants',
  'system', 'systems', 'process', 'processes', 'method', 'methods',
  'theory', 'theories', 'model', 'models', 'structure', 'structures',
  'function', 'functions', 'analysis', 'principle', 'principles',
  'chemistry', 'biology', 'physics', 'history', 'economics', 'mathematics',
  'study', 'studies', 'factor', 'factors', 'effect', 'effects',
  'change', 'changes', 'energy', 'matter', 'component', 'components',
  'mechanism', 'mechanisms', 'pathway', 'pathways', 'stage', 'stages',
  'phase', 'phases', 'molecule', 'molecules', 'acid', 'acids', 'base', 'bases',
  'rate', 'rates', 'level', 'levels', 'state', 'states', 'form', 'forms',
]);

export interface SharedDocumentInput {
  id?: string | null;
  title: string;
  type?: string;
  content: string;
}

export interface SharedStudyMaterialInput {
  id: string;
  userId?: string;
  title: string;
  materialType?: string;
  extractedText: string;
}

export interface SharedLoadedContext {
  effectiveUserId: string;
  accessToken: string | null;
  attachedDocId?: string;
  hasAttachedDocument: boolean;
  allDocs: IndexedDocumentRecord[];
  docTitleById: Map<string, string>;
  docById: Map<string, IndexedDocumentRecord>;
  allChunks: DocumentChunk[];
  totalRawDocumentChars: number;
}

export function buildHybridArchitectureMeta(params: {
  provider: string;
  aiApplied: boolean;
  groundingMode: HybridArchitectureMeta['groundingMode'];
  groundingValidated?: boolean;
}): HybridArchitectureMeta {
  return {
    engine: '60/40-hybrid',
    deterministicShare: params.aiApplied ? 60 : 100,
    aiShare: params.aiApplied ? 40 : 0,
    provider: params.provider,
    groundingMode: params.groundingMode,
    groundingValidated: params.groundingValidated ?? true,
  };
}

function stemTokenDeterministic(raw: string): string {
  const clean = raw.toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (clean.length <= 4) return clean;
  const stripped = clean.replace(
    /(?:izations?|ations?|izing|izes|ized|ingly|ments?|ness|ities|ity|ives?|ies|ing|ied|ed|ers?|es|s)$/,
    ''
  );
  return stripped.length >= 4 ? stripped : clean;
}

/**
 * Shared 60% deterministic study-material loader & user-isolation boundary.
 * Used across Chat, AI Tutor, Summarizer, and Topic+Library Quiz/Exam pipelines.
 */
export async function loadAuthorizedStudyContext(params: {
  documentContext?: SharedDocumentInput | null;
  studyMaterials?: SharedStudyMaterialInput[] | null;
  attachedDocumentId?: string | null;
  userId?: string | null;
  authHeader?: string | string[];
}): Promise<SharedLoadedContext> {
  const verifiedAuth = await resolveAuthorizedUserFromBearer(params.authHeader);
  const effectiveUserId =
    verifiedAuth?.userId ||
    (typeof params.userId === 'string' && params.userId.trim()
      ? params.userId.trim()
      : 'local-user');

  const docsMap = new Map<string, IndexedDocumentRecord>();

  const hasAttachedDocument = Boolean(
    params.documentContext &&
      typeof params.documentContext.content === 'string' &&
      params.documentContext.content.trim().length > 0
  );

  // 1. Load authenticated user's uploaded study_materials from Supabase under RLS
  if (verifiedAuth) {
    let dbMaterials = await fetchAuthorizedUserMaterials(
      verifiedAuth.accessToken,
      verifiedAuth.userId
    );
    if (
      params.attachedDocumentId &&
      !hasAttachedDocument &&
      !dbMaterials.some((doc) => doc.id === params.attachedDocumentId)
    ) {
      dbMaterials = await fetchAuthorizedUserMaterials(
        verifiedAuth.accessToken,
        verifiedAuth.userId,
        true
      );
    }
    for (const doc of dbMaterials) {
      docsMap.set(doc.id, doc);
    }
  }

  // 2. Include caller-supplied studyMaterials only when authorized or in offline preview mode
  const allowCallerMaterials = !getSupabaseServerConfig() || Boolean(verifiedAuth);
  if (allowCallerMaterials && Array.isArray(params.studyMaterials)) {
    for (const mat of params.studyMaterials) {
      if (
        !mat ||
        typeof mat.id !== 'string' ||
        typeof mat.extractedText !== 'string' ||
        !mat.extractedText.trim()
      ) {
        continue;
      }
      if (mat.userId && mat.userId !== effectiveUserId) {
        continue;
      }
      if (!docsMap.has(mat.id)) {
        docsMap.set(mat.id, {
          id: mat.id,
          userId: effectiveUserId,
          title: (mat.title || 'Study Material').trim(),
          type: mat.materialType
            ? `Uploaded ${mat.materialType.toUpperCase()} Material`
            : 'Uploaded Study Material',
          extractedText: mat.extractedText,
        });
      }
    }
  }

  // 3. Register explicitly attached documentContext or resolve attachedDocumentId
  let attachedDocId: string | undefined;

  if (hasAttachedDocument && params.documentContext) {
    attachedDocId =
      (typeof params.documentContext.id === 'string' && params.documentContext.id.trim()) ||
      (typeof params.attachedDocumentId === 'string' && params.attachedDocumentId.trim()) ||
      `attached-${crypto
        .createHash('sha256')
        .update(params.documentContext.title || 'doc')
        .digest('hex')
        .slice(0, 12)}`;

    docsMap.set(attachedDocId, {
      id: attachedDocId,
      userId: effectiveUserId,
      title: (params.documentContext.title || 'Attached Study Material').trim(),
      type: params.documentContext.type || 'Attached Study Material',
      extractedText: params.documentContext.content,
    });
  } else if (typeof params.attachedDocumentId === 'string' && params.attachedDocumentId.trim()) {
    const candidateId = params.attachedDocumentId.trim();
    if (docsMap.has(candidateId)) {
      attachedDocId = candidateId;
    }
  }

  const allDocs = Array.from(docsMap.values());
  const allChunks: DocumentChunk[] = [];
  const docTitleById = new Map<string, string>();
  const docById = new Map<string, IndexedDocumentRecord>();
  let totalRawDocumentChars = 0;

  for (const doc of allDocs) {
    docTitleById.set(doc.id, doc.title);
    docById.set(doc.id, doc);
    totalRawDocumentChars += doc.extractedText.length;
    allChunks.push(...getOrBuildDocumentChunks(doc));
  }

  return {
    effectiveUserId,
    accessToken: verifiedAuth?.accessToken || null,
    attachedDocId,
    hasAttachedDocument,
    allDocs,
    docTitleById,
    docById,
    allChunks,
    totalRawDocumentChars,
  };
}

/**
 * Shared 60% deterministic hybrid passage retrieval with morphological stem fallback,
 * query expansion, cross-document search, and section sampling.
 */
export function runHybridPassageRetrieval(params: {
  context: SharedLoadedContext;
  retrievalQuery: string;
  topicKeywords: string[];
  relevanceFilter: (result: RetrievalResult) => boolean;
  candidatePoolSize: number;
  allowCrossDocFallback: boolean;
  allowStemFallback: boolean;
  stemMaxResults: number;
  stemScoreBase: number;
  allowOverviewSampling: boolean;
  overviewMaxChunks: number;
  overviewBaseScore: number;
  wantsBroadCoverage: boolean;
  defaultLimit: number;
  maxBroadLimit: number;
  broadScoreRatio: number;
  maxTotalChars: number;
  includeQueryExpansion?: boolean;
  overviewUseKeywords?: boolean;
}): {
  selectedResults: RetrievalResult[];
  targetLimit: number;
  runningChars: number;
  matchedDocs: IndexedDocumentRecord[];
  intelligenceBundle: { outlineBlock: string; structuredKnowledgeBlock: string } | null;
  highlights: string[];
} {
  const { context } = params;
  const expansionSourceDocs =
    context.attachedDocId && context.docById.has(context.attachedDocId)
      ? [context.docById.get(context.attachedDocId)!]
      : context.allDocs;

  const expandedTerms =
    params.includeQueryExpansion && params.topicKeywords.length > 0
      ? extractDocumentQueryExpansionTerms(expansionSourceDocs, params.retrievalQuery, 10)
      : undefined;

  let candidates = retrieveRelevantPassages(
    params.retrievalQuery,
    context.allChunks,
    context.effectiveUserId,
    context.attachedDocId,
    params.candidatePoolSize,
    expandedTerms ? { expandedTerms } : undefined
  ).filter(params.relevanceFilter);

  if (
    candidates.length === 0 &&
    params.allowCrossDocFallback &&
    context.attachedDocId &&
    context.allDocs.length > 1
  ) {
    candidates = retrieveRelevantPassages(
      params.retrievalQuery,
      context.allChunks,
      context.effectiveUserId,
      undefined,
      params.candidatePoolSize,
      expandedTerms ? { expandedTerms } : undefined
    ).filter(params.relevanceFilter);
  }

  // Stem-tolerant fallback scoped to explicitly attached document
  if (
    candidates.length === 0 &&
    params.allowStemFallback &&
    context.attachedDocId &&
    params.topicKeywords.length > 0
  ) {
    const specificTerms = params.topicKeywords
      .map((kw) => kw.toLowerCase())
      .filter((kw) => kw.length >= 3 && !GENERIC_CROSS_DISCIPLINE_TERMS.has(kw));

    if (specificTerms.length > 0) {
      const attachedChunks = context.allChunks.filter(
        (c) => c.documentId === context.attachedDocId
      );
      const minRequiredMatches = specificTerms.length <= 2 ? 1 : 2;
      const stemScored = attachedChunks
        .map((chunk) => {
          const docWords =
            `${chunk.sectionHeading || ''} ${chunk.originalText}`
              .toLowerCase()
              .match(/[a-z0-9]{3,}/g) || [];
          const docStemSet = new Set(docWords.map((w) => stemTokenDeterministic(w)));
          const matchedKeywords = specificTerms.filter((kw) => {
            const qStem = stemTokenDeterministic(kw);
            if (docStemSet.has(kw) || docStemSet.has(qStem)) return true;
            if (qStem.length >= 6) {
              for (const dStem of docStemSet) {
                if (
                  dStem.length >= 6 &&
                  Math.abs(dStem.length - qStem.length) <= 3 &&
                  (dStem.startsWith(qStem.slice(0, 6)) || qStem.startsWith(dStem.slice(0, 6)))
                ) {
                  return true;
                }
              }
            }
            return false;
          });
          return {
            chunk,
            matchedCount: matchedKeywords.length,
            coverage: matchedKeywords.length / specificTerms.length,
            matchedKeywords,
          };
        })
        .filter((item) => item.matchedCount >= minRequiredMatches && item.coverage >= 0.34)
        .sort((a, b) => b.matchedCount - a.matchedCount || b.coverage - a.coverage)
        .slice(0, params.stemMaxResults);

      if (stemScored.length > 0) {
        candidates = stemScored.map((item, idx) => ({
          chunk: item.chunk,
          score: Number((params.stemScoreBase + item.matchedCount * 0.4 - idx * 0.08).toFixed(2)),
          matchedKeywords: item.matchedKeywords,
        }));
      }
    }
  }

  // Overview / attached-doc structural spread sampling
  if (candidates.length === 0 && params.allowOverviewSampling && context.attachedDocId) {
    const docChunks = context.allChunks.filter(
      (c) => c.documentId === context.attachedDocId && c.userId === context.effectiveUserId
    );
    const sampled: DocumentChunk[] = [];
    if (docChunks.length <= params.overviewMaxChunks) {
      sampled.push(...docChunks);
    } else {
      const denom = Math.max(1, params.overviewMaxChunks - 1);
      const step = Math.max(1, Math.floor((docChunks.length - 1) / denom));
      for (let i = 0; i < docChunks.length && sampled.length < params.overviewMaxChunks; i += step) {
        sampled.push(docChunks[i]);
      }
    }
    candidates = sampled.map((chunk, idx) => ({
      chunk,
      score: Number((params.overviewBaseScore - idx * 0.1).toFixed(2)),
      matchedKeywords: params.overviewUseKeywords ? chunk.keywords.slice(0, 3) : ['overview'],
    }));
  }

  let targetLimit = params.defaultLimit;
  if (params.wantsBroadCoverage && candidates.length > params.defaultLimit) {
    const topScore = candidates[0].score;
    const maxAllowed = Math.min(params.maxBroadLimit, candidates.length);
    for (let idx = params.defaultLimit; idx < maxAllowed; idx++) {
      if (candidates[idx].score >= topScore * params.broadScoreRatio) {
        targetLimit = idx + 1;
      } else {
        break;
      }
    }
  }

  const selectedResults: RetrievalResult[] = [];
  let runningChars = 0;

  for (const cand of candidates.slice(0, targetLimit)) {
    const textLen = cand.chunk.originalText.length;
    if (selectedResults.length > 0 && runningChars + textLen > params.maxTotalChars) {
      break;
    }
    selectedResults.push(cand);
    runningChars += textLen;
  }

  const matchedDocIds = Array.from(new Set(selectedResults.map((r) => r.chunk.documentId)));
  const matchedDocs = matchedDocIds
    .map((id) => context.docById.get(id))
    .filter((d): d is IndexedDocumentRecord => Boolean(d));

  const intelligenceBundle =
    matchedDocs.length > 0
      ? buildStructuredRagIntelligence(matchedDocs, params.retrievalQuery, 2000)
      : null;

  const highlights =
    matchedDocs.length > 0
      ? extractMatchingStructuredHighlights(matchedDocs, params.retrievalQuery, 2)
      : [];

  return {
    selectedResults,
    targetLimit,
    runningChars,
    matchedDocs,
    intelligenceBundle,
    highlights,
  };
}

// ============================================================================
// 60/40 HYBRID SUMMARIZATION ORCHESTRATOR
// ============================================================================

export function validateSummaryEnhancementText(
  aiText: string,
  basePoints: string[],
  sourceTextLower: string
): string {
  if (!aiText) return '';
  const cleaned = stripSummarySourceAndPageRefs(aiText)
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length < 12) return '';

  const aiTokens = contentTokens(cleaned);
  if (aiTokens.size === 0) return '';

  const sourceUnion = new Set<string>();
  for (const pt of basePoints) {
    for (const tok of contentTokens(pt)) sourceUnion.add(tok);
  }
  for (const tok of contentTokens(sourceTextLower)) sourceUnion.add(tok);

  const { jaccard, containment } = tokenSimilarity(aiTokens, sourceUnion);
  if (jaccard < 0.08 && containment < 0.14 && aiTokens.size >= 5) {
    return '';
  }
  return cleaned;
}

export async function executeHybridSummaryGeneration(params: {
  title: string;
  subjectArea: string;
  extractedText: string;
  summaryLevel: SummaryLevel;
  buildDeterministicSummary: (
    title: string,
    subjectArea: string,
    extractedText: string,
    summaryLevel: SummaryLevel
  ) => Omit<StructuredSummary, 'id' | 'userId' | 'materialId' | 'createdAt' | 'updatedAt'>;
  renderMarkdown: (
    summary: Omit<StructuredSummary, 'id' | 'userId' | 'materialId' | 'markdown' | 'createdAt' | 'updatedAt'>
  ) => string;
}): Promise<
  Omit<StructuredSummary, 'id' | 'userId' | 'materialId' | 'createdAt' | 'updatedAt'>
> {
  // Stage 1 (60% Deterministic Engine): Full extraction, hierarchy reconstruction,
  // definitions, formulas, classifications, processes, distinctions, tables, & validation.
  const baseSummary = params.buildDeterministicSummary(
    params.title,
    params.subjectArea,
    params.extractedText,
    params.summaryLevel
  );

  if (baseSummary.wordCount === 0 || baseSummary.mainConcepts.length === 0) {
    return {
      ...baseSummary,
      hybridArchitecture: buildHybridArchitectureMeta({
        provider: 'deterministic-engine',
        aiApplied: false,
        groundingMode: 'document',
        groundingValidated: true,
      }),
    };
  }

  // Respect offline / unconfigured environments gracefully (never hallucinate when no AI key exists)
  if (!isGroqConfigured() && !isGeminiConfigured()) {
    return {
      ...baseSummary,
      generationMode: 'extractive',
      hybridArchitecture: buildHybridArchitectureMeta({
        provider: 'deterministic-engine',
        aiApplied: false,
        groundingMode: 'document',
        groundingValidated: true,
      }),
    };
  }

  try {
    const levelInstruction =
      params.summaryLevel === 'short'
        ? 'Mode: SHORT — Keep enhancements razor-sharp (1-2 sentence overview, 1 concise clarification per top concept, max 3 key takeaways).'
        : params.summaryLevel === 'simple'
          ? 'Mode: SIMPLE — Rewrite clarifications in plain, beginner-friendly academic language with concrete analogies where appropriate while remaining strictly accurate.'
          : params.summaryLevel === 'comprehensive'
            ? 'Mode: COMPREHENSIVE — Provide deep university-level conceptual syntheses connecting mechanisms, definitions, classifications, and distinctions across sections.'
            : 'Mode: DETAILED — Provide thorough, clear academic clarifications connecting cause-and-effect and core relationships.';

    const aiSystemPrompt = `You are Brainstine's 40% AI Synthesis Layer working on top of Brainstine's 60% Deterministic Document Intelligence Engine for a student studying ${baseSummary.subjectArea}.
${levelInstruction}
Strict Rules:
- Understand the relationships across main topics, subtopics, classifications, definitions, and processes in the extracted document structure.
- Improve readability, conceptual flow, and clarity without inventing any unsupported fact, formula, statistic, or heading.
- Never mention "PDF", "document", "page number", filenames, or "AI".
Return a valid JSON object:
{
  "enhancedOverview": "Cohesive 2-4 sentence academic overview synthesized from all sections.",
  "conceptEnhancements": [
    {
      "heading": "Exact heading matching one in mainConcepts",
      "polishedClarification": "Clear conceptual synthesis linking the points under this topic."
    }
  ],
  "difficultClarifications": [
    {
      "concept": "Exact concept matching difficultConceptExplanations",
      "plainExplanation": "Intuitive plain-language explanation grounded in source context."
    }
  ],
  "enhancedTakeaways": ["Concise synthesized takeaway 1", "Takeaway 2", "Takeaway 3"]
}`;

    const structuredOutline = JSON.stringify({
      title: baseSummary.title,
      subject: baseSummary.subjectArea,
      summaryLevel: baseSummary.summaryLevel,
      overview: baseSummary.topicOverview,
      headings: baseSummary.mainConcepts.slice(0, 14).map((c) => ({
        heading: c.heading,
        points: c.sourcePoints.slice(0, 6),
        subsections: (c.subsections || []).slice(0, 6).map((s) => ({
          heading: s.heading,
          points: s.points.slice(0, 4),
        })),
      })),
      definitions: baseSummary.importantDefinitions
        .slice(0, 12)
        .map((d) => ({ term: d.term, def: d.definition })),
      difficultConcepts: baseSummary.difficultConceptExplanations
        .slice(0, 6)
        .map((d) => ({ concept: d.concept, sourceContext: d.sourceContext })),
      classifications: (baseSummary.classificationsAndTypes || [])
        .slice(0, 6)
        .map((cl) => ({ topic: cl.topic, types: cl.types.map((t) => t.name) })),
      takeaways: baseSummary.keyTakeaways.slice(0, 6),
    });

    const userPrompt = `Synthesize and clarify the following validated 60% document structure without adding unsupported claims:\n${structuredOutline}`;
    const aiResult = await executeHybridAiRotation({
      systemInstruction: aiSystemPrompt,
      userPrompt,
      jsonMode: true,
      maxTokens: params.summaryLevel === 'comprehensive' ? 2800 : 2200,
      temperature: 0.2,
    });

    const parsed = parseAiJsonResponse<{
      enhancedOverview?: string;
      conceptEnhancements?: Array<{ heading: string; polishedClarification: string }>;
      difficultClarifications?: Array<{ concept: string; plainExplanation: string }>;
      enhancedTakeaways?: string[];
    }>(aiResult.text, 'hybrid_summary_synthesis');

    // Stage 3 (60% Deterministic Anti-Hallucination Validation Gate):
    const docOverviewPool = [
      baseSummary.topicOverview,
      ...baseSummary.mainConcepts.flatMap((c) => [c.heading, ...c.sourcePoints]),
      ...baseSummary.importantDefinitions.map((d) => `${d.term} ${d.definition}`),
    ]
      .join(' ')
      .toLowerCase();

    const validatedOverview =
      parsed.enhancedOverview && parsed.enhancedOverview.length >= 25
        ? validateSummaryEnhancementText(
            parsed.enhancedOverview,
            [baseSummary.topicOverview],
            docOverviewPool
          ) || baseSummary.topicOverview
        : baseSummary.topicOverview;

    const enhancedMainConcepts = baseSummary.mainConcepts.map((concept) => {
      const match = parsed.conceptEnhancements?.find(
        (ce) =>
          typeof ce?.heading === 'string' &&
          ce.heading.trim().toLowerCase() === concept.heading.trim().toLowerCase()
      );
      const rawClarification = match?.polishedClarification || '';
      const sourceTextPool = [
        concept.heading,
        ...concept.sourcePoints,
        ...(concept.subsections?.flatMap((s) => [s.heading, ...s.points]) || []),
      ]
        .join(' ')
        .toLowerCase();
      const validatedClarification = validateSummaryEnhancementText(
        rawClarification,
        concept.sourcePoints,
        sourceTextPool
      );
      return {
        ...concept,
        ...(validatedClarification ? { aiClarification: validatedClarification } : {}),
      };
    });

    const enhancedDifficult = baseSummary.difficultConceptExplanations.map((item) => {
      const match = parsed.difficultClarifications?.find(
        (dc) =>
          typeof dc?.concept === 'string' &&
          dc.concept.trim().toLowerCase() === item.concept.trim().toLowerCase()
      );
      if (!match?.plainExplanation) return item;
      const validatedPlain = validateSummaryEnhancementText(
        match.plainExplanation,
        [item.sourceContext, item.plainExplanation],
        `${item.concept} ${item.sourceContext} ${docOverviewPool}`.toLowerCase()
      );
      return validatedPlain ? { ...item, plainExplanation: validatedPlain } : item;
    });

    const validatedTakeaways = Array.isArray(parsed.enhancedTakeaways)
      ? parsed.enhancedTakeaways
          .map((t) =>
            typeof t === 'string'
              ? validateSummaryEnhancementText(t, baseSummary.keyTakeaways, docOverviewPool)
              : ''
          )
          .filter(Boolean)
      : [];

    const finalTakeaways =
      validatedTakeaways.length > 0 ? validatedTakeaways : baseSummary.keyTakeaways;

    const preMarkdown = {
      ...baseSummary,
      topicOverview: validatedOverview,
      mainConcepts: enhancedMainConcepts,
      difficultConceptExplanations: enhancedDifficult,
      keyTakeaways: finalTakeaways,
      generationMode: 'ai' as const,
      hybridArchitecture: buildHybridArchitectureMeta({
        provider: aiResult.provider,
        aiApplied: true,
        groundingMode: 'document',
        groundingValidated: true,
      }),
    };

    const markdown = params.renderMarkdown(preMarkdown);
    const updatedWordCount = markdown
      .replace(/[#>*`|_\-]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    return {
      ...preMarkdown,
      wordCount: Math.max(baseSummary.wordCount, updatedWordCount),
      markdown,
    };
  } catch (err) {
    logServerWarn(
      'summaries.hybrid.fallback',
      'AI synthesis failed; returning validated 60% deterministic extractive summary',
      { error: err instanceof Error ? err.message : String(err) }
    );
    return {
      ...baseSummary,
      generationMode: 'extractive',
      hybridArchitecture: buildHybridArchitectureMeta({
        provider: 'deterministic-fallback',
        aiApplied: false,
        groundingMode: 'document',
        groundingValidated: true,
      }),
    };
  }
}

// ============================================================================
// 60/40 HYBRID QUIZ & EXAM GENERATION (DOCUMENT + INDEPENDENT TOPIC MODES)
// ============================================================================

const COGNITIVE_BAND_SET = new Set<QuizCognitiveBand>([
  'knowledge',
  'comprehension',
  'application',
  'analysis',
]);

const QUESTION_CATEGORY_SET = new Set<QuizQuestionCategory>([
  'definition',
  'conceptual',
  'application',
  'scenario',
  'analytical',
  'comparison',
  'cause_effect',
  'problem_solving',
  'process',
  'classification',
]);

interface RawAiQuizItem {
  question?: unknown;
  options?: unknown;
  correctOptionIndex?: unknown;
  correctAnswer?: unknown;
  explanation?: unknown;
  topicTag?: unknown;
  cognitiveBand?: unknown;
  questionCategory?: unknown;
}

/**
 * 60% Deterministic Validation, Anti-Hallucination Filtering, Answer Sync,
 * Cognitive Balancing, and Fisher-Yates Shuffling for ANY candidate questions.
 */
export function validateAndFinalizeQuizQuestions(params: {
  questions: QuizQuestion[];
  targetCount: number;
  difficulty: QuizDifficulty;
  groundingMode: 'document' | 'topic';
  sourceCorpusTokens?: Set<string>;
  defaultTopicTag: string;
  shuffle: boolean;
  shuffleFn?: <T extends {
    id: string;
    number?: number;
    options?: string[];
    correctOptionIndex?: number;
    expectedAnswer?: string;
  }>(
    questions: T[]
  ) => T[];
}): QuizQuestion[] {
  const seenStemFingerprints = new Set<string>();
  const seenStemTokens: Set<string>[] = [];
  const validated: QuizQuestion[] = [];

  for (let i = 0; i < params.questions.length; i++) {
    const raw = params.questions[i];
    if (!raw || typeof raw.question !== 'string') continue;

    const cleanStem = stripSummarySourceAndPageRefs(raw.question).replace(/\s+/g, ' ').trim();
    if (cleanStem.length < 16) continue;
    if (!Array.isArray(raw.options) || raw.options.length < 4) continue;

    const cleanOptsRaw = raw.options
      .slice(0, 4)
      .map((o) => stripSummarySourceAndPageRefs(String(o ?? '')).replace(/\s+/g, ' ').trim());

    if (cleanOptsRaw.some((o) => o.length === 0)) continue;
    if (new Set(cleanOptsRaw.map((o) => o.toLowerCase())).size !== 4) continue;

    // Resolve and synchronize correctOptionIndex and expectedAnswer
    let correctIdx =
      typeof raw.correctOptionIndex === 'number' &&
      Number.isInteger(raw.correctOptionIndex) &&
      raw.correctOptionIndex >= 0 &&
      raw.correctOptionIndex < 4
        ? raw.correctOptionIndex
        : -1;

    if (correctIdx === -1 && typeof raw.expectedAnswer === 'string' && raw.expectedAnswer.trim()) {
      const targetLower = stripSummarySourceAndPageRefs(raw.expectedAnswer).trim().toLowerCase();
      correctIdx = cleanOptsRaw.findIndex((opt) => opt.toLowerCase() === targetLower);
    }
    if (correctIdx < 0 || correctIdx >= 4) continue;

    // Anti-hallucination verification gate for document-grounded AI questions
    const stemTokens = contentTokens(cleanStem);
    if (params.groundingMode === 'document' && params.sourceCorpusTokens && params.sourceCorpusTokens.size > 0) {
      const combinedTokens = contentTokens(`${cleanStem} ${cleanOptsRaw[correctIdx]}`);
      const { containment } = tokenSimilarity(combinedTokens, params.sourceCorpusTokens);
      if (containment < 0.18 && combinedTokens.size >= 4) {
        continue;
      }
    }

    // Deduplicate against previously accepted questions
    const stemFp = cleanStem.toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (seenStemFingerprints.has(stemFp)) continue;

    const isNearDup = seenStemTokens.some((prev) => {
      const sim = tokenSimilarity(stemTokens, prev);
      return sim.jaccard >= 0.72 || sim.containment >= 0.88;
    });
    if (isNearDup) continue;

    seenStemFingerprints.add(stemFp);
    seenStemTokens.push(stemTokens);

    const band: QuizCognitiveBand =
      raw.cognitiveBand && COGNITIVE_BAND_SET.has(raw.cognitiveBand)
        ? raw.cognitiveBand
        : params.difficulty === 'easy'
          ? 'knowledge'
          : params.difficulty === 'advanced'
            ? 'analysis'
            : 'comprehension';

    const category: QuizQuestionCategory =
      raw.questionCategory && QUESTION_CATEGORY_SET.has(raw.questionCategory)
        ? raw.questionCategory
        : 'conceptual';

    const cleanTopicRaw = raw.topicTag
      ? stripSummarySourceAndPageRefs(raw.topicTag)
          .replace(/\b(?:page|p\.?)\s*\d+\s*[-:–—|]*\s*/gi, '')
          .replace(/^[-:–—|\s]+/, '')
          .trim()
      : '';
    const topicTag =
      cleanTopicRaw && !/^(?:page\s*\d+|p\.\s*\d+)$/i.test(cleanTopicRaw)
        ? cleanTopicRaw
        : params.defaultTopicTag;

    const cleanExplanation = stripSummarySourceAndPageRefs(
      String(raw.explanation || `The correct answer is ${cleanOptsRaw[correctIdx]}.`)
    ).trim();

    validated.push({
      id: raw.id || `q-${validated.length + 1}`,
      number: validated.length + 1,
      type: 'objective',
      question: cleanStem,
      options: cleanOptsRaw,
      correctOptionIndex: correctIdx,
      expectedAnswer: cleanOptsRaw[correctIdx],
      maxMarks: Math.max(1, Number(raw.maxMarks) || 1),
      explanation: cleanExplanation,
      topicTag,
      cognitiveBand: band,
      questionCategory: category,
    });
  }

  const bounded = validated.slice(0, params.targetCount);
  const finalOrdered =
    params.shuffle && params.shuffleFn ? params.shuffleFn(bounded) : bounded;

  return finalOrdered.map((q, idx) => ({
    ...q,
    id: `q-${idx + 1}`,
    number: idx + 1,
  }));
}

function parseAiQuizBatch(
  rawJsonText: string,
  defaultTopicTag: string,
  defaultBand: QuizCognitiveBand
): QuizQuestion[] {
  const parsed = parseAiJsonResponse<{ questions?: RawAiQuizItem[] }>(
    rawJsonText,
    'hybrid_quiz_generation'
  );
  if (!Array.isArray(parsed.questions)) return [];

  const out: QuizQuestion[] = [];
  for (let idx = 0; idx < parsed.questions.length; idx++) {
    const item = parsed.questions[idx];
    if (!item || typeof item.question !== 'string' || !Array.isArray(item.options)) continue;
    const opts = item.options.map((o) => String(o ?? '').trim()).filter(Boolean);
    if (opts.length < 4) continue;

    let correctIdx =
      typeof item.correctOptionIndex === 'number' &&
      Number.isInteger(item.correctOptionIndex) &&
      item.correctOptionIndex >= 0 &&
      item.correctOptionIndex < 4
        ? item.correctOptionIndex
        : -1;

    if (correctIdx === -1 && typeof item.correctAnswer === 'string') {
      const caLower = item.correctAnswer.trim().toLowerCase();
      correctIdx = opts.slice(0, 4).findIndex((o) => o.toLowerCase() === caLower);
    }
    if (correctIdx < 0 || correctIdx > 3) {
      correctIdx = 0;
    }

    const rawBand = String(item.cognitiveBand || '').toLowerCase() as QuizCognitiveBand;
    const cognitiveBand = COGNITIVE_BAND_SET.has(rawBand) ? rawBand : defaultBand;

    const rawCat = String(item.questionCategory || '').toLowerCase() as QuizQuestionCategory;
    const questionCategory = QUESTION_CATEGORY_SET.has(rawCat) ? rawCat : 'conceptual';

    out.push({
      id: `ai-q-${idx + 1}`,
      number: idx + 1,
      type: 'objective',
      question: item.question.trim(),
      options: opts.slice(0, 4),
      correctOptionIndex: correctIdx,
      expectedAnswer: opts[correctIdx],
      maxMarks: 1,
      explanation:
        typeof item.explanation === 'string' && item.explanation.trim().length > 5
          ? item.explanation.trim()
          : `The verified answer is ${opts[correctIdx]}.`,
      topicTag:
        typeof item.topicTag === 'string' && item.topicTag.trim().length >= 2
          ? item.topicTag.trim()
          : defaultTopicTag,
      cognitiveBand,
      questionCategory,
    });
  }
  return out;
}

async function generateAiTopicQuestionsBatched(params: {
  topicTitle: string;
  subjectArea: string;
  questionCount: number;
  difficulty: QuizDifficulty;
  assessmentMode: 'practice' | 'exam';
  optionalContextExcerpt?: string;
}): Promise<{ questions: QuizQuestion[]; provider: string }> {
  const BATCH_SIZE = 20;
  const collected: QuizQuestion[] = [];
  const usedStems: string[] = [];
  let lastProvider = 'groq-key1';

  const difficultyGuidance =
    params.difficulty === 'easy'
      ? 'Difficulty EASY: emphasize foundational definitions, core facts, and recognition (mostly "knowledge" and "comprehension" bands).'
      : params.difficulty === 'intermediate'
        ? 'Difficulty INTERMEDIATE: emphasize conceptual mechanisms, comparisons, cause-effect, and practical problem solving ("comprehension" and "application" bands).'
        : params.difficulty === 'advanced'
          ? 'Difficulty ADVANCED: emphasize rigorous scenario diagnosis, multi-step synthesis, edge cases, quantitative reasoning, and analytical distinctions ("application" and "analysis" bands).'
          : 'Difficulty MIXED: balance evenly across recall, comprehension, application, and analysis bands.';

  const defaultBand: QuizCognitiveBand =
    params.difficulty === 'easy'
      ? 'knowledge'
      : params.difficulty === 'advanced'
        ? 'analysis'
        : 'comprehension';

  const maxBatches = Math.ceil(params.questionCount / BATCH_SIZE) + 1;
  for (let b = 0; b < maxBatches && collected.length < params.questionCount; b++) {
    const remaining = params.questionCount - collected.length;
    const askCount = Math.min(BATCH_SIZE, remaining + (remaining <= 5 ? 0 : 2));

    const sysPrompt = `You are Brainstine's 40% Academic Assessment AI Generator collaborating with our 60% deterministic validation, blueprint, and Fisher-Yates randomization engine.
Generate exactly ${askCount} rigorous, accurate, unique multiple-choice questions on the academic topic "${params.topicTitle}" (Subject: ${params.subjectArea}).
Mode: ${params.assessmentMode === 'exam' ? 'Timed University Examination (cover multiple distinct subtopics cleanly)' : 'Interactive Practice Quiz'}.
${difficultyGuidance}

CRITICAL QUALITY RULES:
1. Every question MUST be academically accurate, unambiguous, self-contained, and have exactly 4 plausible, distinct options.
2. NEVER use "All of the above" or "None of the above" unless strictly necessary, and NEVER repeat the same question stem or test the identical fact twice.
3. Spread correct answers naturally across option indices 0, 1, 2, and 3 (our 60% engine also applies Fisher-Yates shuffling).
4. Include a clear educational "explanation" explaining WHY the correct option is right and why key distractors are wrong.
5. Tag each question with a concise academic subtopic in "topicTag" (2-5 words, never "Page 1"), "cognitiveBand" ("knowledge"|"comprehension"|"application"|"analysis"), and "questionCategory" ("definition"|"conceptual"|"application"|"scenario"|"analytical"|"comparison"|"cause_effect"|"problem_solving"|"process"|"classification").
Return strict JSON:
{
  "questions": [
    {
      "question": "Question text?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctOptionIndex": 0,
      "explanation": "Concise explanation of correct reasoning and why alternatives fail.",
      "topicTag": "Subtopic Name",
      "cognitiveBand": "application",
      "questionCategory": "conceptual"
    }
  ]
}`;

    const avoidBlock =
      usedStems.length > 0
        ? `\n\nDo NOT repeat or paraphrase any of these already-generated questions:\n- ${usedStems
            .slice(-30)
            .join('\n- ')}`
        : '';

    const contextBlock = params.optionalContextExcerpt
      ? `\n\nStudent Study Reference Context (incorporate where helpful alongside curriculum knowledge):\n${params.optionalContextExcerpt.slice(0, 3500)}`
      : '';

    const userPrompt = `Topic: "${params.topicTitle}"\nRequested batch count: ${askCount} unique MCQs.${contextBlock}${avoidBlock}`;

    const res = await executeHybridAiRotation({
      systemInstruction: sysPrompt,
      userPrompt,
      jsonMode: true,
      maxTokens: 3600,
      temperature: 0.35,
      skipCache: b > 0,
    });

    lastProvider = res.provider;
    const batch = parseAiQuizBatch(
      res.text,
      stripSourceFilenameFromTitle(params.topicTitle),
      defaultBand
    );
    if (batch.length === 0) break;

    for (const q of batch) {
      collected.push(q);
      usedStems.push(q.question.slice(0, 120));
    }
  }

  return { questions: collected, provider: lastProvider };
}

async function generateAiDocumentQuestions(params: {
  title: string;
  subjectArea: string;
  sourceExcerpt: string;
  needCount: number;
  difficulty: QuizDifficulty;
  assessmentMode: 'practice' | 'exam';
  existingStems: string[];
}): Promise<{ questions: QuizQuestion[]; provider: string }> {
  const BATCH_SIZE = 18;
  const askCount = Math.min(BATCH_SIZE, Math.max(2, params.needCount));
  const defaultBand: QuizCognitiveBand =
    params.difficulty === 'easy'
      ? 'knowledge'
      : params.difficulty === 'advanced'
        ? 'analysis'
        : 'comprehension';

  const sysPrompt = `You are Brainstine's 40% Document-Grounded AI Assessment Engine working alongside our 60% deterministic extractor, solver, and anti-hallucination verifier.
Generate up to ${askCount} high-yield academic multiple-choice questions for "${params.title}" (${params.subjectArea}, difficulty: ${params.difficulty}, mode: ${params.assessmentMode}).

STRICT DOCUMENT GROUNDING RULES:
1. Every question, correct option, and explanation MUST be strictly supported by the provided study document text. NEVER invent external facts, numbers, or concepts absent from the excerpt.
2. Focus on rich conceptual scenarios, cause-and-effect, comparisons, applications, and mechanism synthesis that complement direct factual recall.
3. Provide exactly 4 unique plausible options, accurate "correctOptionIndex" (0..3), concise educational "explanation", clean subtopic "topicTag" (NEVER use "Page N" or filenames), valid "cognitiveBand", and valid "questionCategory".
4. Do NOT duplicate any of the existing questions listed below.
Return valid JSON:
{
  "questions": [
    {
      "question": "Question text?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctOptionIndex": 0,
      "explanation": "Grounded explanation without mentioning page numbers or filenames.",
      "topicTag": "Subtopic Name",
      "cognitiveBand": "analysis",
      "questionCategory": "scenario"
    }
  ]
}`;

  const existingBlock =
    params.existingStems.length > 0
      ? `\n\nExisting questions (do NOT duplicate or paraphrase):\n- ${params.existingStems
          .slice(0, 25)
          .join('\n- ')}`
      : '';

  const userPrompt = `Study Material Excerpt:\n${params.sourceExcerpt.slice(0, 9000)}${existingBlock}`;

  const res = await executeHybridAiRotation({
    systemInstruction: sysPrompt,
    userPrompt,
    jsonMode: true,
    maxTokens: 3200,
    temperature: 0.25,
  });

  return {
    questions: parseAiQuizBatch(
      res.text,
      stripSourceFilenameFromTitle(params.title) || params.subjectArea,
      defaultBand
    ),
    provider: res.provider,
  };
}

export async function executeHybridAssessmentGeneration(params: {
  sourceMode: QuizSourceMode;
  sourceText: string;
  topicTitle: string;
  questionCount: number;
  difficulty: QuizDifficulty;
  assessmentMode: 'practice' | 'exam';
  useLibraryContext?: boolean;
  userId?: string;
  accessToken?: string | null;
  deterministicGenerate: (
    text: string,
    count: number,
    difficulty: QuizDifficulty,
    options?: { assessmentMode?: 'practice' | 'exam'; title?: string; subjectArea?: string; shuffle?: boolean }
  ) => QuizQuestion[];
  buildBlueprint: (questions: QuizQuestion[]) => AssessmentBlueprint;
  shuffleQuestions: <T extends {
    id: string;
    number?: number;
    options?: string[];
    correctOptionIndex?: number;
    expectedAnswer?: string;
  }>(
    questions: T[]
  ) => T[];
  getTopicPrimer: (topicTitle: string) => string;
}): Promise<{
  questions: QuizQuestion[];
  subjectArea: string;
  blueprint: AssessmentBlueprint;
  hybridArchitecture: HybridArchitectureMeta;
}> {
  const cleanTitle = stripSourceFilenameFromTitle(params.topicTitle || 'Academic Assessment') || 'Academic Assessment';
  const cleanSource = normalizeText(params.sourceText || '');
  const aiAvailable = isGroqConfigured() || isGeminiConfigured();

  // Branch A: Topic-Based Generation Independent of Uploaded Documents
  if (params.sourceMode === 'topic' && cleanSource.length < 60) {
    let optionalLibraryExcerpt = '';
    if (params.useLibraryContext && params.accessToken && params.userId) {
      try {
        const userDocs = await fetchAuthorizedUserMaterials(params.accessToken, params.userId);
        if (userDocs.length > 0) {
          const chunks = userDocs.flatMap((d) => getOrBuildDocumentChunks(d));
          const hits = retrieveRelevantPassages(cleanTitle, chunks, params.userId, undefined, 6);
          if (hits.length > 0) {
            optionalLibraryExcerpt = hits
              .map((h) => h.chunk.originalText)
              .join('\n\n');
          }
        }
      } catch (err) {
        logServerWarn('quizzes.hybrid.library_lookup', 'Optional library lookup skipped', err);
      }
    }

    const inferredProfile = analyzeDocumentIntelligence(
      optionalLibraryExcerpt || cleanTitle,
      { title: cleanTitle }
    );
    const subjectArea = inferredProfile.subjectArea || 'General Studies';

    if (aiAvailable) {
      try {
        const aiResult = await generateAiTopicQuestionsBatched({
          topicTitle: cleanTitle,
          subjectArea,
          questionCount: params.questionCount,
          difficulty: params.difficulty,
          assessmentMode: params.assessmentMode,
          optionalContextExcerpt: optionalLibraryExcerpt || undefined,
        });

        let candidatePool = [...aiResult.questions];

        // If user opted into library grounding, weave verified deterministic document questions in (60/40 blend)
        if (optionalLibraryExcerpt.length >= 80) {
          const detFromLib = params.deterministicGenerate(
            optionalLibraryExcerpt,
            Math.max(2, Math.floor(params.questionCount * 0.4)),
            params.difficulty,
            {
              assessmentMode: params.assessmentMode,
              title: cleanTitle,
              subjectArea,
              shuffle: false,
            }
          );
          candidatePool = [...detFromLib, ...candidatePool];
        }

        const finalized = validateAndFinalizeQuizQuestions({
          questions: candidatePool,
          targetCount: params.questionCount,
          difficulty: params.difficulty,
          groundingMode: 'topic',
          defaultTopicTag: cleanTitle,
          shuffle: true,
          shuffleFn: params.shuffleQuestions,
        });

        if (finalized.length > 0) {
          return {
            questions: finalized,
            subjectArea,
            blueprint: params.buildBlueprint(finalized),
            hybridArchitecture: buildHybridArchitectureMeta({
              provider: aiResult.provider,
              aiApplied: true,
              groundingMode: 'topic',
              groundingValidated: true,
            }),
          };
        }
      } catch (err) {
        logServerWarn('quizzes.hybrid.topic_ai_fallback', 'Topic AI generation failed, falling back to deterministic primer engine', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // Deterministic offline fallback for Topic mode
    const fallbackText =
      optionalLibraryExcerpt.length >= 60 ? optionalLibraryExcerpt : params.getTopicPrimer(cleanTitle);
    const detFallback = params.deterministicGenerate(
      fallbackText,
      params.questionCount,
      params.difficulty,
      {
        assessmentMode: params.assessmentMode,
        title: cleanTitle,
        subjectArea,
        shuffle: true,
      }
    );

    const finalizedFallback = validateAndFinalizeQuizQuestions({
      questions: detFallback,
      targetCount: params.questionCount,
      difficulty: params.difficulty,
      groundingMode: 'topic',
      defaultTopicTag: cleanTitle,
      shuffle: false,
      shuffleFn: params.shuffleQuestions,
    });

    return {
      questions: finalizedFallback,
      subjectArea,
      blueprint: params.buildBlueprint(finalizedFallback),
      hybridArchitecture: buildHybridArchitectureMeta({
        provider: 'deterministic-fallback',
        aiApplied: false,
        groundingMode: 'topic',
        groundingValidated: true,
      }),
    };
  }

  // Branch B: Document-Based 60/40 Hybrid Generation (Material, Summary, Upload, Pasted Text, or explicit Topic text)
  const effectiveDocText = cleanSource || params.getTopicPrimer(cleanTitle);
  const profile = analyzeDocumentIntelligence(effectiveDocText, { title: cleanTitle });
  const subjectArea = profile.subjectArea || 'General Studies';

  // Stage 1 (60% Deterministic Engine): Build grounded definition, calculation, table, causal, & process questions
  const deterministicQuestions = params.deterministicGenerate(
    effectiveDocText,
    params.questionCount,
    params.difficulty,
    {
      assessmentMode: params.assessmentMode,
      title: cleanTitle,
      subjectArea,
      shuffle: false,
    }
  );

  // Respect brief-document anti-fabrication guard: short documents (e.g., < 75 alpha words / <= 3 sentences)
  // must stay strictly bounded rather than letting AI extrapolate 25 questions out of 2 sentences.
  const maxGroundedQuestionsForDoc = Math.max(
    deterministicQuestions.length,
    Math.min(
      params.questionCount,
      profile.quality.alphaWordCount < 75
        ? Math.max(2, Math.min(6, profile.units.length + 1))
        : Math.max(deterministicQuestions.length, Math.ceil(profile.units.length * 1.4))
    )
  );

  let mergedPool: QuizQuestion[] = [...deterministicQuestions];
  let aiApplied = false;
  let aiProvider = 'deterministic-engine';

  const shouldInvokeAiSupplement =
    aiAvailable &&
    profile.quality.alphaWordCount >= 60 &&
    (deterministicQuestions.length < maxGroundedQuestionsForDoc || params.questionCount >= 5);

  if (shouldInvokeAiSupplement) {
    try {
      // Sample representative passages across the whole document so AI covers early, middle, and late sections
      const docLen = effectiveDocText.length;
      const docExcerpt =
        docLen <= 8500
          ? effectiveDocText
          : [
              effectiveDocText.slice(0, 3200),
              effectiveDocText.slice(Math.floor(docLen * 0.45), Math.floor(docLen * 0.45) + 2800),
              effectiveDocText.slice(docLen - 2500),
            ].join('\n\n---\n\n');

      // Blend ~60% deterministic + ~40% AI reasoning/application questions
      const desiredAiShare = Math.max(
        params.questionCount - deterministicQuestions.length,
        Math.min(18, Math.round(params.questionCount * 0.4))
      );
      const boundedAiAsk = Math.min(
        desiredAiShare,
        Math.max(0, maxGroundedQuestionsForDoc - Math.floor(deterministicQuestions.length * 0.6))
      );

      if (boundedAiAsk >= 2) {
        const aiOut = await generateAiDocumentQuestions({
          title: cleanTitle,
          subjectArea,
          sourceExcerpt: docExcerpt,
          needCount: boundedAiAsk,
          difficulty: params.difficulty,
          assessmentMode: params.assessmentMode,
          existingStems: deterministicQuestions.map((q) => q.question),
        });

        if (aiOut.questions.length > 0) {
          aiApplied = true;
          aiProvider = aiOut.provider;
          // Interleave: keep ~60% deterministic anchor + validated AI questions up to cap
          const detTarget = Math.min(
            deterministicQuestions.length,
            Math.max(
              params.questionCount - aiOut.questions.length,
              Math.ceil(params.questionCount * 0.6)
            )
          );
          mergedPool = [...deterministicQuestions.slice(0, detTarget), ...aiOut.questions];
        }
      }
    } catch (err) {
      logServerWarn(
        'quizzes.hybrid.doc_ai_fallback',
        'AI document question supplement failed; preserving 60% deterministic questions',
        { error: err instanceof Error ? err.message : String(err) }
      );
    }
  }

  const corpusTokens = contentTokens(effectiveDocText);
  const effectiveTarget = Math.min(params.questionCount, maxGroundedQuestionsForDoc);

  const finalized = validateAndFinalizeQuizQuestions({
    questions: mergedPool,
    targetCount: effectiveTarget,
    difficulty: params.difficulty,
    groundingMode: 'document',
    sourceCorpusTokens: corpusTokens,
    defaultTopicTag: cleanTitle,
    shuffle: true,
    shuffleFn: params.shuffleQuestions,
  });

  return {
    questions: finalized,
    subjectArea,
    blueprint: params.buildBlueprint(finalized),
    hybridArchitecture: buildHybridArchitectureMeta({
      provider: aiProvider,
      aiApplied,
      groundingMode: 'document',
      groundingValidated: true,
    }),
  };
}

// ============================================================================
// 60/40 HYBRID CHAT & PERSONAL AI TUTOR EXECUTION ORCHESTRATION
// ============================================================================

export function validateHybridConversationalReply(params: {
  reply: string;
  knowledgeSource: 'study_materials' | 'general_knowledge' | 'hybrid';
  availablePages?: number[];
}): string {
  let clean = stripInternalReasoning(params.reply || '')
    .replace(/\[\[(?:CHAT|TUTOR)_META:[\s\S]*$/gi, '')
    .trim();
  if (!clean) return '';

  // Deterministic anti-hallucination guard: if answered strictly from General Knowledge
  // without retrieved study passages, strip any accidentally hallucinated "(Page 3)" claims.
  if (params.knowledgeSource === 'general_knowledge' && (!params.availablePages || params.availablePages.length === 0)) {
    clean = clean
      .replace(/\(\s*(?:Page|p\.?)\s*\d+\s*\)/gi, '')
      .replace(/\[\s*Page\s*\d+\s*\]/gi, '')
      .replace(/ {2,}/g, ' ')
      .replace(/ +\n/g, '\n')
      .trim();
  }

  return clean;
}

export interface HybridAiContentPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

interface GeminiCandidatePartLike {
  text?: string;
  thought?: boolean;
}

interface GeminiResponseLike {
  text?: string;
  candidates?: Array<{
    content?: {
      parts?: GeminiCandidatePartLike[];
    };
  }>;
}

function extractCleanGeminiText(response: GeminiResponseLike | undefined, preserveJson = false): string {
  const parts = response?.candidates?.[0]?.content?.parts;
  let raw = '';
  if (Array.isArray(parts) && parts.length > 0) {
    raw = parts
      .filter((p) => !p?.thought && typeof p?.text === 'string')
      .map((p) => p.text ?? '')
      .join('');
  } else {
    raw = response?.text ?? '';
  }
  return preserveJson ? raw.trim() : stripInternalReasoning(raw);
}

/**
 * Shared 60/40 Hybrid Engine AI Provider Rotation Executor:
 * Priority Sequence: 1. Groq 1 -> 2. Groq 2 -> 3. Groq 3 -> 4. Gemini 3.1 Flash-Lite.
 * Multimodal image parts route directly to Gemini 3.1 Flash-Lite Vision.
 */
export async function executeHybridAiRotation(params: {
  parts?: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  systemInstruction: string;
  geminiSystemInstruction?: string;
  userPrompt: string;
  jsonMode?: boolean;
  maxTokens?: number;
  temperature?: number;
  skipCache?: boolean;
  responseSchema?: Record<string, unknown>;
  externalSignal?: AbortSignal;
}): Promise<{ text: string; provider: string; modelId: string }> {
  const hasImage = Boolean(params.parts?.some((p) => 'inlineData' in p));

  const runGemini = async (): Promise<string> => {
    const ai = getGeminiClient();
    const { result: response } = await runWithGeminiModel(
      (model, signal) =>
        ai.models.generateContent({
          model,
          contents: params.parts ? { parts: params.parts } : params.userPrompt,
          config: {
            systemInstruction: params.geminiSystemInstruction ?? params.systemInstruction,
            ...getModelThinkingConfig(ThinkingLevel.MINIMAL),
            abortSignal: signal,
            ...(typeof params.temperature === 'number' ? { temperature: params.temperature } : {}),
            ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
            ...(params.responseSchema ? { responseSchema: params.responseSchema as never } : {}),
          },
        }),
      { maxRetries: 2, timeoutMs: 55000, externalSignal: params.externalSignal }
    );
    const extracted = extractCleanGeminiText(response as GeminiResponseLike, Boolean(params.jsonMode));
    return extracted || (params.jsonMode ? '{}' : '');
  };

  if (!hasImage) {
    return runMasterAiGeneration({
      systemInstruction: params.systemInstruction,
      userPrompt: params.userPrompt,
      jsonMode: params.jsonMode,
      maxTokens: params.maxTokens,
      temperature: params.temperature,
      skipCache: params.skipCache,
      externalSignal: params.externalSignal,
      geminiFallback: runGemini,
    });
  }

  const text = await runGemini();
  return { text, provider: 'gemini-3.1-flash-lite-vision', modelId: AUTHORIZED_GEMINI_MODEL };
}

export async function generateStructuredAiOrVisionJson<T>(params: {
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  systemInstruction: string;
  jsonSystemInstruction: string;
  jsonUserPrompt: string;
  maxTokens: number;
  responseSchema: Record<string, unknown>;
}): Promise<{ text: string; provider: string }> {
  const res = await executeHybridAiRotation({
    parts: params.parts,
    systemInstruction: params.jsonSystemInstruction,
    geminiSystemInstruction: params.systemInstruction,
    userPrompt: params.jsonUserPrompt,
    jsonMode: true,
    maxTokens: params.maxTokens,
    responseSchema: params.responseSchema,
  });
  return { text: res.text, provider: res.provider };
}

export async function generatePlainAiOrVisionText(params: {
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  systemInstruction: string;
  textPrompt: string;
  maxTokens: number;
}): Promise<{ text: string; provider: string }> {
  const res = await executeHybridAiRotation({
    parts: params.parts,
    systemInstruction: params.systemInstruction,
    geminiSystemInstruction: params.systemInstruction,
    userPrompt: params.textPrompt,
    maxTokens: params.maxTokens,
  });
  return { text: res.text, provider: res.provider };
}

// Shared SSE Streaming Engine for Hybrid Chat & Tutor Routes
export function initHybridSseResponse(res: Response) {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write('event: start\ndata: {}\n\n');
}

export function writeHybridSseEvent(res: Response, event: string, data: unknown) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function stripTrailingMetaMarker<T extends Record<string, unknown>>(
  fullText: string,
  markerPrefix: string
): { cleanText: string; meta: Partial<T> } {
  const idx = fullText.lastIndexOf(markerPrefix);
  if (idx === -1) {
    return { cleanText: fullText.trim(), meta: {} };
  }
  const cleanText = fullText.slice(0, idx).trim();
  const afterPrefix = fullText.slice(idx + markerPrefix.length);
  const endIdx = afterPrefix.lastIndexOf(']]');
  const jsonCandidate = (endIdx >= 0 ? afterPrefix.slice(0, endIdx) : afterPrefix).trim();
  try {
    const parsed = JSON.parse(jsonCandidate) as Partial<T>;
    return { cleanText, meta: parsed };
  } catch {
    return { cleanText, meta: {} };
  }
}

function getSafeStreamEnd(fullText: string, markerPrefix: string): number {
  const markerIdx = fullText.indexOf(markerPrefix);
  if (markerIdx >= 0) {
    return markerIdx;
  }
  const maxCheck = Math.min(fullText.length, markerPrefix.length - 1);
  for (let len = maxCheck; len >= 1; len--) {
    if (markerPrefix.startsWith(fullText.slice(-len))) {
      return fullText.length - len;
    }
  }
  return fullText.length;
}

async function openStreamAndPullFirstChunk<T extends GeminiResponseLike>(
  createStream: (signal?: AbortSignal) => Promise<AsyncIterable<T>>,
  options: { timeoutMs: number; externalSignal: AbortSignal }
): Promise<{ iterator: AsyncIterator<T>; firstResult: IteratorResult<T> }> {
  return withRetry(
    async (signal) => {
      const combined = new AbortController();
      const abortFromRetry = () => combined.abort(signal?.reason);
      const abortFromClient = () => combined.abort(options.externalSignal.reason);
      signal?.addEventListener('abort', abortFromRetry, { once: true });
      if (options.externalSignal.aborted) {
        combined.abort(options.externalSignal.reason);
      } else {
        options.externalSignal.addEventListener('abort', abortFromClient, { once: true });
      }
      try {
        const stream = await createStream(combined.signal);
        const iterator = stream[Symbol.asyncIterator]();
        let firstResult = await iterator.next();
        while (!firstResult.done && !extractCleanGeminiText(firstResult.value)) {
          firstResult = await iterator.next();
        }
        if (firstResult.done) {
          throw new AiInvalidResponseError(
            'The AI returned an empty response. Your message has been preserved—please try again.'
          );
        }
        return { iterator, firstResult };
      } catch (err) {
        options.externalSignal.removeEventListener('abort', abortFromClient);
        throw err;
      } finally {
        signal?.removeEventListener('abort', abortFromRetry);
      }
    },
    {
      maxRetries: 3,
      baseDelayMs: 900,
      maxTotalElapsedMs: 22000,
      timeoutMs: options.timeoutMs,
      externalSignal: options.externalSignal,
    }
  );
}

export async function executeHybridStreamingTurn<TMeta extends Record<string, unknown>>(params: {
  req: Request;
  res: Response;
  operationName: 'ai.chat.stream' | 'ai.tutor.stream';
  prepare: () => Promise<{
    parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
    systemInstruction: string;
    textPrompt: string;
    hasImage: boolean;
    maxTokens: number;
    metaPrefix?: string;
    sourcesPayload: Record<string, unknown>;
    knowledgeSource: 'study_materials' | 'general_knowledge' | 'hybrid';
    availablePages?: number[];
    emptyErrorMessage: string;
    buildDonePayload: (cleanReply: string, meta: Partial<TMeta>, provider: string) => Record<string, unknown>;
  }>;
}): Promise<void> {
  const { res } = params;
  let clientClosed = false;
  let stallTimedOut = false;
  const clientDisconnectController = new AbortController();
  const streamReadController = new AbortController();
  let stallTimer: ReturnType<typeof setTimeout> | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const resetStallTimer = (ms: number) => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      stallTimedOut = true;
      streamReadController.abort(new Error('Upstream AI stream stalled'));
    }, ms);
  };

  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      clientDisconnectController.abort(new Error('Client disconnected'));
      streamReadController.abort(new Error('Client disconnected'));
    }
  });

  try {
    const prep = await params.prepare();

    initHybridSseResponse(res);
    writeHybridSseEvent(res, 'sources', prep.sourcesPayload);
    heartbeat = setInterval(() => {
      if (!clientClosed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 4000);

    const metaPrefix = prep.metaPrefix;
    const reasoningFilter = createStreamingReasoningFilter();
    let fullText = '';
    let emittedLength = 0;
    let resolvedProvider = prep.hasImage
      ? 'gemini-3.1-flash-lite-vision'
      : 'gemini-3.1-flash-lite';

    const attemptController = new AbortController();
    const abortOnDisconnect = () => attemptController.abort(clientDisconnectController.signal.reason);
    clientDisconnectController.signal.addEventListener('abort', abortOnDisconnect, { once: true });

    const onStallAbort = () => attemptController.abort(streamReadController.signal.reason);
    streamReadController.signal.addEventListener('abort', onStallAbort, { once: true });

    const emitSafeText = (safeText: string) => {
      if (!safeText) return;
      fullText += safeText;
      if (metaPrefix) {
        const safeLimit = getSafeStreamEnd(fullText, metaPrefix);
        if (safeLimit > emittedLength) {
          writeHybridSseEvent(res, 'chunk', { delta: fullText.slice(emittedLength, safeLimit) });
          emittedLength = safeLimit;
        }
      } else {
        writeHybridSseEvent(res, 'chunk', { delta: safeText });
        emittedLength = fullText.length;
      }
    };

    const onChunkCallback = (delta: string) => {
      if (clientClosed || !delta) return;
      resetStallTimer(45000);
      emitSafeText(reasoningFilter.push(delta));
    };

    const runGeminiStream = async () => {
      const ai = getGeminiClient();
      const { iterator, firstResult } = await openStreamAndPullFirstChunk(
        (signal) =>
          ai.models.generateContentStream({
            model: AUTHORIZED_GEMINI_MODEL,
            contents: { parts: prep.parts },
            config: {
              systemInstruction: prep.systemInstruction,
              ...getModelThinkingConfig(ThinkingLevel.MINIMAL),
              abortSignal: signal,
            },
          }),
        {
          timeoutMs: 45000,
          externalSignal: attemptController.signal,
        }
      );

      let step = firstResult;
      while (!step.done) {
        if (clientClosed) break;
        const cleanDelta = extractCleanGeminiText(step.value as GeminiResponseLike, false);
        if (cleanDelta) {
          onChunkCallback(cleanDelta);
        }
        step = await iterator.next();
      }
    };

    try {
      resetStallTimer(60000);
      if (!prep.hasImage) {
        const streamRes = await runMasterAiStream({
          systemInstruction: prep.systemInstruction,
          userPrompt: prep.textPrompt,
          maxTokens: prep.maxTokens,
          externalSignal: attemptController.signal,
          onChunk: onChunkCallback,
          geminiFallback: runGeminiStream,
        });
        resolvedProvider = streamRes.provider;
      } else {
        await runGeminiStream();
      }
    } finally {
      clientDisconnectController.signal.removeEventListener('abort', abortOnDisconnect);
      streamReadController.signal.removeEventListener('abort', onStallAbort);
    }

    if (!clientClosed) {
      emitSafeText(reasoningFilter.flush());

      let cleanText = '';
      let meta: Partial<TMeta> = {};

      if (metaPrefix) {
        const stripped = stripTrailingMetaMarker<TMeta>(fullText, metaPrefix);
        cleanText = stripped.cleanText;
        meta = stripped.meta;
      } else {
        cleanText = fullText.trim();
      }

      cleanText = validateHybridConversationalReply({
        reply: cleanText,
        knowledgeSource: prep.knowledgeSource,
        availablePages: prep.availablePages,
      });

      if (!cleanText) {
        throw new AiInvalidResponseError(prep.emptyErrorMessage);
      }

      writeHybridSseEvent(res, 'done', prep.buildDonePayload(cleanText, meta, resolvedProvider));
      res.end();
    }
  } catch (err: unknown) {
    const safe = buildSafeApiError(params.operationName, err, { stallTimedOut });

    if (!res.headersSent) {
      res.status(safe.status).json({ error: safe.message, referenceId: safe.referenceId });
      return;
    }
    if (!clientClosed) {
      writeHybridSseEvent(res, 'error', {
        status: safe.status,
        error: safe.message,
        referenceId: safe.referenceId,
      });
      res.end();
    }
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    if (stallTimer) clearTimeout(stallTimer);
  }
}

export const HYBRID_INTELLIGENCE_VERSION = '60/40-unified-v1';
export const CONVERSATION_SCHEMA_TYPE = Type;
