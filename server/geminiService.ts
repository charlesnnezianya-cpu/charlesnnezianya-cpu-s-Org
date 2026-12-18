import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  type AiTaskType,
  DEFAULT_GEMINI_MODEL,
  getRequestedGeminiThinkingLevel,
  markGeminiModelThinkingUnsupportedRuntime,
  resolveGeminiModelSelection,
  resolveGeminiThinkingForModel,
} from './aiModelConfig.ts';

/**
 * Gemini model resolution & execution utilities.
 * Default primary: 'gemini-3.1-flash-lite'.
 * Optional fallback via GEMINI_FALLBACK_MODEL only when explicitly configured with a supported model ID.
 * Env overrides via GEMINI_MODEL / GEMINI_FALLBACK_MODEL (and optional per-task GEMINI_MODEL_<TASK>)
 * are validated with safe automatic handling when missing, invalid, or unsupported.
 */
export { DEFAULT_GEMINI_MODEL };
export const AUTHORIZED_GEMINI_MODEL = DEFAULT_GEMINI_MODEL;
export const MODEL_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export class AiInvalidResponseError extends Error {
  status = 502;
  constructor(message: string) {
    super(message);
    this.name = 'AiInvalidResponseError';
  }
}

export class AiConfigurationError extends Error {
  status = 503;
  constructor(message: string) {
    super(message);
    this.name = 'AiConfigurationError';
  }
}

export interface GeminiQuotaInfo {
  isQuotaError: boolean;
  quotaScope: 'rpm' | 'tpm' | 'daily' | 'zero_quota' | 'unknown';
  retryDelaySeconds: number | null;
  quotaMetric: string | null;
  quotaId: string | null;
}

export interface ModelProbeResult {
  ok: boolean;
  latencyMs: number;
  status?: number;
  error?: string;
  upstreamError?: string;
  quotaHit?: boolean;
}

export interface ResolvedModelState {
  activeModel: string;
  configuredModel: string | null;
  fallbackUsed: boolean;
  reason: string | null;
  checkedAt: number;
}

let resolvedGeminiModelCache: ResolvedModelState | null = null;

export function getConfiguredGeminiModel(task: AiTaskType = 'default'): string | null {
  return resolveGeminiModelSelection(task).configuredModel;
}

export function getGeminiModel(task: AiTaskType = 'default'): string {
  const selection = resolveGeminiModelSelection(task);
  if (
    resolvedGeminiModelCache &&
    Date.now() - resolvedGeminiModelCache.checkedAt < MODEL_CACHE_TTL_MS &&
    resolvedGeminiModelCache.configuredModel === selection.configuredModel &&
    resolvedGeminiModelCache.fallbackUsed
  ) {
    return resolvedGeminiModelCache.activeModel;
  }
  return selection.activeModel;
}

export function getGeminiFallbackModel(task: AiTaskType = 'default'): string | null {
  return resolveGeminiModelSelection(task).fallbackModel;
}

export function resolveGeminiThinkingConfigForTask(
  task: AiTaskType = 'default',
  modelId?: string,
  explicitLevel?: ThinkingLevel
) {
  const targetModel = modelId || getGeminiModel(task);
  const requested = getRequestedGeminiThinkingLevel(task, explicitLevel);
  return resolveGeminiThinkingForModel(targetModel, requested);
}

function isThinkingLevelEnum(value: unknown): value is ThinkingLevel {
  return typeof value === 'string' && Object.values(ThinkingLevel).includes(value as ThinkingLevel);
}

export function getModelThinkingConfig(
  levelOrTask: ThinkingLevel | AiTaskType = ThinkingLevel.LOW,
  modelId?: string,
  explicitLevel?: ThinkingLevel
): { thinkingConfig?: { thinkingLevel: ThinkingLevel } } {
  const resolution = isThinkingLevelEnum(levelOrTask)
    ? resolveGeminiThinkingForModel(modelId || getGeminiModel(), levelOrTask)
    : resolveGeminiThinkingConfigForTask(levelOrTask, modelId, explicitLevel);

  return resolution.thinkingConfig ? { thinkingConfig: resolution.thinkingConfig } : {};
}

export function getResolvedModelState(): ResolvedModelState | null {
  if (!resolvedGeminiModelCache) {
    return null;
  }
  if (Date.now() - resolvedGeminiModelCache.checkedAt >= MODEL_CACHE_TTL_MS) {
    return null;
  }
  const currentConfigured = resolveGeminiModelSelection('default').configuredModel;
  if (resolvedGeminiModelCache.configuredModel !== currentConfigured) {
    return null;
  }
  return resolvedGeminiModelCache;
}

export function clearResolvedGeminiModelCache(): void {
  resolvedGeminiModelCache = null;
}

export function isGeminiConfigured(): boolean {
  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY;
  return Boolean(apiKey && apiKey.trim() !== '' && apiKey !== 'MY_GEMINI_API_KEY');
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey =
    (
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY
    )?.trim() || '';
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AiConfigurationError(
      'GEMINI_API_KEY is missing on the server. Set GEMINI_API_KEY in Secrets (or your deployment environment variables) to enable AI features.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function inspectGeminiQuotaError(err: unknown): GeminiQuotaInfo {
  const raw = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  const isQuotaError =
    status === 429 ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('"code":429') ||
    raw.includes(' 429');

  if (!isQuotaError) {
    return {
      isQuotaError: false,
      quotaScope: 'unknown',
      retryDelaySeconds: null,
      quotaMetric: null,
      quotaId: null,
    };
  }

  let quotaMetric: string | null = null;
  let quotaId: string | null = null;
  let quotaValueZero = false;
  let retryDelaySeconds: number | null = null;

  const retryMatch =
    raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i) ||
    raw.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
  if (retryMatch) {
    retryDelaySeconds = Math.ceil(Number(retryMatch[1]));
  }

  const metricMatch = raw.match(/"quotaMetric"\s*:\s*"([^"]+)"/);
  if (metricMatch) quotaMetric = metricMatch[1];

  const idMatch = raw.match(/"quotaId"\s*:\s*"([^"]+)"/);
  if (idMatch) quotaId = idMatch[1];

  if (/limit:\s*0\b/i.test(raw) || /"quotaValue"\s*:\s*"0"/i.test(raw)) {
    quotaValueZero = true;
  }

  const combined = `${raw} ${quotaMetric || ''} ${quotaId || ''}`.toLowerCase();
  let quotaScope: GeminiQuotaInfo['quotaScope'] = 'unknown';

  if (quotaValueZero) {
    quotaScope = 'zero_quota';
  } else if (
    combined.includes('perday') ||
    combined.includes('per_day') ||
    combined.includes('requestsperday') ||
    combined.includes('daily') ||
    (retryDelaySeconds !== null && retryDelaySeconds > 120)
  ) {
    quotaScope = 'daily';
  } else if (combined.includes('token') || combined.includes('tpm')) {
    quotaScope = 'tpm';
  } else if (
    combined.includes('perminute') ||
    combined.includes('per_minute') ||
    combined.includes('requestsperminute') ||
    combined.includes('rpm')
  ) {
    quotaScope = 'rpm';
  }

  return {
    isQuotaError: true,
    quotaScope,
    retryDelaySeconds,
    quotaMetric,
    quotaId,
  };
}

export function extractReadableApiError(raw: string): string {
  let current = raw.trim();
  for (let depth = 0; depth < 3; depth++) {
    if (!current.startsWith('{')) break;
    try {
      const parsed = JSON.parse(current) as {
        error?: { message?: string } | string;
        message?: string;
      };
      if (typeof parsed?.error === 'object' && typeof parsed.error?.message === 'string') {
        current = parsed.error.message.trim();
        continue;
      }
      if (typeof parsed?.error === 'string') {
        current = parsed.error.trim();
        continue;
      }
      if (typeof parsed?.message === 'string') {
        current = parsed.message.trim();
        continue;
      }
      break;
    } catch {
      break;
    }
  }
  return current;
}

export function isInvalidApiKeyError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return (
    status === 401 ||
    status === 403 ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('"code":403') ||
    raw.includes('"code":401') ||
    raw.toLowerCase().includes('api key not valid') ||
    raw.toLowerCase().includes('insufficient authentication scopes')
  );
}

export function isUnsupportedModelError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return (
    status === 404 ||
    raw.includes('NOT_FOUND') ||
    raw.includes('"code":404') ||
    raw.includes('unexpected model name format') ||
    raw.toLowerCase().includes('is not found for api version') ||
    raw.toLowerCase().includes('not supported for generatecontent')
  );
}

export function isUnsupportedThinkingError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  const status = (err as { status?: number })?.status;
  const isBadArg =
    status === 400 ||
    raw.includes('INVALID_ARGUMENT') ||
    raw.includes('"code":400');
  if (!isBadArg && !lower.includes('thinking')) {
    return false;
  }
  return (
    lower.includes('thinking_level') ||
    lower.includes('thinkinglevel') ||
    lower.includes('thinking_config') ||
    lower.includes('thinkingconfig') ||
    lower.includes('thinking_budget') ||
    lower.includes('thinkingbudget') ||
    (lower.includes('thinking') &&
      (lower.includes('not supported') ||
        lower.includes('unsupported') ||
        lower.includes('invalid')))
  );
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  if (err instanceof AiConfigurationError) {
    return {
      status: err.status,
      message: 'Brainstine is temporarily unavailable. Please try again shortly.',
    };
  }
  if (err instanceof AiInvalidResponseError) {
    return { status: err.status, message: err.message };
  }

  const explicitStatusCode =
    typeof (err as { statusCode?: number })?.statusCode === 'number'
      ? (err as { statusCode: number }).statusCode
      : null;
  if (explicitStatusCode && explicitStatusCode >= 400 && explicitStatusCode < 500) {
    return {
      status: explicitStatusCode,
      message: err instanceof Error ? err.message : String(err),
    };
  }

  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (raw.includes('GEMINI_API_KEY is missing') || isInvalidApiKeyError(err) || isUnsupportedModelError(err)) {
    return {
      status: 503,
      message: 'Brainstine is temporarily unavailable. Please try again shortly.',
    };
  }

  if (
    raw.includes('Unsupported image format') ||
    raw.includes('exceeds the 15 MB limit') ||
    raw.includes('exceeds the 25 MB')
  ) {
    return { status: 400, message: raw };
  }

  const quotaInfo = inspectGeminiQuotaError(err);
  if (quotaInfo.isQuotaError) {
    const waitHint =
      quotaInfo.retryDelaySeconds && quotaInfo.retryDelaySeconds > 0 && quotaInfo.retryDelaySeconds <= 45
        ? ` Please wait about ${quotaInfo.retryDelaySeconds} seconds and try again.`
        : ' Please wait a moment and try again.';
    return {
      status: 429,
      message: `Brainstine is experiencing high demand right now.${waitHint} Your work has been preserved.`,
    };
  }

  if (
    lower.includes('fetch failed') ||
    raw.includes('ENOTFOUND') ||
    raw.includes('ECONNREFUSED') ||
    raw.includes('EAI_AGAIN') ||
    raw.includes('ECONNRESET') ||
    lower.includes('network error')
  ) {
    return {
      status: 502,
      message:
        'Network connection error. Please check your internet connection and try again.',
    };
  }

  if (
    lower.includes('took too long') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('stalled') ||
    (err instanceof Error && err.name === 'AbortError')
  ) {
    return {
      status: 504,
      message:
        'This request took too long to complete. Your input has been preserved—please try again.',
    };
  }

  const status = (err as { status?: number })?.status;
  if (
    status === 503 ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('"code":503') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      status: 503,
      message: 'Brainstine is temporarily unavailable. Please try again shortly.',
    };
  }

  if (lower.includes('safety') || lower.includes('blocked')) {
    return {
      status: 422,
      message:
        'We could not generate a response for this input. Please rephrase your request and try again.',
    };
  }

  return {
    status: 500,
    message: 'Something went wrong. Please try again.',
  };
}

export function isTransientGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  const status = (err as { status?: number })?.status;
  return (
    status === 503 ||
    status === 500 ||
    status === 502 ||
    status === 504 ||
    raw.includes('503') ||
    raw.includes('500') ||
    raw.includes('502') ||
    raw.includes('504') ||
    raw.includes('UNAVAILABLE') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    raw.includes('ECONNRESET') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('EAI_AGAIN') ||
    lower.includes('fetch failed') ||
    lower.includes('network error')
  );
}

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxTotalElapsedMs?: number;
  timeoutMs?: number;
  externalSignal?: AbortSignal;
  modelId?: string;
}

export async function withRetry<T>(
  fn: (signal?: AbortSignal) => Promise<T>,
  options: RetryOptions | number = {}
): Promise<T> {
  const opts: RetryOptions =
    typeof options === 'number' ? { maxRetries: options } : options;
  const maxRetries = opts.maxRetries ?? 2;
  const baseDelayMs = opts.baseDelayMs ?? 600;
  const maxTotalElapsedMs = opts.maxTotalElapsedMs ?? 25000;
  const timeoutMs = opts.timeoutMs;
  const externalSignal = opts.externalSignal;

  const loopStart = Date.now();
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (externalSignal?.aborted) {
      throw externalSignal.reason ?? new Error('Request aborted');
    }

    const attemptStart = Date.now();
    const attemptController = timeoutMs || externalSignal ? new AbortController() : null;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    let timedOut = false;

    const onExternalAbort = () => {
      attemptController?.abort(externalSignal?.reason ?? new Error('Request aborted'));
    };

    if (attemptController && externalSignal) {
      if (externalSignal.aborted) {
        attemptController.abort(externalSignal.reason);
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    if (attemptController && timeoutMs && timeoutMs > 0) {
      timeoutHandle = setTimeout(() => {
        timedOut = true;
        attemptController.abort(new Error('Upstream AI request timeout'));
      }, timeoutMs);
    }

    try {
      return await fn(attemptController?.signal);
    } catch (err: unknown) {
      lastError = err;
      const attemptElapsedMs = Date.now() - attemptStart;
      const totalElapsedMs = Date.now() - loopStart;

      if (externalSignal?.aborted) {
        throw err;
      }

      if (timedOut) {
        throw Object.assign(
          new Error(
            'This request took too long to complete. Your input has been preserved—please try again.'
          ),
          { status: 504 }
        );
      }

      const quotaInfo = inspectGeminiQuotaError(err);
      if (quotaInfo.isQuotaError) {
        console.warn('[Gemini 429 diagnostic]', {
          model: opts.modelId ?? getGeminiModel(),
          quotaScope: quotaInfo.quotaScope,
          quotaMetric: quotaInfo.quotaMetric,
          quotaId: quotaInfo.quotaId,
          retryDelaySeconds: quotaInfo.retryDelaySeconds,
        });
        const isHardDaily =
          quotaInfo.quotaScope === 'daily' || quotaInfo.quotaScope === 'zero_quota';
        const waitMs = Math.min(7000, Math.max(1800, (quotaInfo.retryDelaySeconds ?? 2) * 1000));
        const canShortWait =
          !isHardDaily &&
          attempt < maxRetries &&
          attemptElapsedMs <= 15000 &&
          totalElapsedMs + waitMs <= maxTotalElapsedMs &&
          (quotaInfo.retryDelaySeconds === null || quotaInfo.retryDelaySeconds <= 10);
        if (!canShortWait) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }

      if (isInvalidApiKeyError(err) || isUnsupportedModelError(err) || isUnsupportedThinkingError(err)) {
        throw err;
      }

      const isTransient = isTransientGeminiError(err);
      const jitter = Math.floor(Math.random() * 250);
      const backoffMs = Math.min(4500, baseDelayMs * Math.pow(2, attempt)) + jitter;

      if (
        !isTransient ||
        attemptElapsedMs > 18000 ||
        totalElapsedMs + backoffMs > maxTotalElapsedMs ||
        attempt >= maxRetries
      ) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }
  throw lastError;
}

export interface GeminiRunOptions extends RetryOptions {
  task?: AiTaskType;
  fallbackModelId?: string;
}

function isSafetyOrContentBlockedError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  return status === 422 || lower.includes('safety') || lower.includes('blocked');
}

/**
 * Executes an AI operation within the Gemini provider layer.
 * Handles runtime thinkingConfig omission AND Gemini model fallback
 * (primaryModel -> configured fallbackModel) separately from cross-provider fallback.
 */
export async function runWithGeminiModel<T>(
  operation: (modelId: string, signal?: AbortSignal) => Promise<T>,
  options: GeminiRunOptions = {}
): Promise<{ result: T; modelUsed: string; fallbackUsed: boolean; fallbackReason: string | null }> {
  const task = options.task ?? 'default';
  const selection = resolveGeminiModelSelection(task);
  const primaryModel = getGeminiModel(task);
  const fallbackModel = options.fallbackModelId ?? selection.fallbackModel;

  const invokeModel = async (targetModel: string, maxRetriesOverride?: number): Promise<T> => {
    const retries = maxRetriesOverride ?? options.maxRetries ?? 2;
    try {
      return await withRetry((signal) => operation(targetModel, signal), {
        maxRetries: retries,
        baseDelayMs: options.baseDelayMs,
        maxTotalElapsedMs: options.maxTotalElapsedMs,
        timeoutMs: options.timeoutMs,
        externalSignal: options.externalSignal,
        modelId: targetModel,
      });
    } catch (err: unknown) {
      if (isUnsupportedThinkingError(err)) {
        const readable = extractReadableApiError(err instanceof Error ? err.message : String(err));
        markGeminiModelThinkingUnsupportedRuntime(targetModel, readable);
        return await withRetry((signal) => operation(targetModel, signal), {
          maxRetries: Math.min(1, retries),
          baseDelayMs: options.baseDelayMs,
          maxTotalElapsedMs: options.maxTotalElapsedMs,
          timeoutMs: options.timeoutMs,
          externalSignal: options.externalSignal,
          modelId: targetModel,
        });
      }
      throw err;
    }
  };

  try {
    const result = await invokeModel(primaryModel);
    const activeCache = getResolvedModelState();
    const cachedFallback = Boolean(activeCache?.fallbackUsed && activeCache.activeModel === primaryModel);
    return {
      result,
      modelUsed: primaryModel,
      fallbackUsed: selection.usedDefaultFallback || cachedFallback,
      fallbackReason: selection.validationNote ?? (cachedFallback ? activeCache?.reason ?? null : null),
    };
  } catch (err: unknown) {
    const aborted = Boolean(options.externalSignal?.aborted);
    if (
      fallbackModel &&
      fallbackModel !== primaryModel &&
      !aborted &&
      !isInvalidApiKeyError(err) &&
      !isSafetyOrContentBlockedError(err)
    ) {
      const permanentUnsupported = isUnsupportedModelError(err);
      const readable = extractReadableApiError(err instanceof Error ? err.message : String(err));
      const fallbackReason = `Gemini model "${primaryModel}" failed (${readable.slice(0, 120)}); falling back to "${fallbackModel}".`;
      console.warn(`[Gemini Model Fallback] ${fallbackReason}`);

      if (permanentUnsupported) {
        resolvedGeminiModelCache = {
          activeModel: fallbackModel,
          configuredModel: selection.configuredModel,
          fallbackUsed: true,
          reason: fallbackReason,
          checkedAt: Date.now(),
        };
      }

      const fallbackRetries = Math.min(1, options.maxRetries ?? 1);
      const result = await invokeModel(fallbackModel, fallbackRetries);
      return {
        result,
        modelUsed: fallbackModel,
        fallbackUsed: true,
        fallbackReason,
      };
    }
    throw err;
  }
}

export function parseAiJsonResponse<T>(rawText: string | undefined, contextLabel: string): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new AiInvalidResponseError(
      `The AI returned an empty response while generating ${contextLabel}. Please try again.`
    );
  }

  let candidate = trimmed;
  // Strip markdown code fences if a model wrapped structured output
  if (candidate.startsWith('```')) {
    candidate = candidate
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }

  try {
    return JSON.parse(candidate) as T;
  } catch {
    // Attempt extracting outermost JSON object
    const objStart = candidate.indexOf('{');
    const objEnd = candidate.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try {
        return JSON.parse(candidate.slice(objStart, objEnd + 1)) as T;
      } catch {
        // fall through to structured invalid-response error
      }
    }
    throw new AiInvalidResponseError(
      `The AI returned an invalid or incomplete response while ${contextLabel}. Your input has been preserved—please try again.`
    );
  }
}

export async function probeSingleModelQuick(
  ai: GoogleGenAI,
  modelId: string = getGeminiModel('probe'),
  timeoutMs = 20000
): Promise<ModelProbeResult> {
  const start = Date.now();
  const ac = new AbortController();
  let abortedByTimer = false;
  const timer = setTimeout(() => {
    abortedByTimer = true;
    ac.abort(new Error(`Model probe timeout (${timeoutMs}ms)`));
  }, timeoutMs);
  try {
    for (let attempt = 0; attempt <= 1; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model: modelId,
          contents: 'Reply with: OK',
          config: {
            ...getModelThinkingConfig('probe', modelId),
            abortSignal: ac.signal,
          },
        });
        return {
          ok: Boolean((res.text ?? '').trim()),
          latencyMs: Date.now() - start,
        };
      } catch (err: unknown) {
        if (attempt === 0 && isUnsupportedThinkingError(err)) {
          markGeminiModelThinkingUnsupportedRuntime(
            modelId,
            extractReadableApiError(err instanceof Error ? err.message : String(err))
          );
          continue;
        }
        const quota = inspectGeminiQuotaError(err);
        const canRetry =
          attempt === 0 &&
          !abortedByTimer &&
          !quota.isQuotaError &&
          !isInvalidApiKeyError(err) &&
          !isUnsupportedModelError(err) &&
          isTransientGeminiError(err) &&
          Date.now() - start < timeoutMs - 4000;
        if (canRetry) {
          await new Promise((resolve) => setTimeout(resolve, 650));
          continue;
        }
        const rawMsg = err instanceof Error ? err.message : String(err);
        const formatted = abortedByTimer
          ? { status: 504, message: `Timed out after ${timeoutMs}ms` }
          : formatGeminiError(err);
        return {
          ok: false,
          latencyMs: Date.now() - start,
          status: formatted.status,
          error: formatted.message,
          upstreamError: extractReadableApiError(rawMsg).slice(0, 300),
          quotaHit: quota.isQuotaError,
        };
      }
    }
    return {
      ok: false,
      latencyMs: Date.now() - start,
      status: 503,
      error: 'Model probe did not complete.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function ensureResolvedGeminiModel(
  forceRefresh = false,
  task: AiTaskType = 'default'
): Promise<string> {
  const selection = resolveGeminiModelSelection(task);
  const existing = getResolvedModelState();

  if (!forceRefresh && existing && existing.configuredModel === selection.configuredModel) {
    return existing.activeModel;
  }

  resolvedGeminiModelCache = {
    activeModel: selection.activeModel,
    configuredModel: selection.configuredModel,
    fallbackUsed: selection.usedDefaultFallback,
    reason: selection.validationNote,
    checkedAt: Date.now(),
  };

  return selection.activeModel;
}
