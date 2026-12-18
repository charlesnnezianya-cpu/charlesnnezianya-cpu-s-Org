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
  type DocumentIntelligenceProfile,
  type IndexedDocumentRecord,
  type RetrievalResult,
} from './documentEngine.ts';
import { computeRenderedSummaryWordCount } from './condensationEngine.ts';
import {
  AiInvalidResponseError,
  getGeminiClient,
  getGeminiModel,
  getModelThinkingConfig,
  isGeminiConfigured,
  parseAiJsonResponse,
  runWithGeminiModel,
  withRetry,
} from './geminiService.ts';
import {
  type AiProviderId,
  type AiTaskType,
  type GroqReasoningEffort,
  logAiRequestHandled,
} from './aiModelConfig.ts';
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
  QuizFormat,
  QuizQuestion,
  QuizQuestionCategory,
  QuizSourceMode,
  StructuredSummary,
  SummaryLevel,
  SummaryValidationReport,
} from '../src/types/brainstine.ts';

export { extractBearerToken, resolveAuthorizedUserFromBearer };

// ============================================================================
// 50% DETERMINISTIC DOCUMENT-LEARNING ENGINE PRIMITIVES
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
    engine: '50/50-hybrid',
    deterministicShare: params.aiApplied ? 50 : 100,
    aiShare: params.aiApplied ? 50 : 0,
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
 * Shared 50% deterministic study-material loader & user/source isolation boundary.
 * Used across Chat, AI Tutor, Summarizer, and Topic+Library Quiz/Exam pipelines.
 */
export async function loadAuthorizedStudyContext(params: {
  documentContext?: SharedDocumentInput | null;
  studyMaterials?: SharedStudyMaterialInput[] | null;
  attachedDocumentId?: string | null;
  userId?: string | null;
  authHeader?: string | string[];
  onlyExplicitDocument?: boolean;
}): Promise<SharedLoadedContext> {
  const verifiedAuth = await resolveAuthorizedUserFromBearer(params.authHeader);
  const effectiveUserId =
    verifiedAuth?.userId ||
    (typeof params.userId === 'string' && params.userId.trim()
      ? params.userId.trim()
      : 'local-user');

  const hasAttachedDocument = Boolean(
    params.documentContext &&
      typeof params.documentContext.content === 'string' &&
      params.documentContext.content.trim().length > 0
  );
  const explicitAttachedId =
    typeof params.attachedDocumentId === 'string' && params.attachedDocumentId.trim()
      ? params.attachedDocumentId.trim()
      : '';
  const hasExplicitDoc = hasAttachedDocument || Boolean(explicitAttachedId);

  // Strict General Mode isolation: when onlyExplicitDocument is true and no document is attached,
  // never load stored user study materials or fallback library arrays.
  if (params.onlyExplicitDocument && !hasExplicitDoc) {
    return {
      effectiveUserId,
      accessToken: verifiedAuth?.accessToken || null,
      attachedDocId: undefined,
      hasAttachedDocument: false,
      allDocs: [],
      docTitleById: new Map(),
      docById: new Map(),
      allChunks: [],
      totalRawDocumentChars: 0,
    };
  }

  const docsMap = new Map<string, IndexedDocumentRecord>();

  // 1. Load authenticated user's uploaded study_materials from Supabase under RLS
  // (Skip DB lookup if full documentContext is already explicitly provided unless we need to resolve another ID)
  if (verifiedAuth && !(params.onlyExplicitDocument && hasAttachedDocument)) {
    let dbMaterials = await fetchAuthorizedUserMaterials(
      verifiedAuth.accessToken,
      verifiedAuth.userId
    );
    if (
      explicitAttachedId &&
      !hasAttachedDocument &&
      !dbMaterials.some((doc) => doc.id === explicitAttachedId)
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
  if (
    allowCallerMaterials &&
    Array.isArray(params.studyMaterials) &&
    !(params.onlyExplicitDocument && hasAttachedDocument)
  ) {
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
      explicitAttachedId ||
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
  } else if (explicitAttachedId) {
    if (docsMap.has(explicitAttachedId)) {
      attachedDocId = explicitAttachedId;
    }
  }

  // Strictly isolate to the explicitly attached document when one was requested or provided
  let allDocs: IndexedDocumentRecord[];
  if (attachedDocId && docsMap.has(attachedDocId)) {
    allDocs = [docsMap.get(attachedDocId)!];
  } else if (params.onlyExplicitDocument && explicitAttachedId) {
    allDocs = [];
  } else {
    allDocs = Array.from(docsMap.values());
  }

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
// 50/50 HYBRID SUMMARIZATION ORCHESTRATOR
// ============================================================================

export function validateSummaryEnhancementText(
  aiText: string,
  basePoints: string[] = [],
  sourceTextLower = ''
): string {
  if (!aiText) return '';
  const cleaned = stripSummarySourceAndPageRefs(aiText)
    .replace(/^\s*(?:[-*•]+|\d+[.)])\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length < 14) return '';

  // Reject incomplete/dangling prose fragments, trailing ellipsis, unclosed parens/brackets, or AI meta-scaffolding
  const withoutDot = cleaned.replace(/[.!?]+\s*$/, '').trim();
  const endsInMathVar = /(?:=|->|=>|\+|\*|\*\*|\/\/|%)\s*[a-z]\s*$/i.test(withoutDot);
  const endsInValidEqualTo = /\bequal\s+to\s*$/i.test(withoutDot);
  if (
    (/[,;:\-–—(]\s*$/.test(cleaned) && !/\*\*|\-\-$/.test(cleaned)) ||
    /\.\.\.\s*$/.test(cleaned) ||
    (!endsInMathVar &&
      !endsInValidEqualTo &&
      /\b(?:and|or|but|of|the|an|as|to|for|with|in|on|by|from|into|than|whereas|because|since|which|that|such|including|using|called|known|defined|where|while|when|via|between|among)\s*$/i.test(
        withoutDot
      )) ||
    (!endsInMathVar &&
      /\s+a\s*$/i.test(withoutDot) &&
      !/\b(?:Option|Type|Class|Grade|Vitamin)\s+a\s*$/i.test(withoutDot))
  ) {
    return '';
  }
  const openParens = (cleaned.match(/\(/g) || []).length;
  const closeParens = (cleaned.match(/\)/g) || []).length;
  if (openParens !== closeParens) return '';
  const openBrackets = (cleaned.match(/\[/g) || []).length;
  const closeBrackets = (cleaned.match(/\]/g) || []).length;
  if (openBrackets !== closeBrackets) return '';

  if (
    /\b(?:as an ai|ai clarification|here is (?:a|an|the) (?:summary|breakdown)|the uploaded (?:pdf|document|file)|page\s+\d+\s+of\s+\d+)\b/i.test(
      cleaned
    )
  ) {
    return '';
  }

  const aiTokens = contentTokens(cleaned);
  if (aiTokens.size === 0) return '';

  const sourceUnion = new Set<string>();
  for (const pt of basePoints) {
    for (const tok of contentTokens(pt)) sourceUnion.add(tok);
  }
  for (const tok of contentTokens(sourceTextLower)) sourceUnion.add(tok);

  const { jaccard, containment } = tokenSimilarity(aiTokens, sourceUnion);
  if (aiTokens.size >= 8 && (containment < 0.22 || jaccard < 0.05)) {
    return '';
  }
  if (jaccard < 0.08 && containment < 0.16 && aiTokens.size >= 5) {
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
  repairSummary?: (
    summary: Omit<StructuredSummary, 'id' | 'userId' | 'materialId' | 'markdown' | 'createdAt' | 'updatedAt' | 'wordCount'>
  ) => Omit<StructuredSummary, 'id' | 'userId' | 'materialId' | 'markdown' | 'createdAt' | 'updatedAt' | 'wordCount'>;
  auditCompleteness?: (
    summary: Omit<StructuredSummary, 'id' | 'userId' | 'materialId' | 'markdown' | 'createdAt' | 'updatedAt'>
  ) => SummaryValidationReport;
}): Promise<
  Omit<StructuredSummary, 'id' | 'userId' | 'materialId' | 'createdAt' | 'updatedAt'>
> {
  // Stage 1 (50% Deterministic Document-Learning Engine): Full extraction, hierarchy reconstruction,
  // definitions, formulas, classifications, processes, advantages/disadvantages, tables, & validation.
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

  const batchRecoveryNotes: string[] = [];

  try {
    const profile = analyzeDocumentIntelligence(params.extractedText, {
      title: (params.title || '').trim(),
      subjectArea: params.subjectArea,
    });
    const kr = profile.knowledgeRepresentation;

    const levelInstruction =
      params.summaryLevel === 'short'
        ? 'Mode: SHORT — Write a crisp 2-sentence overview and 1 concise essay paragraph per core heading prioritizing essential concepts without secondary elaboration.'
        : params.summaryLevel === 'simple'
          ? 'Mode: SIMPLE — Write accessible, easy-to-follow academic essay prose in plain English, explaining core principles, ordered procedures, and advantages/disadvantages clearly with concrete intuition.'
          : params.summaryLevel === 'comprehensive'
            ? 'Mode: COMPREHENSIVE — Deliver university-level academic essay prose connecting mechanisms, equations, classifications, advantages and disadvantages, supporting examples, cause-and-effect, and cross-section relationships across every topic and subtopic.'
            : 'Mode: DETAILED — Deliver cohesive academic essay prose synthesizing core concepts, definitions, relationships, ordered steps, advantages/disadvantages, tables, and classifications cleanly.';

    const briefTopicInstruction = baseSummary.sourceNotice
      ? '\n- Note: Some topics in this outline are brief. Where a heading only lists labels or short notes, add accurate, concise clarifying context while keeping every source heading and item intact.'
      : '';

    const fullHeadingsPayload = baseSummary.mainConcepts.map((c) => {
      const matchedKrSection = kr.sections.find(
        (s) => s.heading.toLowerCase() === c.heading.toLowerCase()
      );
      return {
        heading: c.heading,
        points: c.sourcePoints,
        ...(matchedKrSection && matchedKrSection.preservedText
          ? { sourceSectionText: matchedKrSection.preservedText }
          : {}),
        ...(c.examples && c.examples.length > 0 ? { examples: c.examples } : {}),
        subsections: (c.subsections || []).map((s) => ({
          heading: s.heading,
          points: s.points,
          ...(s.nestedSubsections?.length
            ? { nestedSubsections: s.nestedSubsections }
            : {}),
        })),
      };
    });

    const documentOutline = kr.sections.map((sec) => ({
      heading: sec.heading,
      ...(sec.pageNumbers && sec.pageNumbers.length > 0 ? { pages: sec.pageNumbers } : {}),
      ...(sec.subtopics.length > 0
        ? { subtopics: sec.subtopics.map((st) => st.heading) }
        : {}),
    }));

    const fullStructuredPayload = {
      title: baseSummary.title,
      subject: baseSummary.subjectArea,
      summaryLevel: baseSummary.summaryLevel,
      centralThesis: kr.centralThesis,
      documentOutline,
      overview: baseSummary.topicOverview,
      headings: fullHeadingsPayload,
      sectionRelationships: profile.sectionRelationships.slice(0, 8).map((r) => ({
        from: r.fromSection,
        to: r.toSection,
        connection: r.connectionNote,
      })),
      definitions: (kr.definitions.length > baseSummary.importantDefinitions.length
        ? kr.definitions.map((d) => ({ term: d.term, def: d.rawDefinition }))
        : baseSummary.importantDefinitions.map((d) => ({ term: d.term, def: d.definition }))),
      difficultConcepts: baseSummary.difficultConceptExplanations.map((d) => ({
        concept: d.concept,
        sourceContext: d.sourceContext,
      })),
      classifications: (baseSummary.classificationsAndTypes || []).map((cl) => ({
        topic: cl.topic,
        overview: cl.overviewStatement,
        types: cl.types.map((t) => ({ name: t.name, detail: t.explanation })),
      })),
      advantagesAndDisadvantages: (kr.advantagesDisadvantages || []).map((ad) => ({
        topic: ad.topic,
        polarity: ad.kind,
        statement: ad.statement,
      })),
      distinctions: (profile.distinctions || []).map((d) => ({
        pair: d.pairTitle,
        comparison: d.comparison,
      })),
      formulas: (baseSummary.formulasOrFrameworks || []).map((f) => ({
        name: f.name,
        expression: f.expressionOrStructure,
        usage: f.usage,
      })),
      processes: (baseSummary.processesAndMechanisms || []).map((p) => ({
        heading: p.heading,
        steps: p.steps,
      })),
      tables: (baseSummary.comparisonTables || []).map((tbl) => ({
        title: tbl.title,
        headers: tbl.headers,
        rows: tbl.rows,
      })),
      programmingConcepts: (kr.programmingConcepts || []).map((pc) => ({
        concept: pc.concept,
        kind: pc.kind,
        explanation: pc.explanation,
        ...(pc.codeOrExpression ? { code: pc.codeOrExpression } : {}),
      })),
      takeaways: baseSummary.keyTakeaways,
    };

    let serializedPayload = JSON.stringify(fullStructuredPayload);
    const MAX_SINGLE_SYNTHESIS_CHARS = 14000;

    // Bounded Hierarchical Stage A: When full representation exceeds single-pass capacity,
    // batch ALL sections cleanly with full document-wide context, per-batch validation,
    // single retry for incomplete/failed batches, and cross-batch reconciliation.
    const preSynthesizedSectionNotes: Array<{ heading: string; keySynthesis: string }> = [];
    if (serializedPayload.length > MAX_SINGLE_SYNTHESIS_CHARS && kr.sections.length > 4) {
      const batches: typeof kr.sections[] = [];
      let currentBatch: typeof kr.sections = [];
      let currentChars = 0;
      const maxBatchChars = 8200;
      const maxBatches = 6;

      for (const sec of kr.sections) {
        const secLen = sec.preservedText.length + sec.heading.length + 140;
        if (
          currentBatch.length > 0 &&
          currentChars + secLen > maxBatchChars &&
          batches.length < maxBatches - 1
        ) {
          batches.push(currentBatch);
          currentBatch = [];
          currentChars = 0;
        }
        currentBatch.push(sec);
        currentChars += secLen;
      }
      if (currentBatch.length > 0) {
        batches.push(currentBatch);
      }

      const fullCorpusLowerForBatch = kr.fullReadableText.toLowerCase();
      let succeededBatches = 0;
      let failedBatches = 0;
      const incompleteBatchHeadings: string[] = [];

      const runSingleSectionBatch = async (
        batchSections: typeof kr.sections,
        batchIndex: number,
        totalBatches: number,
        attemptLabel: string
      ): Promise<Map<string, string>> => {
        const headingSetLower = new Set(batchSections.map((s) => s.heading.toLowerCase()));
        const batchRelationships = profile.sectionRelationships
          .filter(
            (r) =>
              headingSetLower.has(r.fromSection.toLowerCase()) ||
              headingSetLower.has(r.toSection.toLowerCase())
          )
          .slice(0, 4)
          .map((r) => r.connectionNote);

        const batchPayload = JSON.stringify({
          title: baseSummary.title,
          subject: baseSummary.subjectArea,
          centralThesis: kr.centralThesis,
          batch: `${batchIndex + 1}/${totalBatches}`,
          documentOutline: documentOutline.map((o) => o.heading),
          crossSectionConnections: batchRelationships,
          sections: batchSections.map((sec) => ({
            heading: sec.heading,
            subtopics: sec.subtopics.map((st) => ({
              heading: st.heading,
              text: st.preservedText,
            })),
            advantagesDisadvantages: (kr.advantagesDisadvantages || [])
              .filter(
                (ad) =>
                  ad.sectionHeading?.toLowerCase() === sec.heading.toLowerCase() ||
                  sec.preservedText.toLowerCase().includes(ad.topic.toLowerCase())
              )
              .map((ad) => `${ad.topic} (${ad.kind}): ${ad.statement}`),
            text: sec.preservedText.slice(0, Math.floor(7200 / Math.max(1, batchSections.length))),
          })),
        });

        const batchRes = await executeHybridAiRotation({
          task: 'summarization',
          thinkingLevel: ThinkingLevel.LOW,
          reasoningEffort: 'low',
          systemInstruction: `You are extracting complete section-level academic understanding (${attemptLabel}) for ${baseSummary.subjectArea}. You are processing batch ${batchIndex + 1} of ${totalBatches} within a larger document. Return one synthesis entry for EVERY section in this batch, faithfully preserving steps, definitions, advantages/disadvantages, tables, examples, and programming operators/formulas in complete sentences. Return JSON: {"sectionSyntheses":[{"heading":"exact section heading","keySynthesis":"2-4 complete sentences preserving key concepts, ordered steps, advantages/disadvantages, operators/formulas, and examples."}]}`,
          userPrompt: `Extract faithful section syntheses for EVERY section listed in this batch:\n${batchPayload}`,
          jsonMode: true,
          maxTokens: 1400,
          temperature: 0.15,
          timeoutMs: 9000,
          totalBudgetMs: 13000,
          geminiTimeoutMs: 11500,
          skipCache: attemptLabel !== 'initial',
        });

        const batchParsed = parseAiJsonResponse<{
          sectionSyntheses?: Array<{ heading?: string; keySynthesis?: string }>;
        }>(batchRes.text, `hybrid_section_batch_${batchIndex + 1}`);

        const validatedMap = new Map<string, string>();
        if (Array.isArray(batchParsed.sectionSyntheses)) {
          for (const item of batchParsed.sectionSyntheses) {
            if (typeof item?.heading !== 'string' || typeof item?.keySynthesis !== 'string') continue;
            const rawHeading = item.heading.trim();
            const matchedSec = batchSections.find(
              (bs) =>
                bs.heading.toLowerCase() === rawHeading.toLowerCase() ||
                bs.heading.toLowerCase().includes(rawHeading.toLowerCase()) ||
                rawHeading.toLowerCase().includes(bs.heading.toLowerCase())
            );
            if (!matchedSec) continue;
            const cleanedSynthesis = validateSummaryEnhancementText(
              item.keySynthesis,
              [matchedSec.heading, matchedSec.preservedText],
              `${matchedSec.preservedText.toLowerCase()} ${fullCorpusLowerForBatch}`
            );
            if (cleanedSynthesis && cleanedSynthesis.length >= 20) {
              validatedMap.set(matchedSec.heading.toLowerCase(), cleanedSynthesis);
            }
          }
        }
        return validatedMap;
      };

      const batchSynthesisByHeading = new Map<string, string>();

      for (let bIdx = 0; bIdx < batches.length; bIdx++) {
        const batch = batches[bIdx];
        let batchMap = new Map<string, string>();
        let batchFailedError = false;
        try {
          batchMap = await runSingleSectionBatch(batch, bIdx, batches.length, 'initial');
        } catch (err) {
          batchFailedError = true;
          logServerWarn('summaries.hybrid.batch_retry', 'Initial section batch failed; retrying once', {
            batchIndex: bIdx + 1,
            error: err instanceof Error ? err.message : String(err),
          });
        }

        const missingInBatch = batch.filter((s) => !batchMap.has(s.heading.toLowerCase()));
        if (missingInBatch.length > 0 && missingInBatch.length <= batch.length) {
          try {
            const retryTarget = batchFailedError ? batch : missingInBatch;
            const retryMap = await runSingleSectionBatch(
              retryTarget,
              bIdx,
              batches.length,
              'retry-missing'
            );
            for (const [k, v] of retryMap.entries()) {
              if (!batchMap.has(k)) batchMap.set(k, v);
            }
          } catch (retryErr) {
            logServerWarn(
              'summaries.hybrid.batch_failed',
              'Section batch retry failed; recovering remaining headings from verified source',
              {
                batchIndex: bIdx + 1,
                error: retryErr instanceof Error ? retryErr.message : String(retryErr),
              }
            );
          }
        }

        const stillMissing = batch.filter((s) => !batchMap.has(s.heading.toLowerCase()));
        for (const [k, v] of batchMap.entries()) {
          batchSynthesisByHeading.set(k, v);
        }

        if (batchMap.size === 0) {
          failedBatches++;
          for (const ms of batch) incompleteBatchHeadings.push(ms.heading);
        } else {
          succeededBatches++;
          for (const ms of stillMissing) incompleteBatchHeadings.push(ms.heading);
        }
      }

      if (batches.length > 0 && succeededBatches === 0) {
        throw new Error(
          `All ${batches.length} multi-section AI synthesis batches failed (${incompleteBatchHeadings.slice(0, 4).join(', ')}).`
        );
      }

      if (failedBatches > 0 || incompleteBatchHeadings.length > 0) {
        batchRecoveryNotes.push(
          `Recovered ${incompleteBatchHeadings.length} section(s) from verified source text after incomplete AI batch response (${incompleteBatchHeadings.slice(0, 5).join(', ')}).`
        );
      }

      // Reconcile across batches in original document order
      for (const sec of kr.sections) {
        const synth = batchSynthesisByHeading.get(sec.heading.toLowerCase());
        if (synth) {
          preSynthesizedSectionNotes.push({ heading: sec.heading, keySynthesis: synth });
        }
      }

      // Build complete un-truncated compact payload preserving every heading, artifact, & reconciled batch synthesis
      const compactHeadings = baseSummary.mainConcepts.map((c) => {
        const synthMatch = preSynthesizedSectionNotes.find(
          (sn) => sn.heading.toLowerCase() === c.heading.toLowerCase()
        );
        const krSec = kr.sections.find((s) => s.heading.toLowerCase() === c.heading.toLowerCase());
        return {
          heading: c.heading,
          points: synthMatch
            ? c.sourcePoints.slice(0, 2).map((p) => (p.length > 260 ? `${p.slice(0, 257)}...` : p))
            : c.sourcePoints.slice(0, 4),
          ...(synthMatch ? { sectionComprehension: synthMatch.keySynthesis } : {}),
          ...(!synthMatch && krSec?.preservedText
            ? {
                sourceSectionExcerpt: krSec.preservedText.slice(
                  0,
                  Math.max(220, Math.floor(4200 / Math.max(1, baseSummary.mainConcepts.length)))
                ),
              }
            : {}),
          subsections: (c.subsections || []).map((s) => ({
            heading: s.heading,
            points: s.points.slice(0, synthMatch ? 1 : 2).map((p) => (p.length > 200 ? `${p.slice(0, 197)}...` : p)),
          })),
        };
      });

      const compactPayload = {
        ...fullStructuredPayload,
        overview:
          fullStructuredPayload.overview.length > 360
            ? fullStructuredPayload.overview.slice(0, 357) + '...'
            : fullStructuredPayload.overview,
        headings: compactHeadings,
      };
      serializedPayload = JSON.stringify(compactPayload);
      if (serializedPayload.length > 15500) {
        serializedPayload = JSON.stringify({
          ...compactPayload,
          definitions: compactPayload.definitions.slice(0, 12).map((d) => ({
            term: d.term,
            def: d.def.length > 180 ? `${d.def.slice(0, 177)}...` : d.def,
          })),
          tables: compactPayload.tables.map((tbl) => ({
            title: tbl.title,
            headers: tbl.headers,
            rows: tbl.rows.slice(0, 6),
          })),
        });
      }
    }

    const aiSystemPrompt = `You are Brainstine's 50% AI Reasoning & Synthesis Layer working alongside Brainstine's 50% Deterministic Document-Learning Engine for a student studying ${baseSummary.subjectArea}.
${levelInstruction}
Subject & Writing Rules:
- Write in natural, coherent, complete academic essay prose with flowing paragraphs under headings and subheadings—NEVER dump disconnected bullet fragments or unfinished trailing clauses.
- Independently synthesize mechanisms, laws, variables, systems, theorems, programming constructs, advantages/disadvantages, or historical/legal arguments tailored to ${baseSummary.subjectArea}, connecting scattered related ideas cleanly across early, middle, and closing sections.
- NEVER omit, skip, contradict, swap polarities on, or invent major extracted headings, subtopics, classification categories, advantages/disadvantages, ordered steps, formulas, comparison tables, programming operators/examples, or unsupported statistics.${briefTopicInstruction}
- Never mention "PDF", "document", "page number", filenames, "AI Clarification", or "AI".
Return a valid JSON object:
{
  "enhancedOverview": "Cohesive 2-4 complete academic essay sentences synthesizing all major themes across the material.",
  "conceptEnhancements": [
    {
      "heading": "Exact heading matching one in mainConcepts",
      "essayParagraphs": ["Coherent complete academic prose paragraph 1 explaining core principles and connections smoothly.", "Optional paragraph 2 covering mechanisms/relationships (Detailed & Comprehensive only)."],
      "polishedClarification": "Optional unifying analytical transition sentence linking subtopics under this heading."
    }
  ],
  "difficultClarifications": [
    {
      "concept": "Exact concept matching difficultConceptExplanations",
      "plainExplanation": "Intuitive, accurate academic explanation grounded in the material."
    }
  ],
  "enhancedTakeaways": ["High-yield synthesized takeaway 1", "Takeaway 2", "Takeaway 3", "Takeaway 4"]
}`;

    const userPrompt = `Synthesize clear, complete, subject-appropriate academic study notes from the following validated 50% document structure without dropping any major heading, process, programming construct, advantage/disadvantage, comparison table, or classification:\n${serializedPayload}`;
    const aiResult = await executeHybridAiRotation({
      task: 'summarization',
      systemInstruction: aiSystemPrompt,
      userPrompt,
      jsonMode: true,
      maxTokens: params.summaryLevel === 'comprehensive' ? 3200 : 2400,
      temperature: 0.2,
      timeoutMs: 14000,
      totalBudgetMs: 26000,
      geminiTimeoutMs: 22000,
    });

    const parsed = parseAiJsonResponse<{
      enhancedOverview?: string;
      conceptEnhancements?: Array<{
        heading: string;
        essayParagraphs?: string[];
        polishedClarification?: string;
      }>;
      difficultClarifications?: Array<{ concept: string; plainExplanation: string }>;
      enhancedTakeaways?: string[];
    }>(aiResult.text, 'hybrid_summary_synthesis');

    // Stage 3 (50% Deterministic Anti-Hallucination, Repair & Completeness Audit Gate):
    const docOverviewPool = [
      baseSummary.topicOverview,
      kr.fullReadableText,
      ...baseSummary.mainConcepts.flatMap((c) => [c.heading, ...c.sourcePoints]),
      ...baseSummary.importantDefinitions.map((d) => `${d.term} ${d.definition}`),
      ...(baseSummary.classificationsAndTypes?.flatMap((cl) => [
        cl.topic,
        ...cl.types.map((t) => `${t.name} ${t.explanation}`),
      ]) || []),
      ...(baseSummary.formulasOrFrameworks?.map(
        (f) => `${f.name} ${f.expressionOrStructure} ${f.usage}`
      ) || []),
      ...(kr.programmingConcepts?.map((pc) => `${pc.concept} ${pc.explanation}`) || []),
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
      const targetHeadingLower = concept.heading.trim().toLowerCase();
      const match = parsed.conceptEnhancements?.find(
        (ce) =>
          typeof ce?.heading === 'string' &&
          (ce.heading.trim().toLowerCase() === targetHeadingLower ||
            ce.heading.trim().toLowerCase().includes(targetHeadingLower) ||
            targetHeadingLower.includes(ce.heading.trim().toLowerCase()))
      );
      const sourceTextPool = [
        concept.heading,
        ...concept.sourcePoints,
        ...(concept.subsections?.flatMap((s) => [s.heading, ...s.points]) || []),
      ]
        .join(' ')
        .toLowerCase();

      const validatedParagraphs = Array.isArray(match?.essayParagraphs)
        ? match.essayParagraphs
            .map((p) =>
              typeof p === 'string'
                ? validateSummaryEnhancementText(
                    p,
                    [concept.heading, ...concept.sourcePoints],
                    `${sourceTextPool} ${docOverviewPool}`
                  )
                : ''
            )
            .filter((p) => p.length >= 24)
        : [];

      const origCoreTokens = contentTokens(concept.sourcePoints.join(' '));
      const newCoreTokens = contentTokens(validatedParagraphs.join(' '));
      const containmentRatio =
        origCoreTokens.size > 0
          ? tokenSimilarity(origCoreTokens, newCoreTokens).containment
          : 0;
      const preservesCoreCoverage =
        validatedParagraphs.length > 0 &&
        (origCoreTokens.size <= 4 || containmentRatio >= 0.72);

      // Retain any original sourcePoints whose facts were dropped during AI synthesis
      let mergedSourcePoints = concept.sourcePoints;
      if (preservesCoreCoverage) {
        const uncoveredOrigPoints = concept.sourcePoints.filter((origPt) => {
          const origToks = contentTokens(origPt);
          if (origToks.size <= 2) return false;
          return tokenSimilarity(origToks, newCoreTokens).containment < 0.65;
        });
        mergedSourcePoints = [...validatedParagraphs, ...uncoveredOrigPoints];
      }

      const rawClarification = match?.polishedClarification || '';
      const validatedClarification = validateSummaryEnhancementText(
        rawClarification,
        [concept.heading, ...concept.sourcePoints],
        `${sourceTextPool} ${docOverviewPool}`
      );

      return {
        ...concept,
        ...(preservesCoreCoverage ? { sourcePoints: mergedSourcePoints } : {}),
        ...(validatedClarification && !preservesCoreCoverage
          ? { aiClarification: validatedClarification }
          : {}),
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

    // Completeness Repair Gate: guarantee every original mainConcept heading and classification survives
    const preservedHeadingSet = new Set(
      enhancedMainConcepts.map((c) => c.heading.trim().toLowerCase())
    );
    for (const origConcept of baseSummary.mainConcepts) {
      if (!preservedHeadingSet.has(origConcept.heading.trim().toLowerCase())) {
        enhancedMainConcepts.push(origConcept);
      }
    }

    let preMarkdown: Omit<
      StructuredSummary,
      'id' | 'userId' | 'materialId' | 'markdown' | 'createdAt' | 'updatedAt'
    > = {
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

    if (params.repairSummary) {
      const repaired = params.repairSummary(preMarkdown);
      preMarkdown = {
        ...repaired,
        wordCount: computeRenderedSummaryWordCount(repaired),
      };
    }

    if (params.auditCompleteness) {
      let postAudit = params.auditCompleteness(preMarkdown);
      if ((postAudit.contradictions?.length ?? 0) > 0 || (postAudit.missingTopics?.length ?? 0) > 0) {
        // Revert AI prose overrides on contradiction or missing-topic regression so grounded content persists
        preMarkdown.topicOverview = baseSummary.topicOverview;
        preMarkdown.mainConcepts = baseSummary.mainConcepts;
        preMarkdown.keyTakeaways = baseSummary.keyTakeaways;
        batchRecoveryNotes.push(
          'Reverted conflicting AI prose synthesis segment to verified document content.'
        );
        if (params.repairSummary) {
          const reRepaired = params.repairSummary(preMarkdown);
          preMarkdown = {
            ...reRepaired,
            wordCount: computeRenderedSummaryWordCount(reRepaired),
          };
        }
        postAudit = params.auditCompleteness(preMarkdown);
      }
      preMarkdown.validationReport = {
        ...(baseSummary.validationReport || {
          isComplete: true,
          sectionsConsidered: 0,
          sectionsCovered: 0,
          classificationsCovered: 0,
          missingTopics: [],
          notes: [],
        }),
        ...postAudit,
        notes: Array.from(new Set([...batchRecoveryNotes, ...(postAudit.notes || [])])),
      };
    } else if (batchRecoveryNotes.length > 0) {
      preMarkdown.validationReport = {
        ...(preMarkdown.validationReport || {
          isComplete: true,
          sectionsConsidered: 0,
          sectionsCovered: 0,
          classificationsCovered: 0,
          missingTopics: [],
          notes: [],
        }),
        notes: Array.from(
          new Set([...batchRecoveryNotes, ...(preMarkdown.validationReport?.notes || [])])
        ),
      };
    }

    const markdown = params.renderMarkdown(preMarkdown);
    const updatedWordCount = computeRenderedSummaryWordCount(preMarkdown);

    return {
      ...preMarkdown,
      wordCount: updatedWordCount > 0 ? updatedWordCount : baseSummary.wordCount,
      markdown,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    logServerWarn(
      'summaries.hybrid.fallback',
      'AI synthesis failed; returning validated 50% deterministic document-learning summary',
      { error: errMsg }
    );
    const mergedNotes = Array.from(
      new Set([
        ...batchRecoveryNotes,
        ...(baseSummary.validationReport?.notes || []),
        `AI synthesis fallback triggered: ${errMsg.slice(0, 140)}`,
      ])
    );
    return {
      ...baseSummary,
      ...(baseSummary.validationReport
        ? { validationReport: { ...baseSummary.validationReport, notes: mergedNotes } }
        : {}),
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
// 50/50 HYBRID QUIZ & EXAM GENERATION (DOCUMENT + INDEPENDENT TOPIC MODES)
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
  type?: unknown;
  question?: unknown;
  options?: unknown;
  correctOptionIndex?: unknown;
  correctAnswer?: unknown;
  expectedAnswer?: unknown;
  modelAnswer?: unknown;
  markingCriteria?: unknown;
  maxMarks?: unknown;
  explanation?: unknown;
  topicTag?: unknown;
  cognitiveBand?: unknown;
  questionCategory?: unknown;
  supportingEvidence?: unknown;
  distractorRationales?: unknown;
}

interface AiQuizVerificationMeta {
  supportingEvidence?: string;
  distractorRationales?: string[];
}

const AI_QUIZ_VERIFICATION_META = new WeakMap<QuizQuestion, AiQuizVerificationMeta>();

const USER_RECENT_QUESTION_HISTORY = new Map<string, string[]>();
const MAX_RECENT_STEMS_PER_USER = 60;

function normalizeQuestionStemFp(stem: string): string {
  return stripSummarySourceAndPageRefs(stem)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function getRecentUserQuestionFps(userId?: string): Set<string> {
  const key = (userId || '').trim();
  if (!key) return new Set();
  return new Set(USER_RECENT_QUESTION_HISTORY.get(key) || []);
}

function recordUserQuestionFps(userId: string | undefined, questions: QuizQuestion[]): void {
  const key = (userId || '').trim();
  if (!key || questions.length === 0) return;
  const existing = USER_RECENT_QUESTION_HISTORY.get(key) || [];
  const next = [...existing];
  for (const q of questions) {
    const fp = normalizeQuestionStemFp(q.question);
    if (fp && !next.includes(fp)) {
      next.push(fp);
    }
  }
  USER_RECENT_QUESTION_HISTORY.set(key, next.slice(-MAX_RECENT_STEMS_PER_USER));
}

function buildBalancedFullDocumentExcerpt(
  text: string,
  maxChars = 16500,
  existingProfile?: DocumentIntelligenceProfile
): string {
  const len = text.length;
  if (len <= maxChars) return text;

  try {
    const profile = existingProfile ?? analyzeDocumentIntelligence(text);
    const kr = profile.knowledgeRepresentation;
    const krSections = kr?.sections ?? [];

    if (krSections.length >= 2) {
      const blocks: string[] = [];
      const reservedForArtifacts =
        (kr.tables.length > 0 ? Math.min(2000, Math.floor(maxChars * 0.14)) : 0) +
        (kr.programmingConcepts.length > 0 ? Math.min(1800, Math.floor(maxChars * 0.12)) : 0);
      const sectionPoolBudget = Math.max(2400, maxChars - reservedForArtifacts);
      const perSectionBudget = Math.max(
        420,
        Math.floor((sectionPoolBudget - krSections.length * 48) / krSections.length)
      );
      let remaining = maxChars;

      for (let idx = 0; idx < krSections.length; idx++) {
        const krSec = krSections[idx];
        const profileSec = profile.sections[idx];
        if (remaining < 160) break;

        const headingLine = `## ${krSec.heading}`;
        const subtopicTag =
          krSec.subtopics.length > 0
            ? `[Subtopics: ${krSec.subtopics
                .slice(0, 4)
                .map((s) => s.heading)
                .join(' | ')}]`
            : '';
        const headerBlock = subtopicTag ? `${headingLine}\n${subtopicTag}` : headingLine;

        const pickedSentences: string[] = [];
        let secChars = headerBlock.length + 2;

        if (profileSec && profileSec.units.length > 0) {
          const rankedUnits = [...profileSec.units].sort((a, b) => b.score - a.score);
          const pickedOrder = new Set<number>();
          for (const u of rankedUnits) {
            if (secChars + u.formattedText.length + 2 > perSectionBudget && pickedOrder.size >= 2) {
              break;
            }
            pickedOrder.add(u.orderIndex);
            secChars += u.formattedText.length + 2;
          }
          for (const u of profileSec.units) {
            if (pickedOrder.has(u.orderIndex)) {
              pickedSentences.push(u.formattedText);
            }
          }
        } else if (krSec.preservedText.trim()) {
          pickedSentences.push(krSec.preservedText.trim().slice(0, perSectionBudget - secChars));
        }

        if (pickedSentences.length > 0) {
          const secBlock = `${headerBlock}\n${pickedSentences.join(' ')}`;
          blocks.push(secBlock);
          remaining -= secBlock.length + 2;
        }
      }

      if (kr.tables.length > 0 && remaining >= 250) {
        const tableLines = kr.tables.slice(0, 4).map(
          (t) =>
            `Table (${t.title}): ${t.headers.join(' | ')} :: ${t.rows
              .slice(0, 6)
              .map((r) => r.join(' | '))
              .join(' ; ')}`
        );
        const tableBlock = tableLines.join('\n').slice(0, remaining);
        if (tableBlock) {
          blocks.push(tableBlock);
          remaining -= tableBlock.length + 2;
        }
      }

      if (kr.programmingConcepts.length > 0 && remaining >= 220) {
        const progLines = kr.programmingConcepts.slice(0, 10).map((pc) => {
          const codeHint = pc.codeOrExpression ? ` [${pc.codeOrExpression}]` : '';
          return `Program Concept (${pc.concept}${codeHint}): ${pc.explanation}`;
        });
        blocks.push(progLines.join('\n').slice(0, remaining));
      }

      const assembled = blocks.join('\n\n').trim();
      if (assembled.length >= Math.min(800, maxChars * 0.4)) {
        return assembled;
      }
    }
  } catch {
    // Fallback to sentence-aligned sampling across 6 evenly distributed spans
  }

  const slices = 6;
  const sliceLen = Math.floor(maxChars / slices);
  const parts: string[] = [];
  for (let i = 0; i < slices; i++) {
    const rawStart = i === slices - 1 ? Math.max(0, len - sliceLen) : Math.floor((len * i) / slices);
    let start = rawStart;
    if (start > 0) {
      const nextSpace = text.indexOf(' ', rawStart);
      if (nextSpace !== -1 && nextSpace - rawStart < 80) start = nextSpace + 1;
    }
    let end = Math.min(len, start + sliceLen);
    if (end < len) {
      const prevEnd = text.lastIndexOf('.', end);
      if (prevEnd > start + sliceLen * 0.6) end = prevEnd + 1;
      else {
        const prevSpace = text.lastIndexOf(' ', end);
        if (prevSpace > start + sliceLen * 0.6) end = prevSpace;
      }
    }
    parts.push(text.slice(start, end).trim());
  }
  return parts.filter(Boolean).join('\n\n---\n\n');
}

function hasBalancedOptionParens(text: string): boolean {
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

const DANGLING_QUIZ_OPTION_END_RE =
  /(?:[,;:\u2014-]|\b(?:a|an|the|of|to|in|on|at|by|for|with|from|into|onto|upon|via|as|is|are|was|were|be|been|being|that|which|who|whom|whose|and|or|but|so|nor|yet|if|when|while|because|than|where|such|like|per|both|each|every|all|any|some|between|among|about|above|below|over|under|before|after|during|without|within|through|throughout|against|toward|towards|including|excluding|called|known|defined|means|refers))\s*$/i;

const SYMBOLIC_OPERATOR_TOKEN_RE = /(?:\/\/|\*\*|==|!=|<=|>=|%|\+=|-=|\*=|\/=)/;

const GENERIC_ISOLATED_OPTION_WORDS_RE =
  /^(?:available|multiple|divided|total|primary|secondary|oxidative|dynamic|natural|average|features|elements|sequence|combined|reduced|increased|decreased|higher|lower|different|major|minor|similar|distinct|additional|essential|associated|producing|oxidizing|converting|dividing|multiplying|analyzing|describing|explaining|greater|smaller|larger|direct|indirect|active|passive|present|absent|normal|abnormal|positive|negative|formed|produced|released|generated|converted|broken|maintained|controlled|regulated|important|necessary|specific|particular|related|efficient|simple|fast|complex|basic|general|common|various|several|requires|allows|provides|occurs|used|following|using|based|given|known|called|solving|finding|current|initial|desired|main|types|forms|steps|ways)$/i;

function isGrammaticallyCompleteQuizOption(option: string): boolean {
  const clean = option.trim();
  if (!clean) return false;
  if (!hasBalancedOptionParens(clean)) return false;
  const openBrackets = (clean.match(/\[/g) || []).length;
  const closeBrackets = (clean.match(/\]/g) || []).length;
  if (openBrackets !== closeBrackets) return false;
  if (/without a separate detailed explanation|named in the (?:source )?(?:document|material)/i.test(clean)) {
    return false;
  }
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 1 && GENERIC_ISOLATED_OPTION_WORDS_RE.test(words[0])) {
    return false;
  }
  if (/\.pdf\b|\bpages?\s+\d+\b|\b(?:see|refer\s+to)\s+(?:section|chapter|figure|table|page)\b/i.test(clean)) {
    return false;
  }
  const hasSymbolicOperator = SYMBOLIC_OPERATOR_TOKEN_RE.test(clean);
  if (!hasSymbolicOperator && /(?:\.\.\.|…)\s*$/.test(clean)) return false;
  // Allow isolated arithmetic/comparison operators or code tokens (e.g., "//", "**", "==")
  if (!hasSymbolicOperator && DANGLING_QUIZ_OPTION_END_RE.test(clean)) return false;
  return true;
}

type OptionSyntacticShape = 'operator' | 'number' | 'verb_phrase' | 'noun_phrase';

const ACTION_VERB_LEAD_RE =
  /^(?:to\s+[a-z]{3,}|[a-z]{3,}ing\b|(?:determines|calculates|computes|defines|prevents|enables|identifies|evaluates|converts|compares|selects|stores|executes|produces|reduces|increases|requires|represents|describes|indicates|involves|performs|breaks|solves|builds|checks|returns|outputs|accepts|creates|uses|applies|handles|organizes|validates|verifies|maintains|removes|extracts|analyzes|transforms|translates|guarantees|explores|prioritizes)\b)/i;

function classifyQuizOptionShape(option: string): OptionSyntacticShape {
  const clean = option.trim();
  if (SYMBOLIC_OPERATOR_TOKEN_RE.test(clean) && clean.length <= 28) {
    return 'operator';
  }
  if (/^-?\d+(?:\.\d+)?%?$/.test(clean) || /^[01]{2,}$/.test(clean)) {
    return 'number';
  }
  if (ACTION_VERB_LEAD_RE.test(clean)) {
    return 'verb_phrase';
  }
  return 'noun_phrase';
}

function hasSemanticOptionSetParity(opts: string[]): boolean {
  const wordCounts = opts.map((o) => o.split(/\s+/).filter(Boolean).length);
  const minOptW = Math.min(...wordCounts);
  const maxOptW = Math.max(...wordCounts);
  if (maxOptW > Math.max(7, minOptW * 3.8)) return false;
  if (minOptW <= 2 && maxOptW >= 6) return false;

  const shapes = opts.map(classifyQuizOptionShape);
  const operatorCount = shapes.filter((s) => s === 'operator').length;
  if (operatorCount > 0 && operatorCount < 4) {
    // Allow 4 code/expression tokens if none is an English prose clause (>= 4 words without symbols)
    const hasProseSentence = opts.some(
      (o, idx) =>
        shapes[idx] !== 'operator' &&
        o.split(/\s+/).length >= 4 &&
        !/[=+\-*/%<>()[\]]/.test(o)
    );
    if (hasProseSentence) return false;
  }

  const numberCount = shapes.filter((s) => s === 'number').length;
  if (numberCount > 0 && numberCount < 4) {
    const hasVerboseNonNumeric = opts.some((o, idx) => shapes[idx] !== 'number' && o.split(/\s+/).length >= 4);
    if (hasVerboseNonNumeric) return false;
  }

  const verbLeadCount = shapes.filter((s) => s === 'verb_phrase').length;
  if (verbLeadCount >= 1 && verbLeadCount < 4) {
    // Reject obvious category mismatches: e.g. 1 action clause ("Guarantees optimal routes...") mixed with 3 short bare entity names ("Sorting", "Searching", "Recursion")
    const hasLongVerbPhrase = opts.some((o, idx) => shapes[idx] === 'verb_phrase' && o.split(/\s+/).length >= 4);
    const hasShortNounLabel = opts.some((o, idx) => shapes[idx] === 'noun_phrase' && o.split(/\s+/).length <= 3);
    if (hasLongVerbPhrase && hasShortNounLabel) return false;
  }

  return true;
}

function escapeRegexLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasExplanationConsistency(
  stem: string,
  options: string[],
  correctIdx: number,
  explanation: string,
  meta?: AiQuizVerificationMeta,
  sourceCorpusTokens?: Set<string>,
  groundingMode?: 'document' | 'topic',
  explicitExpectedAnswer?: string
): boolean {
  const cleanExpl = explanation.trim();
  const explLower = cleanExpl.toLowerCase();

  // 0. Reject boilerplate / truncated / placeholder / meta-commentary explanations
  if (
    /without a separate detailed explanation|named in the (?:source )?(?:document|material)|^key property of |^alternatives such as |^both .+ rely on |^this question (?:tests|evaluates|assesses|requires|examines|asks)\b|\b(?:illustrates|explains|exemplifies)\s+\d+\.?$/i.test(
      cleanExpl
    )
  ) {
    return false;
  }

  const isTheory = options.length === 0;
  const correctOpt = isTheory
    ? (explicitExpectedAnswer || '').trim()
    : (options[correctIdx] || '').trim();
  const distractors = isTheory
    ? []
    : options.filter((_, idx) => idx !== correctIdx).map((o) => o.trim());

  if (!isTheory) {
    // 1. Explanation must never affirm a distractor verbatim as "the correct answer is <distractor>"
    for (const dist of distractors) {
      if (dist.length < 4) continue;
      const distEsc = escapeRegexLiteral(dist.toLowerCase());
      if (new RegExp(`\\b(?:correct\\s+answer|right\\s+answer|correct\\s+option)\\s+is\\s+["'\`]?${distEsc}\\b`, 'i').test(explLower)) {
        return false;
      }
    }

    // 2. Explanation must never directly mark the chosen correct option itself as wrong/incorrect
    if (correctOpt.length >= 4) {
      const corrEsc = escapeRegexLiteral(correctOpt.toLowerCase());
      if (new RegExp(`\\b${corrEsc}["'\`]?\\s+(?:is\\s+(?:incorrect|wrong|false)|fails\\s+to\\s+be\\s+correct)\\b`, 'i').test(explLower)) {
        return false;
      }
    }
  }

  // 3. Explanation must relate semantically to stem/correctAnswer/evidence AND avoid empty restatement tautology
  const explTokens = contentTokens(cleanExpl);
  const anchorTokens = contentTokens(`${stem} ${correctOpt} ${meta?.supportingEvidence || ''}`);
  if (explTokens.size >= 4 && anchorTokens.size >= 4) {
    const sim = tokenSimilarity(explTokens, anchorTokens);
    if (sim.containment === 0 && (!correctOpt || !explLower.includes(correctOpt.toLowerCase()))) {
      return false;
    }
  }

  if (!isTheory) {
    const stemAnswerTokens = contentTokens(`${stem} ${correctOpt}`);
    let novelTokensCount = 0;
    for (const tok of explTokens) {
      if (!stemAnswerTokens.has(tok)) novelTokensCount += 1;
    }
    const hasCausalOrContrast =
      /\b(?:because|since|therefore|thus|whereas|while|although|unlike|by contrast|rather than|allows|enables|prevents|causes|leads to|results in|occurs when|operates|truncating|catalyzes|instead|incorrect)\b/i.test(
        cleanExpl
      );
    if (cleanExpl.length < 110 && novelTokensCount < 2 && !hasCausalOrContrast) {
      return false;
    }
  }

  // 4. If AI supplied supportingEvidence in document mode, verify evidence grounds in the corpus
  if (
    groundingMode === 'document' &&
    meta?.supportingEvidence &&
    sourceCorpusTokens &&
    sourceCorpusTokens.size > 0
  ) {
    const evTokens = contentTokens(meta.supportingEvidence);
    if (evTokens.size >= 4) {
      const { containment } = tokenSimilarity(evTokens, sourceCorpusTokens);
      if (containment < 0.3) return false;
    }
  }

  return true;
}

function normalizeMarkingCriteriaList(rawCriteria: unknown, expectedAnswer: string): string[] {
  const normalized: string[] = [];
  const pushItem = (raw: string) => {
    const clean = stripSummarySourceAndPageRefs(raw)
      .replace(/^[-*•\d.)\s]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (clean.length < 6) return;
    if (normalized.some((existing) => existing.toLowerCase() === clean.toLowerCase())) return;
    normalized.push(clean);
  };

  if (Array.isArray(rawCriteria)) {
    for (const entry of rawCriteria) {
      if (typeof entry === 'string') pushItem(entry);
    }
  }

  if (normalized.length < 2 && expectedAnswer.length >= 24) {
    const clauses = expectedAnswer
      .split(/(?<=[.!?])\s+|;\s+/)
      .map((s) => s.replace(/[.]+$/, '').trim())
      .filter((s) => s.length >= 12);
    for (const c of clauses) {
      if (normalized.length >= 3) break;
      pushItem(c);
    }
  }

  return normalized.slice(0, 5);
}

/**
 * 50% Deterministic Validation, Anti-Hallucination Filtering, Answer Sync,
 * Per-User Variation Filtering, Cognitive Balancing, and Fisher-Yates Shuffling.
 */
export function validateAndFinalizeQuizQuestions(params: {
  questions: QuizQuestion[];
  targetCount: number;
  difficulty: QuizDifficulty;
  format?: QuizFormat;
  groundingMode: 'document' | 'topic';
  sourceCorpusTokens?: Set<string>;
  defaultTopicTag: string;
  shuffle: boolean;
  excludeStemFingerprints?: Set<string>;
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
  const validFormat: QuizFormat =
    params.format === 'theory' || params.format === 'mixed' ? params.format : 'objective';
  const seenStemFingerprints = new Set<string>();
  const seenStemTokens: Set<string>[] = [];
  const freshValidated: QuizQuestion[] = [];
  const repeatValidated: QuizQuestion[] = [];

  for (let i = 0; i < params.questions.length; i++) {
    const raw = params.questions[i];
    if (!raw || typeof raw.question !== 'string') continue;

    const cleanStem = stripSummarySourceAndPageRefs(raw.question).replace(/\s+/g, ' ').trim();
    if (cleanStem.length < 16) continue;
    if (/which academic term accurately completes the principle/i.test(cleanStem)) continue;
    if (/shared analytical bridge between/i.test(cleanStem)) continue;
    if (/without a separate detailed explanation|named in the (?:source )?(?:document|material)/i.test(cleanStem)) {
      continue;
    }
    if (/(?:\.\.\.|…)/.test(cleanStem)) continue;

    const isTheoryItem = raw.type === 'theory';
    if (validFormat === 'objective' && isTheoryItem) continue;
    if (validFormat === 'theory' && !isTheoryItem) continue;

    const stemTokens = contentTokens(cleanStem);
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

    const aiMeta = AI_QUIZ_VERIFICATION_META.get(raw);

    let formatted: QuizQuestion;
    if (isTheoryItem) {
      const cleanExpected = stripSummarySourceAndPageRefs(String(raw.expectedAnswer || ''))
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanExpected.length < 20) continue;

      const criteria = normalizeMarkingCriteriaList(raw.markingCriteria, cleanExpected);
      if (criteria.length < 2) continue;

      if (params.groundingMode === 'document' && params.sourceCorpusTokens && params.sourceCorpusTokens.size > 0) {
        const combinedTokens = contentTokens(`${cleanStem} ${cleanExpected}`);
        const { containment } = tokenSimilarity(combinedTokens, params.sourceCorpusTokens);
        if (containment < 0.22 && combinedTokens.size >= 4) {
          continue;
        }
      }

      const cleanExplanation = stripSummarySourceAndPageRefs(
        String(raw.explanation || cleanExpected)
      ).trim();
      if (cleanExplanation.length < 18) continue;
      if (
        !hasExplanationConsistency(
          cleanStem,
          [],
          -1,
          cleanExplanation,
          aiMeta,
          params.sourceCorpusTokens,
          params.groundingMode,
          cleanExpected
        )
      ) {
        continue;
      }

      formatted = {
        id: raw.id || `q-${freshValidated.length + repeatValidated.length + 1}`,
        number: freshValidated.length + repeatValidated.length + 1,
        type: 'theory',
        question: cleanStem,
        options: [],
        expectedAnswer: cleanExpected,
        markingCriteria: criteria,
        maxMarks: Math.min(10, Math.max(2, Number(raw.maxMarks) || 3)),
        explanation: cleanExplanation,
        topicTag,
        cognitiveBand: band,
        questionCategory: category,
      };
    } else {
      if (!Array.isArray(raw.options) || raw.options.length < 4) continue;

      const cleanOptsRaw = raw.options
        .slice(0, 4)
        .map((o) => stripSummarySourceAndPageRefs(String(o ?? '')).replace(/\s+/g, ' ').trim());

      if (cleanOptsRaw.some((o) => o.length === 0)) continue;
      if (new Set(cleanOptsRaw.map((o) => o.toLowerCase())).size !== 4) continue;
      if (
        cleanOptsRaw.some((o) =>
          /^(?:all of the above|none of the above|both [a-d] and [a-d]|primary process|secondary mechanism|structural variant|control parameter)$/i.test(
            o
          )
        )
      ) {
        continue;
      }

      if (cleanOptsRaw.some((o) => !isGrammaticallyCompleteQuizOption(o))) continue;
      if (!hasSemanticOptionSetParity(cleanOptsRaw)) continue;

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
      if (params.groundingMode === 'document' && params.sourceCorpusTokens && params.sourceCorpusTokens.size > 0) {
        const combinedTokens = contentTokens(`${cleanStem} ${cleanOptsRaw[correctIdx]}`);
        const { containment } = tokenSimilarity(combinedTokens, params.sourceCorpusTokens);
        if (containment < 0.22 && combinedTokens.size >= 4) {
          continue;
        }
      }

      const cleanExplanation = stripSummarySourceAndPageRefs(
        String(raw.explanation || '')
      ).trim();
      if (cleanExplanation.length < 16 || /^Key property of /i.test(cleanExplanation)) {
        continue;
      }

      if (
        !hasExplanationConsistency(
          cleanStem,
          cleanOptsRaw,
          correctIdx,
          cleanExplanation,
          aiMeta,
          params.sourceCorpusTokens,
          params.groundingMode
        )
      ) {
        continue;
      }

      formatted = {
        id: raw.id || `q-${freshValidated.length + repeatValidated.length + 1}`,
        number: freshValidated.length + repeatValidated.length + 1,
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
      };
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

    if (params.excludeStemFingerprints?.has(stemFp)) {
      repeatValidated.push(formatted);
    } else {
      freshValidated.push(formatted);
    }
  }

  const combined =
    freshValidated.length >= params.targetCount
      ? freshValidated
      : [...freshValidated, ...repeatValidated];

  let bounded: QuizQuestion[];
  if (validFormat === 'mixed' && params.targetCount >= 2) {
    const objPool = combined.filter((q) => q.type === 'objective');
    const theoryPool = combined.filter((q) => q.type === 'theory');
    if (objPool.length > 0 && theoryPool.length > 0) {
      const targetTheory = Math.max(
        1,
        Math.min(theoryPool.length, Math.min(params.targetCount - 1, Math.round(params.targetCount * 0.35)))
      );
      const targetObj = Math.min(objPool.length, params.targetCount - targetTheory);
      const chosenObj = objPool.slice(0, targetObj);
      const chosenTheory = theoryPool.slice(0, targetTheory);
      const spareObj = objPool.slice(targetObj);
      const spareTheory = theoryPool.slice(targetTheory);
      const assembled = [...chosenObj, ...chosenTheory];
      while (assembled.length < params.targetCount) {
        if (spareObj.length > 0) assembled.push(spareObj.shift()!);
        else if (spareTheory.length > 0) assembled.push(spareTheory.shift()!);
        else break;
      }
      bounded = assembled;
    } else {
      bounded = combined.slice(0, params.targetCount);
    }
  } else {
    bounded = combined.slice(0, params.targetCount);
  }

  const finalOrdered =
    params.shuffle && params.shuffleFn ? params.shuffleFn(bounded) : bounded;

  return finalOrdered.map((q, idx) => ({
    ...q,
    id: `q-${idx + 1}`,
    number: idx + 1,
  }));
}

export function parseAiQuizBatch(
  rawJsonText: string,
  defaultTopicTag: string,
  defaultBand: QuizCognitiveBand,
  expectedFormat: QuizFormat = 'objective'
): QuizQuestion[] {
  const parsed = parseAiJsonResponse<{ questions?: RawAiQuizItem[] }>(
    rawJsonText,
    'hybrid_quiz_generation'
  );
  if (!Array.isArray(parsed.questions)) return [];

  const out: QuizQuestion[] = [];
  for (let idx = 0; idx < parsed.questions.length; idx++) {
    const item = parsed.questions[idx];
    if (!item || typeof item.question !== 'string') continue;

    const rawBand = String(item.cognitiveBand || '').toLowerCase() as QuizCognitiveBand;
    const cognitiveBand = COGNITIVE_BAND_SET.has(rawBand) ? rawBand : defaultBand;

    const rawCat = String(item.questionCategory || '').toLowerCase() as QuizQuestionCategory;
    const questionCategory = QUESTION_CATEGORY_SET.has(rawCat) ? rawCat : 'conceptual';

    const rawExpl = typeof item.explanation === 'string' ? item.explanation.trim() : '';
    const topicTag =
      typeof item.topicTag === 'string' && item.topicTag.trim().length >= 2
        ? item.topicTag.trim()
        : defaultTopicTag;

    const rawExpectedStr =
      typeof item.expectedAnswer === 'string'
        ? item.expectedAnswer.trim()
        : typeof item.modelAnswer === 'string'
          ? item.modelAnswer.trim()
          : '';
    const opts = Array.isArray(item.options)
      ? item.options.map((o) => String(o ?? '').trim()).filter(Boolean)
      : [];

    const looksLikeTheory =
      item.type === 'theory' ||
      (expectedFormat === 'theory' && rawExpectedStr.length >= 20 && opts.length < 2);

    let qObj: QuizQuestion | null = null;
    if (looksLikeTheory) {
      if (expectedFormat === 'objective') continue;
      if (rawExpectedStr.length < 20) continue;
      const markingCriteria = normalizeMarkingCriteriaList(item.markingCriteria, rawExpectedStr);
      if (markingCriteria.length < 2) continue;

      qObj = {
        id: `ai-q-${idx + 1}`,
        number: idx + 1,
        type: 'theory',
        question: item.question.trim(),
        options: [],
        expectedAnswer: rawExpectedStr,
        markingCriteria,
        maxMarks: Math.min(10, Math.max(2, Number(item.maxMarks) || 3)),
        explanation: rawExpl.length >= 16 ? rawExpl : rawExpectedStr,
        topicTag,
        cognitiveBand,
        questionCategory,
      };
    } else {
      if (expectedFormat === 'theory') continue;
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
      if (correctIdx < 0 || correctIdx > 3) continue;
      if (rawExpl.length < 14) continue;

      qObj = {
        id: `ai-q-${idx + 1}`,
        number: idx + 1,
        type: 'objective',
        question: item.question.trim(),
        options: opts.slice(0, 4),
        correctOptionIndex: correctIdx,
        expectedAnswer: opts[correctIdx],
        maxMarks: 1,
        explanation: rawExpl,
        topicTag,
        cognitiveBand,
        questionCategory,
      };
    }

    const supportingEvidence =
      typeof item.supportingEvidence === 'string' && item.supportingEvidence.trim().length >= 12
        ? item.supportingEvidence.trim()
        : undefined;
    const distractorRationales = Array.isArray(item.distractorRationales)
      ? item.distractorRationales
          .filter((r): r is string => typeof r === 'string' && r.trim().length >= 6)
          .slice(0, 3)
      : undefined;

    if (supportingEvidence || (distractorRationales && distractorRationales.length > 0)) {
      AI_QUIZ_VERIFICATION_META.set(qObj, {
        supportingEvidence,
        distractorRationales,
      });
    }

    out.push(qObj);
  }
  return out;
}

function buildFormatPromptInstructions(
  format: QuizFormat,
  objectiveNeed: number,
  theoryNeed: number
): string {
  if (format === 'theory') {
    return `QUESTION FORMAT: OPEN-ENDED WRITTEN THEORY ONLY (strictly "type": "theory", NO multiple-choice "options").
Each theory question must require analytical explanation, synthesis, derivation, comparison, or application, paired with a detailed 1-3 sentence "expectedAnswer" and a 2-4 item "markingCriteria" array listing exact gradable rubric points. Assign "maxMarks" (3 for conceptual, 4 for analytical/problem-solving). For "explanation", write genuine causal or contrastive academic reasoning explaining WHY the mechanism or principle holds (using connectives like "because", "whereas", "therefore", or "leads to"; never meta-commentary such as "This question tests...").
Return strict JSON:
{
  "questions": [
    {
      "type": "theory",
      "question": "Open-ended analytical question?",
      "expectedAnswer": "Comprehensive 1-3 sentence model academic answer.",
      "markingCriteria": ["First key point required", "Second causal/mechanistic point required", "Third distinguishing detail if applicable"],
      "maxMarks": 3,
      "explanation": "Causal/mechanistic explanation detailing why this relationship holds rather than competing misconceptions.",
      "topicTag": "Subtopic Name",
      "cognitiveBand": "analysis",
      "questionCategory": "conceptual"
    }
  ]
}`;
  }
  if (format === 'mixed') {
    return `QUESTION FORMAT: MIXED ASSESSMENT — produce approximately ${objectiveNeed} "objective" multiple-choice questions AND ${theoryNeed} "theory" open-ended written questions (AT LEAST 1 of each type).
- Objective items MUST set "type": "objective", have 4 coherent same-category options (no single-word vague adjectives like "Multiple" or "Available"), accurate "correctOptionIndex" (0..3), and a causal non-tautological "explanation" stating why the right answer holds and why distractors fail.
- Theory items MUST set "type": "theory", have "options": [], a 1-3 sentence "expectedAnswer", a 2-4 point "markingCriteria" rubric array, "maxMarks" (3 or 4), and a causal "explanation" explaining WHY the concept operates as stated (never meta-commentary like "This question tests...").
Return strict JSON:
{
  "questions": [
    {
      "type": "objective",
      "question": "Multiple-choice question?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctOptionIndex": 0,
      "explanation": "Causal explanation showing why the correct option holds and distractors fail.",
      "topicTag": "Subtopic Name",
      "cognitiveBand": "application",
      "questionCategory": "conceptual"
    },
    {
      "type": "theory",
      "question": "Open-ended theory question?",
      "expectedAnswer": "Model answer covering key concepts and reasoning.",
      "markingCriteria": ["Key rubric point 1", "Key rubric point 2", "Key rubric point 3"],
      "maxMarks": 4,
      "explanation": "Causal explanation showing why these mechanisms and distinctions establish mastery.",
      "topicTag": "Subtopic Name",
      "cognitiveBand": "analysis",
      "questionCategory": "analytical"
    }
  ]
}`;
  }

  return `QUESTION FORMAT: MULTIPLE-CHOICE ("type": "objective") with exactly 4 unique, complete, grammatically parallel options from the SAME semantic category (never use isolated vague adjectives/participles like "Multiple", "Available", "Divided", "Primary", "Oxidative", or incomplete sentence fragments).
4. Include a genuine causal/explanatory "explanation" stating WHY the correct option is right (mechanism/cause) and WHY key distractors fail — NEVER write tautological restatements or empty phrases like "Both X and Y rely on Z".
5. Tag each question with a concise academic subtopic in "topicTag" (2-5 words, never "Page 1"), "cognitiveBand" ("knowledge"|"comprehension"|"application"|"analysis"), and "questionCategory" ("definition"|"conceptual"|"application"|"scenario"|"analytical"|"comparison"|"cause_effect"|"problem_solving"|"process"|"classification").
Return strict JSON:
{
  "questions": [
    {
      "type": "objective",
      "question": "Question text?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctOptionIndex": 0,
      "explanation": "Concise causal explanation of correct reasoning and why alternatives fail.",
      "topicTag": "Subtopic Name",
      "cognitiveBand": "application",
      "questionCategory": "conceptual"
    }
  ]
}`;
}

async function generateAiTopicQuestionsBatched(params: {
  topicTitle: string;
  subjectArea: string;
  questionCount: number;
  difficulty: QuizDifficulty;
  format: QuizFormat;
  assessmentMode: 'practice' | 'exam';
  optionalContextExcerpt?: string;
  excludeStems?: string[];
  variationSeed?: string;
}): Promise<{ questions: QuizQuestion[]; provider: string }> {
  const BATCH_SIZE = 20;
  const collectedValidated: QuizQuestion[] = [];
  const usedStems: string[] = [...(params.excludeStems || [])];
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

  const maxAttempts = Math.min(4, Math.ceil(params.questionCount / BATCH_SIZE) + 2);
  for (let b = 0; b < maxAttempts && collectedValidated.length < params.questionCount; b++) {
    const remaining = params.questionCount - collectedValidated.length;
    const surplus = remaining <= 4 ? 2 : 3;
    const askCount = Math.min(BATCH_SIZE, remaining + surplus);

    const targetTheoryTotal =
      params.format === 'theory'
        ? params.questionCount
        : params.format === 'mixed' && params.questionCount >= 2
          ? Math.max(1, Math.min(params.questionCount - 1, Math.round(params.questionCount * 0.35)))
          : 0;
    const currentTheoryCount = collectedValidated.filter((q) => q.type === 'theory').length;
    const currentObjCount = collectedValidated.filter((q) => q.type === 'objective').length;
    const needTheory = Math.max(0, targetTheoryTotal - currentTheoryCount);
    const needObjective = Math.max(0, params.questionCount - targetTheoryTotal - currentObjCount);

    const effectiveBatchFormat: QuizFormat =
      params.format === 'mixed'
        ? needTheory > 0 && needObjective === 0
          ? 'theory'
          : needObjective > 0 && needTheory === 0
            ? 'objective'
            : 'mixed'
        : params.format;

    const sysPrompt = `You are Brainstine's 50% Academic Assessment AI Generator collaborating with our 50% deterministic validation, blueprint, and Fisher-Yates randomization engine.
Generate exactly ${askCount} rigorous, accurate, unique questions on the academic topic "${params.topicTitle}" (Subject: ${params.subjectArea}).
Mode: ${params.assessmentMode === 'exam' ? 'Timed University Examination (cover multiple distinct subtopics cleanly)' : 'Interactive Practice Quiz'}.
${difficultyGuidance}

CRITICAL QUALITY RULES:
1. Every question MUST be academically accurate, unambiguous, self-contained, and completely avoid generic placeholder stems.
2. NEVER use "All of the above" or "None of the above", and NEVER repeat or paraphrase already-generated questions.
3. Spread correct objective answers naturally across option indices 0, 1, 2, and 3.
${buildFormatPromptInstructions(effectiveBatchFormat, Math.max(1, needObjective), Math.max(1, needTheory))}`;

    const avoidBlock =
      usedStems.length > 0
        ? `\n\nDo NOT repeat or paraphrase any of these already-generated or rejected questions:\n- ${usedStems
            .slice(-36)
            .join('\n- ')}`
        : '';

    const contextBlock = params.optionalContextExcerpt
      ? `\n\nStudent Study Reference Context (incorporate where helpful alongside curriculum knowledge):\n${params.optionalContextExcerpt.slice(0, 3500)}`
      : '';

    const seedNote = params.variationSeed ? ` [Attempt Variant: ${params.variationSeed}-${b + 1}]` : '';
    const userPrompt = `Topic: "${params.topicTitle}"\nRequested batch count: ${askCount} unique questions (remaining needed overall: ${remaining}).${seedNote}${contextBlock}${avoidBlock}`;

    const res = await executeHybridAiRotation({
      task: 'quiz_generation',
      systemInstruction: sysPrompt,
      userPrompt,
      jsonMode: true,
      maxTokens: 3600,
      temperature: b === 0 ? 0.35 : 0.48,
      skipCache: true,
    });

    lastProvider = res.provider;
    const rawBatch = parseAiQuizBatch(
      res.text,
      stripSourceFilenameFromTitle(params.topicTitle),
      defaultBand,
      effectiveBatchFormat
    );
    if (rawBatch.length === 0) {
      if (b >= 1) break;
      continue;
    }

    for (const q of rawBatch) {
      usedStems.push(q.question.slice(0, 120));
    }

    const mergedCandidate = [...collectedValidated, ...rawBatch];
    const revalidated = validateAndFinalizeQuizQuestions({
      questions: mergedCandidate,
      targetCount: params.questionCount,
      difficulty: params.difficulty,
      format: params.format,
      groundingMode: 'topic',
      defaultTopicTag: stripSourceFilenameFromTitle(params.topicTitle) || params.subjectArea,
      shuffle: false,
    });

    collectedValidated.length = 0;
    collectedValidated.push(...revalidated);
  }

  return { questions: collectedValidated, provider: lastProvider };
}

async function generateAiDocumentQuestions(params: {
  title: string;
  subjectArea: string;
  sourceExcerpt: string;
  needCount: number;
  difficulty: QuizDifficulty;
  format: QuizFormat;
  targetObjectiveCount?: number;
  targetTheoryCount?: number;
  assessmentMode: 'practice' | 'exam';
  existingStems: string[];
  variationSeed?: string;
}): Promise<{ questions: QuizQuestion[]; provider: string }> {
  const BATCH_SIZE = 18;
  const askCount = Math.min(BATCH_SIZE, Math.max(2, params.needCount));
  const defaultBand: QuizCognitiveBand =
    params.difficulty === 'easy'
      ? 'knowledge'
      : params.difficulty === 'advanced'
        ? 'analysis'
        : 'comprehension';

  const objNeed = params.targetObjectiveCount ?? (params.format === 'theory' ? 0 : askCount);
  const theoryNeed = params.targetTheoryCount ?? (params.format === 'theory' ? askCount : 0);

  const sysPrompt = `You are Brainstine's 50% Document-Grounded AI Assessment Engine working alongside our 50% deterministic extractor, solver, and anti-hallucination verifier.
Generate ${askCount} high-yield academic questions for "${params.title}" (${params.subjectArea}, difficulty: ${params.difficulty}, mode: ${params.assessmentMode}, format: ${params.format}).

STRICT DOCUMENT GROUNDING RULES:
1. Every question, answer, distractor, marking criterion, and explanation MUST be strictly supported by the provided study document text across ALL sections (early, middle, and late passages including closing chapters, examples, and programming/operator concepts when present). NEVER invent external facts absent from the excerpt.
2. Focus on rich conceptual scenarios, cause-and-effect, comparisons, step ordering, and worked applications.
3. For objective items: provide exactly 4 unique, complete options belonging to the SAME semantic and grammatical category (never mix actions with bare nouns, never use isolated vague adjectives like "Multiple", "Available", "Divided", "Primary", or dangling sentence fragments), accurate "correctOptionIndex" (0..3), causal non-tautological "explanation" stating why the right answer holds and why alternatives fail, "supportingEvidence" (short verbatim or closely paraphrased basis), and "distractorRationales".
4. Tag every item with clean subtopic "topicTag" (NEVER use "Page N" or filenames), valid "cognitiveBand", and valid "questionCategory".
5. Do NOT duplicate or paraphrase any of the existing questions listed below.
${buildFormatPromptInstructions(params.format, objNeed, theoryNeed)}`;

  const existingBlock =
    params.existingStems.length > 0
      ? `\n\nExisting or already-attempted questions (do NOT duplicate or paraphrase):\n- ${params.existingStems
          .slice(-34)
          .join('\n- ')}`
      : '';

  const seedNote = params.variationSeed ? `\nAssessment Variation Key: ${params.variationSeed}` : '';
  const userPrompt = `Study Material Excerpt:${seedNote}\n${params.sourceExcerpt.slice(0, 16500)}${existingBlock}`;

  const res = await executeHybridAiRotation({
    task: 'quiz_generation',
    systemInstruction: sysPrompt,
    userPrompt,
    jsonMode: true,
    maxTokens: 3400,
    temperature: 0.32,
    skipCache: true,
  });

  return {
    questions: parseAiQuizBatch(
      res.text,
      stripSourceFilenameFromTitle(params.title) || params.subjectArea,
      defaultBand,
      params.format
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
  format?: QuizFormat;
  assessmentMode: 'practice' | 'exam';
  useLibraryContext?: boolean;
  userId?: string;
  variationSeed?: string;
  accessToken?: string | null;
  deterministicGenerate: (
    text: string,
    count: number,
    difficulty: QuizDifficulty,
    options?: {
      assessmentMode?: 'practice' | 'exam';
      format?: QuizFormat;
      title?: string;
      subjectArea?: string;
      shuffle?: boolean;
      userId?: string;
      variationSeed?: string;
      excludeStemFingerprints?: Set<string>;
    }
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
  insufficientSourceNote?: string | null;
}> {
  const validFormat: QuizFormat =
    params.format === 'theory' || params.format === 'mixed' ? params.format : 'objective';
  const cleanTitle = stripSourceFilenameFromTitle(params.topicTitle || 'Academic Assessment') || 'Academic Assessment';
  const cleanSource = normalizeText(params.sourceText || '');
  const aiAvailable = isGroqConfigured() || isGeminiConfigured();
  const effectiveUid = (params.userId || '').trim() || undefined;
  const variationSeed = params.variationSeed || crypto.randomUUID().slice(0, 8);
  const recentStemsSet = getRecentUserQuestionFps(effectiveUid);

  const buildShortageNote = (actualCount: number): string | null =>
    actualCount < params.questionCount
      ? `Only ${actualCount} of ${params.questionCount} requested questions could be reliably grounded in your study material without inventing facts.`
      : null;

  // Branch A: Topic-Based Generation Strictly Independent of Uploaded Documents
  if (params.sourceMode === 'topic' && (cleanSource.length < 60 || !params.useLibraryContext)) {
    let optionalLibraryExcerpt = '';
    if (params.useLibraryContext && params.accessToken && effectiveUid) {
      try {
        const userDocs = await fetchAuthorizedUserMaterials(params.accessToken, effectiveUid);
        if (userDocs.length > 0) {
          const chunks = userDocs.flatMap((d) => getOrBuildDocumentChunks(d));
          const hits = retrieveRelevantPassages(cleanTitle, chunks, effectiveUid, undefined, 6);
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
          format: validFormat,
          assessmentMode: params.assessmentMode,
          optionalContextExcerpt: optionalLibraryExcerpt || undefined,
          variationSeed,
        });

        let candidatePool = [...aiResult.questions];

        // If user opted into library grounding, blend verified deterministic document questions (50/50)
        if (optionalLibraryExcerpt.length >= 80) {
          const detFromLib = params.deterministicGenerate(
            optionalLibraryExcerpt,
            Math.max(2, Math.floor(params.questionCount * 0.5)),
            params.difficulty,
            {
              assessmentMode: params.assessmentMode,
              format: validFormat,
              title: cleanTitle,
              subjectArea,
              shuffle: false,
              userId: effectiveUid,
              variationSeed,
              excludeStemFingerprints: recentStemsSet,
            }
          );
          candidatePool = [...detFromLib, ...candidatePool];
        }

        const finalized = validateAndFinalizeQuizQuestions({
          questions: candidatePool,
          targetCount: params.questionCount,
          difficulty: params.difficulty,
          format: validFormat,
          groundingMode: 'topic',
          defaultTopicTag: cleanTitle,
          shuffle: true,
          excludeStemFingerprints: recentStemsSet,
          shuffleFn: params.shuffleQuestions,
        });

        if (finalized.length > 0) {
          recordUserQuestionFps(effectiveUid, finalized);
          return {
            questions: finalized,
            subjectArea,
            blueprint: params.buildBlueprint(finalized),
            insufficientSourceNote: buildShortageNote(finalized.length),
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
        format: validFormat,
        title: cleanTitle,
        subjectArea,
        shuffle: true,
        userId: effectiveUid,
        variationSeed,
        excludeStemFingerprints: recentStemsSet,
      }
    );

    const finalizedFallback = validateAndFinalizeQuizQuestions({
      questions: detFallback,
      targetCount: params.questionCount,
      difficulty: params.difficulty,
      format: validFormat,
      groundingMode: 'topic',
      defaultTopicTag: cleanTitle,
      shuffle: false,
      excludeStemFingerprints: recentStemsSet,
      shuffleFn: params.shuffleQuestions,
    });

    recordUserQuestionFps(effectiveUid, finalizedFallback);

    return {
      questions: finalizedFallback,
      subjectArea,
      blueprint: params.buildBlueprint(finalizedFallback),
      insufficientSourceNote: buildShortageNote(finalizedFallback.length),
      hybridArchitecture: buildHybridArchitectureMeta({
        provider: 'deterministic-fallback',
        aiApplied: false,
        groundingMode: 'topic',
        groundingValidated: true,
      }),
    };
  }

  // Branch B: Document-Based 50/50 Hybrid Generation (Material, Summary, Upload, Pasted Text)
  const effectiveDocText = cleanSource || params.getTopicPrimer(cleanTitle);
  const profile = analyzeDocumentIntelligence(effectiveDocText, { title: cleanTitle });
  const subjectArea = profile.subjectArea || 'General Studies';
  const corpusTokens = contentTokens(effectiveDocText);

  // Stage 1 (50% Deterministic Document-Learning Engine): Build grounded definition, calculation, table, causal, & process questions
  const rawDeterministicQuestions = params.deterministicGenerate(
    effectiveDocText,
    params.questionCount,
    params.difficulty,
    {
      assessmentMode: params.assessmentMode,
      format: validFormat,
      title: cleanTitle,
      subjectArea,
      shuffle: false,
      userId: effectiveUid,
      variationSeed,
      excludeStemFingerprints: recentStemsSet,
    }
  );
  const deterministicQuestions = validateAndFinalizeQuizQuestions({
    questions: rawDeterministicQuestions,
    targetCount: params.questionCount,
    difficulty: params.difficulty,
    format: validFormat,
    groundingMode: 'document',
    sourceCorpusTokens: corpusTokens,
    defaultTopicTag: cleanTitle,
    shuffle: false,
    excludeStemFingerprints: recentStemsSet,
  });

  // Respect brief-document anti-fabrication guard: short documents (e.g., < 75 alpha words / <= 3 sentences)
  // must stay strictly bounded rather than letting AI extrapolate 25 questions out of 2 sentences.
  const maxGroundedQuestionsForDoc = Math.min(
    params.questionCount,
    Math.max(
      deterministicQuestions.length,
      profile.quality.alphaWordCount < 75
        ? Math.max(2, Math.min(6, profile.units.length + 1))
        : Math.max(deterministicQuestions.length, Math.ceil(profile.units.length * 1.4))
    )
  );
  const effectiveTarget = Math.min(params.questionCount, maxGroundedQuestionsForDoc);

  let mergedPool: QuizQuestion[] = [...deterministicQuestions];
  let aiApplied = false;
  let aiProvider = 'deterministic-engine';

  const shouldInvokeAiSupplement =
    aiAvailable &&
    profile.quality.alphaWordCount >= 60 &&
    (deterministicQuestions.length < effectiveTarget || params.questionCount >= 4);

  if (shouldInvokeAiSupplement) {
    try {
      // Sample evenly across the entire document so AI covers early, middle, and closing sections
      const docExcerpt = buildBalancedFullDocumentExcerpt(effectiveDocText, 16500, profile);
      const accumulatedAi: QuizQuestion[] = [];
      const seenOrTriedStems: string[] = deterministicQuestions.map((q) => q.question);

      const targetTheoryOverall =
        validFormat === 'theory'
          ? effectiveTarget
          : validFormat === 'mixed' && effectiveTarget >= 2
            ? Math.max(1, Math.min(effectiveTarget - 1, Math.round(effectiveTarget * 0.35)))
            : 0;

      // Controlled bounded regeneration loop around validateAndFinalizeQuizQuestions (max 2 AI rounds)
      for (let round = 0; round < 2; round++) {
        const currentValidated = validateAndFinalizeQuizQuestions({
          questions: [...deterministicQuestions.slice(0, Math.ceil(effectiveTarget * 0.5)), ...accumulatedAi, ...deterministicQuestions],
          targetCount: effectiveTarget,
          difficulty: params.difficulty,
          format: validFormat,
          groundingMode: 'document',
          sourceCorpusTokens: corpusTokens,
          defaultTopicTag: cleanTitle,
          shuffle: false,
          excludeStemFingerprints: recentStemsSet,
        });

        const currentTheory = currentValidated.filter((q) => q.type === 'theory').length;
        const currentObj = currentValidated.filter((q) => q.type === 'objective').length;
        const formatSatisfied =
          validFormat === 'mixed' && effectiveTarget >= 2
            ? currentTheory > 0 && currentObj > 0
            : true;

        if (round > 0 && currentValidated.length >= effectiveTarget && formatSatisfied) {
          break;
        }

        const missingTotal =
          round === 0
            ? Math.max(
                effectiveTarget - deterministicQuestions.length,
                Math.min(18, Math.round(effectiveTarget * 0.5))
              )
            : Math.max(2, effectiveTarget - currentValidated.length);

        const boundedAiAsk = Math.min(
          18,
          Math.max(2, missingTotal + (round === 0 ? 2 : 3))
        );
        if (boundedAiAsk < 2) break;

        const roundFormat: QuizFormat =
          validFormat === 'mixed' && round > 0 && currentTheory === 0 && currentObj > 0
            ? 'theory'
            : validFormat === 'mixed' && round > 0 && currentObj === 0 && currentTheory > 0
              ? 'objective'
              : validFormat;

        const aiOut = await generateAiDocumentQuestions({
          title: cleanTitle,
          subjectArea,
          sourceExcerpt: docExcerpt,
          needCount: boundedAiAsk,
          difficulty: params.difficulty,
          format: roundFormat,
          targetObjectiveCount:
            roundFormat === 'mixed'
              ? Math.max(1, Math.round(boundedAiAsk * 0.65))
              : undefined,
          targetTheoryCount:
            roundFormat === 'mixed'
              ? Math.max(1, Math.min(targetTheoryOverall || 2, Math.round(boundedAiAsk * 0.35)))
              : undefined,
          assessmentMode: params.assessmentMode,
          existingStems: seenOrTriedStems,
          variationSeed: `${variationSeed}-r${round + 1}`,
        });

        if (aiOut.questions.length > 0) {
          aiApplied = true;
          aiProvider = aiOut.provider;
          accumulatedAi.push(...aiOut.questions);
          for (const aq of aiOut.questions) {
            seenOrTriedStems.push(aq.question.slice(0, 120));
          }
        } else {
          break;
        }

        const checkAfterRound = validateAndFinalizeQuizQuestions({
          questions: [...deterministicQuestions.slice(0, Math.max(1, effectiveTarget - accumulatedAi.length)), ...accumulatedAi, ...deterministicQuestions],
          targetCount: effectiveTarget,
          difficulty: params.difficulty,
          format: validFormat,
          groundingMode: 'document',
          sourceCorpusTokens: corpusTokens,
          defaultTopicTag: cleanTitle,
          shuffle: false,
          excludeStemFingerprints: recentStemsSet,
        });
        const afterTheory = checkAfterRound.filter((q) => q.type === 'theory').length;
        const afterObj = checkAfterRound.filter((q) => q.type === 'objective').length;
        if (
          checkAfterRound.length >= effectiveTarget &&
          (validFormat !== 'mixed' || effectiveTarget < 2 || (afterTheory > 0 && afterObj > 0))
        ) {
          break;
        }
      }

      if (accumulatedAi.length > 0) {
        const detTarget = Math.min(
          deterministicQuestions.length,
          Math.max(
            effectiveTarget - accumulatedAi.length,
            Math.ceil(effectiveTarget * 0.5)
          )
        );
        // Include remaining deterministic questions at the tail only as validated safety backfill if AI items fail gates
        mergedPool = [
          ...deterministicQuestions.slice(0, detTarget),
          ...accumulatedAi,
          ...deterministicQuestions.slice(detTarget),
        ];
      }
    } catch (err) {
      logServerWarn(
        'quizzes.hybrid.doc_ai_fallback',
        'AI document question supplement failed; preserving 50% deterministic questions',
        { error: err instanceof Error ? err.message : String(err) }
      );
    }
  }

  const finalized = validateAndFinalizeQuizQuestions({
    questions: mergedPool,
    targetCount: effectiveTarget,
    difficulty: params.difficulty,
    format: validFormat,
    groundingMode: 'document',
    sourceCorpusTokens: corpusTokens,
    defaultTopicTag: cleanTitle,
    shuffle: true,
    excludeStemFingerprints: recentStemsSet,
    shuffleFn: params.shuffleQuestions,
  });

  recordUserQuestionFps(effectiveUid, finalized);

  return {
    questions: finalized,
    subjectArea,
    blueprint: params.buildBlueprint(finalized),
    insufficientSourceNote: buildShortageNote(finalized.length),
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

/**
 * Detects genuinely incomplete / cut-off LLM replies (unclosed code fences, truncated DIAGRAM tags,
 * unclosed LaTeX display blocks, or dangling mid-phrase terminations) so callers can retry or sanitize.
 */
export function isConversationalReplyComplete(reply: string): boolean {
  const clean = (reply || '').trim();
  if (!clean) return false;

  // Unclosed markdown code fence
  const fenceMatches = clean.match(/```/g);
  if (fenceMatches && fenceMatches.length % 2 !== 0) {
    return false;
  }

  // Unclosed display math fence $$...$$
  const displayMathMatches = clean.match(/\$\$/g);
  if (displayMathMatches && displayMathMatches.length % 2 !== 0) {
    return false;
  }

  // Incomplete [[DIAGRAM:... block that never closed with ]]
  const lastDiagramIdx = clean.lastIndexOf('[[DIAGRAM:');
  if (lastDiagramIdx >= 0 && !clean.slice(lastDiagramIdx).includes(']]')) {
    return false;
  }

  // Unclosed inline bold/bracket or dangling clause on longer responses
  const tail = clean.slice(-40);
  if (clean.length > 100 && /(?:\*\*|[,;:([]|[-—]\s*|\b(?:and|or|because|which|that|such as|including|where|when|while))\s*$/i.test(tail)) {
    return false;
  }

  return true;
}

export function validateHybridConversationalReply(params: {
  reply: string;
  knowledgeSource: 'study_materials' | 'general_knowledge' | 'hybrid';
  availablePages?: number[];
}): string {
  let clean = stripInternalReasoning(params.reply || '')
    .replace(/\[\[(?:CHAT|TUTOR)_META:[\s\S]*$/gi, '')
    .trim();
  if (!clean) return '';

  // Strip any truncated trailing [[DIAGRAM:... marker that lacks a closing ]]
  const lastDiagramIdx = clean.lastIndexOf('[[DIAGRAM:');
  if (lastDiagramIdx >= 0 && !clean.slice(lastDiagramIdx).includes(']]')) {
    clean = clean.slice(0, lastDiagramIdx).trim();
  }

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
 * Priority Sequence: 1. Groq 1 -> 2. Groq 2 -> 3. Groq 3 -> 4. Groq Fallback Model -> 5. Gemini (+ Fallback Model).
 * Multimodal image parts route directly to Gemini Vision.
 */
export async function executeHybridAiRotation(params: {
  task?: AiTaskType;
  preferredProvider?: AiProviderId;
  thinkingLevel?: ThinkingLevel;
  reasoningEffort?: GroqReasoningEffort;
  parts?: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  systemInstruction: string;
  geminiSystemInstruction?: string;
  userPrompt: string;
  jsonMode?: boolean;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  totalBudgetMs?: number;
  geminiTimeoutMs?: number;
  skipCache?: boolean;
  responseSchema?: Record<string, unknown>;
  externalSignal?: AbortSignal;
}): Promise<{ text: string; provider: string; modelId: string }> {
  const task: AiTaskType = params.task ?? 'default';
  const hasImage = Boolean(params.parts?.some((p) => 'inlineData' in p));
  const geminiModelUsedRef = { modelId: getGeminiModel(task), fallbackUsed: false };

  const runGemini = async (): Promise<string> => {
    const ai = getGeminiClient();
    const { result: response, modelUsed, fallbackUsed } = await runWithGeminiModel(
      (model, signal) =>
        ai.models.generateContent({
          model,
          contents: params.parts ? { parts: params.parts } : params.userPrompt,
          config: {
            systemInstruction: params.geminiSystemInstruction ?? params.systemInstruction,
            ...getModelThinkingConfig(task, model, params.thinkingLevel),
            abortSignal: signal,
            ...(typeof params.temperature === 'number' ? { temperature: params.temperature } : {}),
            ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
            ...(params.responseSchema ? { responseSchema: params.responseSchema as never } : {}),
          },
        }),
      {
        task,
        maxRetries: typeof params.geminiTimeoutMs === 'number' ? 1 : 2,
        timeoutMs: params.geminiTimeoutMs ?? 45000,
        externalSignal: params.externalSignal,
      }
    );
    geminiModelUsedRef.modelId = modelUsed;
    geminiModelUsedRef.fallbackUsed = fallbackUsed;
    const extracted = extractCleanGeminiText(response as GeminiResponseLike, Boolean(params.jsonMode));
    return extracted || (params.jsonMode ? '{}' : '');
  };

  if (!hasImage) {
    return runMasterAiGeneration({
      task,
      preferredProvider: params.preferredProvider,
      reasoningEffort: params.reasoningEffort,
      systemInstruction: params.systemInstruction,
      userPrompt: params.userPrompt,
      jsonMode: params.jsonMode,
      maxTokens: params.maxTokens,
      temperature: params.temperature,
      timeoutMs: params.timeoutMs,
      totalBudgetMs: params.totalBudgetMs,
      skipCache: params.skipCache,
      externalSignal: params.externalSignal,
      geminiModelUsedRef,
      geminiFallback: runGemini,
    });
  }

  const text = await runGemini();
  const visionProvider = `${geminiModelUsedRef.modelId}-vision`;
  logAiRequestHandled({
    task,
    provider: 'gemini',
    providerChannel: visionProvider,
    modelId: geminiModelUsedRef.modelId,
    modelFallbackUsed: geminiModelUsedRef.fallbackUsed,
    providerFallbackUsed: false,
    cached: false,
    streaming: false,
  });
  return {
    text,
    provider: visionProvider,
    modelId: geminiModelUsedRef.modelId,
  };
}

export async function generateStructuredAiOrVisionJson<T>(params: {
  task?: AiTaskType;
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  systemInstruction: string;
  jsonSystemInstruction: string;
  jsonUserPrompt: string;
  maxTokens: number;
  responseSchema: Record<string, unknown>;
  skipCache?: boolean;
}): Promise<{ text: string; provider: string }> {
  const res = await executeHybridAiRotation({
    task: params.task,
    parts: params.parts,
    systemInstruction: params.jsonSystemInstruction,
    geminiSystemInstruction: params.systemInstruction,
    userPrompt: params.jsonUserPrompt,
    jsonMode: true,
    maxTokens: params.maxTokens,
    responseSchema: params.responseSchema,
    skipCache: params.skipCache,
  });
  return { text: res.text, provider: res.provider };
}

export async function generatePlainAiOrVisionText(params: {
  task?: AiTaskType;
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  systemInstruction: string;
  textPrompt: string;
  maxTokens: number;
  skipCache?: boolean;
}): Promise<{ text: string; provider: string }> {
  const res = await executeHybridAiRotation({
    task: params.task,
    parts: params.parts,
    systemInstruction: params.systemInstruction,
    geminiSystemInstruction: params.systemInstruction,
    userPrompt: params.textPrompt,
    maxTokens: params.maxTokens,
    skipCache: params.skipCache,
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
  task?: AiTaskType;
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
    buildDonePayload: (
      cleanReply: string,
      meta: Partial<TMeta>,
      provider: string
    ) => Record<string, unknown> | Promise<Record<string, unknown>>;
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

    const task: AiTaskType =
      params.task ?? (params.operationName === 'ai.tutor.stream' ? 'tutor' : 'chatbot');
    const defaultGeminiModel = getGeminiModel(task);
    const geminiModelUsedRef = { modelId: defaultGeminiModel, fallbackUsed: false };
    const metaPrefix = prep.metaPrefix;
    const reasoningFilter = createStreamingReasoningFilter();
    let fullText = '';
    let emittedLength = 0;
    let resolvedProvider = prep.hasImage
      ? `${defaultGeminiModel}-vision`
      : defaultGeminiModel;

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
      const { result: opened, modelUsed, fallbackUsed } = await runWithGeminiModel(
        async (model) =>
          openStreamAndPullFirstChunk(
            (signal) =>
              ai.models.generateContentStream({
                model,
                contents: { parts: prep.parts },
                config: {
                  systemInstruction: prep.systemInstruction,
                  ...getModelThinkingConfig(task, model),
                  abortSignal: signal,
                },
              }),
            {
              timeoutMs: 45000,
              externalSignal: attemptController.signal,
            }
          ),
        {
          task,
          maxRetries: 0,
          timeoutMs: 45000,
          externalSignal: attemptController.signal,
        }
      );

      geminiModelUsedRef.modelId = modelUsed;
      geminiModelUsedRef.fallbackUsed = fallbackUsed;
      resolvedProvider = prep.hasImage ? `${modelUsed}-vision` : modelUsed;

      let step = opened.firstResult;
      while (!step.done) {
        if (clientClosed) break;
        const cleanDelta = extractCleanGeminiText(step.value as GeminiResponseLike, false);
        if (cleanDelta) {
          onChunkCallback(cleanDelta);
        }
        step = await opened.iterator.next();
      }
    };

    try {
      resetStallTimer(60000);
      if (!prep.hasImage) {
        const streamRes = await runMasterAiStream({
          task,
          systemInstruction: prep.systemInstruction,
          userPrompt: prep.textPrompt,
          maxTokens: prep.maxTokens,
          externalSignal: attemptController.signal,
          onChunk: onChunkCallback,
          geminiModelUsedRef,
          geminiFallback: runGeminiStream,
        });
        resolvedProvider = streamRes.provider;
      } else {
        await runGeminiStream();
        logAiRequestHandled({
          task,
          provider: 'gemini',
          providerChannel: resolvedProvider,
          modelId: geminiModelUsedRef.modelId,
          modelFallbackUsed: geminiModelUsedRef.fallbackUsed,
          providerFallbackUsed: false,
          cached: false,
          streaming: true,
        });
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

      const donePayload = await Promise.resolve(
        prep.buildDonePayload(cleanText, meta, resolvedProvider)
      );
      writeHybridSseEvent(res, 'done', donePayload);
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

export const HYBRID_INTELLIGENCE_VERSION = '50/50-unified-v1';
export const CONVERSATION_SCHEMA_TYPE = Type;
