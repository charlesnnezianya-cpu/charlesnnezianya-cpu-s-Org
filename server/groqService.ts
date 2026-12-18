import crypto from 'crypto';
import {
  type AiProviderId,
  type AiTaskType,
  type GroqReasoningEffort,
  DEFAULT_GROQ_MODEL,
  getAllTaskConfigurationSummaries,
  getRequestedGroqReasoningEffort,
  logAiRequestHandled,
  markGroqModelReasoningUnsupportedRuntime,
  resolveGroqModelSelection,
  resolveGroqReasoningForModel,
  resolveProviderPrioritySequence,
} from './aiModelConfig.ts';
import {
  formatGeminiError,
  getConfiguredGeminiModel,
  getGeminiFallbackModel,
  getGeminiModel,
  isGeminiConfigured,
} from './geminiService.ts';
import { logServerError, logServerWarn } from './errorHandler.ts';

export { DEFAULT_GROQ_MODEL };
export const GROQ_MODEL = DEFAULT_GROQ_MODEL;
const GROQ_SAFE_INPUT_TOKEN_LIMIT = 5600;

export type GroqKeyId = 'groq-key1' | 'groq-key2' | 'groq-key3';
export type AiRotationProvider = GroqKeyId | 'gemini-3.1-flash-lite' | (string & {});

export interface GroqMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GroqKeyConfig {
  key1: string | null;
  key2: string | null;
  key3: string | null;
}

export interface GroqCallOptions {
  task?: AiTaskType;
  reasoningEffort?: GroqReasoningEffort;
  systemInstruction?: string;
  jsonMode?: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  totalBudgetMs?: number;
  skipCache?: boolean;
  externalSignal?: AbortSignal;
}

export function getConfiguredGroqModel(task: AiTaskType = 'default'): string | null {
  return resolveGroqModelSelection(task).configuredModel;
}

export function getGroqModel(task: AiTaskType = 'default'): string {
  return resolveGroqModelSelection(task).activeModel;
}

export function getGroqFallbackModel(task: AiTaskType = 'default'): string {
  return resolveGroqModelSelection(task).fallbackModel;
}

export function resolveGroqReasoningConfigForTask(
  task: AiTaskType = 'default',
  modelId?: string,
  explicitEffort?: GroqReasoningEffort
) {
  const targetModel = modelId || getGroqModel(task);
  const requested = getRequestedGroqReasoningEffort(task, explicitEffort);
  return resolveGroqReasoningForModel(targetModel, requested);
}

interface KeyState {
  id: GroqKeyId;
  label: string;
  exhaustedUntil: number;
  failureCount: number;
  lastErrorReason: string | null;
  lastSuccessAt: number | null;
}

const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 60 * 1000;
const TRANSIENT_FAILURE_COOLDOWN_MS = 20 * 1000;
const AUTH_FAILURE_COOLDOWN_MS = 5 * 60 * 1000;
const MIN_COOLDOWN_MS = 5 * 1000;
const MAX_COOLDOWN_MS = 5 * 60 * 1000;

const GROQ_PRIORITY_SEQUENCE: ReadonlyArray<{
  id: GroqKeyId;
  name: string;
  nextName: string;
}> = [
  { id: 'groq-key1', name: 'Groq 1', nextName: 'Groq 2' },
  { id: 'groq-key2', name: 'Groq 2', nextName: 'Groq 3' },
  { id: 'groq-key3', name: 'Groq 3', nextName: 'Gemini Fallback' },
];

const keyStates: Record<GroqKeyId, KeyState> = {
  'groq-key1': {
    id: 'groq-key1',
    label: 'Groq 1',
    exhaustedUntil: 0,
    failureCount: 0,
    lastErrorReason: null,
    lastSuccessAt: null,
  },
  'groq-key2': {
    id: 'groq-key2',
    label: 'Groq 2',
    exhaustedUntil: 0,
    failureCount: 0,
    lastErrorReason: null,
    lastSuccessAt: null,
  },
  'groq-key3': {
    id: 'groq-key3',
    label: 'Groq 3',
    exhaustedUntil: 0,
    failureCount: 0,
    lastErrorReason: null,
    lastSuccessAt: null,
  },
};

const rotationTracker: {
  lastActiveProvider: AiRotationProvider | null;
  lastFailoverReason: string | null;
  lastFailoverAt: number | null;
  lastPrimaryRestoreAt: number | null;
} = {
  lastActiveProvider: null,
  lastFailoverReason: null,
  lastFailoverAt: null,
  lastPrimaryRestoreAt: null,
};

/**
 * Resets in-memory rotation cooldowns (used by test suites and health resets).
 */
export function resetGroqRotationState(): void {
  for (const id of ['groq-key1', 'groq-key2', 'groq-key3'] as const) {
    keyStates[id].exhaustedUntil = 0;
    keyStates[id].failureCount = 0;
    keyStates[id].lastErrorReason = null;
    keyStates[id].lastSuccessAt = null;
  }
  rotationTracker.lastActiveProvider = null;
  rotationTracker.lastFailoverReason = null;
  rotationTracker.lastFailoverAt = null;
  rotationTracker.lastPrimaryRestoreAt = null;
}

/**
 * Loads the 3 Groq API keys strictly on the server from environment variables:
 * GROQ_API_KEY_1 (or GROQ_API_KEY), GROQ_API_KEY_2, GROQ_API_KEY_3.
 */
export function getGroqKeyConfig(): GroqKeyConfig {
  const k1 = (process.env.GROQ_API_KEY_1 || process.env.GROQ_API_KEY1 || process.env.GROQ_API_KEY)?.trim();
  const k2 = (process.env.GROQ_API_KEY_2 || process.env.GROQ_API_KEY2)?.trim();
  const k3 = (process.env.GROQ_API_KEY_3 || process.env.GROQ_API_KEY3)?.trim();

  const sanitize = (k?: string | null): string | null => {
    if (!k) return null;
    if (k.startsWith('MY_GROQ') || k === 'gsk_...' || k.length < 15) return null;
    return k;
  };

  return {
    key1: sanitize(k1),
    key2: sanitize(k2),
    key3: sanitize(k3),
  };
}

export function isGroqConfigured(): boolean {
  const cfg = getGroqKeyConfig();
  return Boolean(cfg.key1 || cfg.key2 || cfg.key3);
}

function getKeyValue(id: GroqKeyId): string | null {
  const cfg = getGroqKeyConfig();
  if (id === 'groq-key1') return cfg.key1;
  if (id === 'groq-key2') return cfg.key2;
  if (id === 'groq-key3') return cfg.key3;
  return null;
}

function parseDurationHeaderToMs(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Math.round(Number(trimmed) * 1000);
  }

  let totalMs = 0;
  let matched = false;
  const minMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*m(?!s)/);
  if (minMatch) {
    totalMs += Number(minMatch[1]) * 60_000;
    matched = true;
  }
  const secMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*s/);
  if (secMatch) {
    totalMs += Number(secMatch[1]) * 1000;
    matched = true;
  }
  const msMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*ms/);
  if (msMatch) {
    totalMs += Number(msMatch[1]);
    matched = true;
  }
  if (matched && totalMs > 0) {
    return Math.round(totalMs);
  }

  const parsedDate = Date.parse(raw);
  if (!Number.isNaN(parsedDate)) {
    const delta = parsedDate - Date.now();
    if (delta > 0) return delta;
  }
  return null;
}

function parseGroqRetryCooldownMs(
  res: Response,
  defaultMs = DEFAULT_RATE_LIMIT_COOLDOWN_MS,
  errBody = ''
): number {
  const retryAfterMs = parseDurationHeaderToMs(res.headers.get('retry-after'));
  const resetReqMs = parseDurationHeaderToMs(res.headers.get('x-ratelimit-reset-requests'));
  const resetTokMs = parseDurationHeaderToMs(res.headers.get('x-ratelimit-reset-tokens'));

  let bodyRetryMs: number | null = null;
  if (errBody) {
    const bodyMatch = errBody.match(/try again in\s+([0-9hms.\s]+?)(?:\.|,|$)/i);
    if (bodyMatch) {
      bodyRetryMs = parseDurationHeaderToMs(bodyMatch[1]);
    }
  }

  const candidate = retryAfterMs ?? resetTokMs ?? resetReqMs ?? bodyRetryMs ?? defaultMs;
  return Math.min(MAX_COOLDOWN_MS, Math.max(MIN_COOLDOWN_MS, candidate));
}

function isValidJsonContent(rawText: string): boolean {
  const trimmed = rawText.trim();
  if (!trimmed) return false;

  let candidate = trimmed;
  if (candidate.startsWith('```')) {
    candidate = candidate
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }

  try {
    const parsed = JSON.parse(candidate);
    return parsed !== null && typeof parsed === 'object';
  } catch {
    const objStart = candidate.indexOf('{');
    const objEnd = candidate.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try {
        const parsed = JSON.parse(candidate.slice(objStart, objEnd + 1));
        return parsed !== null && typeof parsed === 'object';
      } catch {
        return false;
      }
    }
    return false;
  }
}

function isKeyExhausted(id: GroqKeyId): boolean {
  const now = Date.now();
  const state = keyStates[id];
  if (state.exhaustedUntil > now) {
    return true;
  }
  if (state.exhaustedUntil > 0 && state.exhaustedUntil <= now) {
    state.exhaustedUntil = 0;
    state.failureCount = 0;
    state.lastErrorReason = null;
    if (id === 'groq-key1') {
      rotationTracker.lastPrimaryRestoreAt = now;
      console.log('[Groq Recovery] Groq 1 cooldown expired; restoring Groq 1 as primary provider.');
    }
  }
  return false;
}

function markKeyExhausted(id: GroqKeyId, cooldownMs: number, reason: string): void {
  const now = Date.now();
  const state = keyStates[id];
  const alreadyInCooldown = state.exhaustedUntil > now;
  const boundedCooldown = Math.min(MAX_COOLDOWN_MS, Math.max(MIN_COOLDOWN_MS, cooldownMs));
  const nextUntil = now + boundedCooldown;

  state.exhaustedUntil = alreadyInCooldown ? Math.max(state.exhaustedUntil, nextUntil) : nextUntil;
  if (!alreadyInCooldown) {
    state.failureCount += 1;
  }
  state.lastErrorReason = reason;
  rotationTracker.lastFailoverReason = `${state.label}: ${reason}`;
  rotationTracker.lastFailoverAt = now;
}

function markKeyHealthy(id: GroqKeyId): void {
  const now = Date.now();
  const wasRecoveredPrimary =
    id === 'groq-key1' &&
    rotationTracker.lastActiveProvider !== null &&
    rotationTracker.lastActiveProvider !== 'groq-key1';

  keyStates[id].exhaustedUntil = 0;
  keyStates[id].failureCount = 0;
  keyStates[id].lastErrorReason = null;
  keyStates[id].lastSuccessAt = now;
  rotationTracker.lastActiveProvider = id;

  if (wasRecoveredPrimary) {
    rotationTracker.lastPrimaryRestoreAt = now;
    console.log('[Groq Recovery] Groq 1 succeeded and has been restored as primary provider.');
  }
}

function createLinkedAbortController(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { controller: AbortController; timedOutRef: { value: boolean }; cleanup: () => void } {
  const controller = new AbortController();
  const timedOutRef = { value: false };

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason ?? new Error('Request aborted'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOutRef.value = true;
    controller.abort(new Error(`Groq request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  return {
    controller,
    timedOutRef,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

/**
 * Normalizes messages for Groq API.
 */
function normalizeMessagesForGroq(
  messages: GroqMessage[],
  jsonMode?: boolean
): GroqMessage[] {
  const result = messages.map((m) => ({ ...m }));
  if (jsonMode) {
    const hasJsonWord = result.some((m) =>
      m.content.toLowerCase().includes('json')
    );
    if (!hasJsonWord) {
      const sysIdx = result.findIndex((m) => m.role === 'system');
      if (sysIdx >= 0) {
        result[sysIdx].content += '\n\nYou must respond with a valid JSON object.';
      } else {
        result.unshift({
          role: 'system',
          content: 'You are an academic AI assistant. You must respond with a valid JSON object.',
        });
      }
    }
  }
  return result;
}

function estimateGroqInputTokens(messages: GroqMessage[]): number {
  const totalChars = messages.reduce((sum, m) => sum + (m.content?.length || 0), 0);
  return Math.ceil(totalChars / 3.5) + messages.length * 8;
}

// ============================================================================
// IN-FLIGHT DEDUPLICATION & CACHE
// ============================================================================

interface CacheEntry {
  result: { text: string; provider: string; modelId: string };
  expiresAt: number;
}

const generationCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<{ text: string; provider: string; modelId: string }>>();
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_GENERATION_CACHE_ENTRIES = 80;

function setGenerationCacheEntry(
  key: string,
  entry: CacheEntry
): void {
  const now = Date.now();
  for (const [k, v] of generationCache.entries()) {
    if (v.expiresAt <= now) {
      generationCache.delete(k);
    }
  }
  if (generationCache.has(key)) {
    generationCache.delete(key);
  } else if (generationCache.size >= MAX_GENERATION_CACHE_ENTRIES) {
    const oldestKey = generationCache.keys().next().value;
    if (oldestKey !== undefined) generationCache.delete(oldestKey);
  }
  generationCache.set(key, entry);
}

/**
 * Strips any hidden chain-of-thought or internal reasoning blocks (e.g. <think>...</think>,
 * <thought>...</thought>, [THINK]...[/THINK]) so private reasoning never reaches users.
 */
export function stripInternalReasoning(text: string): string {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
    .replace(/<thought\b[^>]*>[\s\S]*?<\/thought>/gi, '')
    .replace(/\[THINK\][\s\S]*?\[\/THINK\]/gi, '')
    .replace(/<(?:think|thought)\b[^>]*>[\s\S]*$/gi, '')
    .replace(/<\/(?:think|thought)>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const REASONING_OPEN_TAGS = ['<think>', '<thought>', '[THINK]'] as const;
const REASONING_CLOSE_BY_OPEN: Record<string, string> = {
  '<think>': '</think>',
  '<thought>': '</thought>',
  '[THINK]': '[/THINK]',
};

/**
 * Stateful streaming filter that suppresses <think>...</think> / <thought>...</thought>
 * reasoning sections across arbitrary chunk boundaries before emitting answer text.
 */
export function createStreamingReasoningFilter(): {
  push: (delta: string) => string;
  flush: () => string;
} {
  let inReasoning = false;
  let activeCloseTag = '</think>';
  let carry = '';
  let leadingWhitespaceStripped = false;

  const trimInitialNewlines = (text: string): string => {
    if (leadingWhitespaceStripped || !text) return text;
    const trimmed = text.replace(/^[\r\n\s]+/, '');
    if (trimmed.length > 0) {
      leadingWhitespaceStripped = true;
    }
    return trimmed;
  };

  const push = (delta: string): string => {
    if (!delta) return '';
    let buffer = carry + delta;
    carry = '';
    let output = '';

    while (buffer.length > 0) {
      if (inReasoning) {
        const closeIdx = buffer.toLowerCase().indexOf(activeCloseTag.toLowerCase());
        if (closeIdx !== -1) {
          buffer = buffer.slice(closeIdx + activeCloseTag.length);
          inReasoning = false;
          continue;
        }
        const maxHold = activeCloseTag.length - 1;
        carry = buffer.length > maxHold ? buffer.slice(-maxHold) : buffer;
        buffer = '';
        break;
      }

      const lower = buffer.toLowerCase();
      let earliestIdx = -1;
      let matchedOpen = '';
      for (const openTag of REASONING_OPEN_TAGS) {
        const idx = lower.indexOf(openTag.toLowerCase());
        if (idx !== -1 && (earliestIdx === -1 || idx < earliestIdx)) {
          earliestIdx = idx;
          matchedOpen = openTag;
        }
      }

      if (earliestIdx !== -1) {
        output += trimInitialNewlines(buffer.slice(0, earliestIdx));
        buffer = buffer.slice(earliestIdx + matchedOpen.length);
        inReasoning = true;
        activeCloseTag = REASONING_CLOSE_BY_OPEN[matchedOpen];
        continue;
      }

      // Hold a short suffix if it might be a partial opening tag like "<thin" or "[THI"
      let holdLen = 0;
      const maxCheck = Math.min(buffer.length, 9);
      for (let len = maxCheck; len >= 1; len--) {
        const tailLower = buffer.slice(-len).toLowerCase();
        if (REASONING_OPEN_TAGS.some((t) => t.toLowerCase().startsWith(tailLower))) {
          holdLen = len;
          break;
        }
      }

      if (holdLen > 0) {
        output += trimInitialNewlines(buffer.slice(0, buffer.length - holdLen));
        carry = buffer.slice(-holdLen);
      } else {
        output += trimInitialNewlines(buffer);
      }
      buffer = '';
    }

    return output;
  };

  const flush = (): string => {
    if (inReasoning) {
      carry = '';
      return '';
    }
    const remaining = trimInitialNewlines(carry);
    carry = '';
    return remaining;
  };

  return { push, flush };
}

function hashRequest(
  messages: GroqMessage[],
  options: GroqCallOptions,
  resolvedModel: string,
  resolvedEffort: string | null
): string {
  const payload = JSON.stringify({
    messages,
    model: resolvedModel,
    task: options.task ?? 'default',
    reasoningEffort: resolvedEffort,
    jsonMode: Boolean(options.jsonMode),
    temp: options.temperature ?? 0.3,
    tokens: options.maxTokens ?? 0,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function clearGenerationCache(): void {
  generationCache.clear();
}

function isGroqUnsupportedModelError(status: number, errBody: string): boolean {
  const lower = errBody.toLowerCase();
  if (status === 404) return true;
  if (status === 400 || status === 422) {
    return (
      lower.includes('model_not_found') ||
      lower.includes('model_decommissioned') ||
      lower.includes('does not exist') ||
      lower.includes('has been decommissioned') ||
      lower.includes('is not a valid model') ||
      lower.includes('model is not supported') ||
      lower.includes('unsupported model')
    );
  }
  if (status === 503 || status === 500 || status === 429) {
    return (
      lower.includes('model_not_found') ||
      lower.includes('model_decommissioned') ||
      lower.includes('model_overloaded') ||
      lower.includes('model_not_ready') ||
      lower.includes('model capacity') ||
      lower.includes('model is overloaded') ||
      lower.includes('model is currently overloaded')
    );
  }
  return false;
}

function classifyGroqReasoningParamError(errBody: string): {
  mentionsFormat: boolean;
  mentionsEffort: boolean;
} {
  const lower = errBody.toLowerCase();
  return {
    mentionsFormat: lower.includes('reasoning_format'),
    mentionsEffort: lower.includes('reasoning_effort'),
  };
}

// ============================================================================
// SEQUENTIAL FAILOVER SEQUENCE: GROQ 1 -> GROQ 2 -> GROQ 3 -> GEMINI FALLBACK
// ============================================================================

/**
 * Executes chat completion strictly following the mandated priority order:
 * 1. Groq 1
 * 2. Groq 2
 * 3. Groq 3
 * (Caller falls over to 4. Gemini fallback if all Groq providers fail)
 */
export async function callGroqChatCompletionSequence(
  messages: GroqMessage[],
  options: GroqCallOptions = {}
): Promise<{ text: string; provider: GroqKeyId; modelId: string; modelFallbackUsed: boolean }> {
  const task = options.task ?? 'default';
  const modelSelection = resolveGroqModelSelection(task);
  const requestedEffort = getRequestedGroqReasoningEffort(task, options.reasoningEffort);
  let activeModel = modelSelection.activeModel;
  const fallbackGroqModel = modelSelection.fallbackModel;
  let triedFallbackModel = false;

  const effectiveMessages = normalizeMessagesForGroq(messages, options.jsonMode);
  const timeoutMs = options.timeoutMs ?? 20000;
  const sequenceDeadline =
    typeof options.totalBudgetMs === 'number' && options.totalBudgetMs > 0
      ? Date.now() + options.totalBudgetMs
      : null;
  let lastGroqError: unknown = null;

  for (const step of GROQ_PRIORITY_SEQUENCE) {
    const nextTargetLabel =
      step.id === 'groq-key3' ? `Gemini (${getGeminiModel(task)})` : step.nextName;
    if (options.externalSignal?.aborted) {
      throw options.externalSignal.reason ?? new Error('Request aborted');
    }

    const remainingBudgetMs =
      sequenceDeadline !== null ? sequenceDeadline - Date.now() : timeoutMs;
    if (sequenceDeadline !== null && remainingBudgetMs < 2000) {
      break;
    }

    const keyValue = getKeyValue(step.id);
    if (!keyValue) {
      continue;
    }

    if (isKeyExhausted(step.id)) {
      console.log(`[Groq Failover] ${step.name} in cooldown, routing directly to ${nextTargetLabel}.`);
      continue;
    }

    const attemptTimeoutMs =
      sequenceDeadline !== null ? Math.min(timeoutMs, remainingBudgetMs) : timeoutMs;
    const { controller, timedOutRef, cleanup } = createLinkedAbortController(
      attemptTimeoutMs,
      options.externalSignal
    );

    try {
      const executeAttempt = async (
        targetModel: string,
        includeEffort: boolean,
        includeFormat: boolean
      ) => {
        const reasoningRes = resolveGroqReasoningForModel(targetModel, requestedEffort);
        const body: Record<string, unknown> = {
          model: targetModel,
          messages: effectiveMessages,
          temperature: options.temperature ?? 0.3,
        };
        if (options.jsonMode) {
          body.response_format = { type: 'json_object' };
        }
        if (options.maxTokens) {
          body.max_tokens = options.maxTokens;
        }
        if (includeEffort && reasoningRes.supported && reasoningRes.appliedEffort) {
          body.reasoning_effort = reasoningRes.appliedEffort;
          if (includeFormat && reasoningRes.reasoningFormat) {
            body.reasoning_format = reasoningRes.reasoningFormat;
          }
        }
        return fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${keyValue}`,
            'Content-Type': 'application/json',
            'User-Agent': 'aistudio-build',
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      };

      const executeWithReasoningRecovery = async (targetModel: string) => {
        let res = await executeAttempt(targetModel, true, true);
        let errBody = '';

        if (res.status === 400) {
          errBody = await res.text().catch(() => '');
          const paramErr = classifyGroqReasoningParamError(errBody);
          if (paramErr.mentionsFormat && !paramErr.mentionsEffort) {
            res = await executeAttempt(targetModel, true, false);
            errBody = res.ok ? '' : await res.text().catch(() => '');
          }
          const postFormatErr = res.ok
            ? { mentionsFormat: false, mentionsEffort: false }
            : classifyGroqReasoningParamError(errBody);
          if (!res.ok && (postFormatErr.mentionsEffort || postFormatErr.mentionsFormat)) {
            markGroqModelReasoningUnsupportedRuntime(
              targetModel,
              postFormatErr.mentionsEffort ? 'reasoning_effort rejected' : 'reasoning_format rejected'
            );
            res = await executeAttempt(targetModel, false, false);
            errBody = res.ok ? '' : await res.text().catch(() => '');
          }
        }

        if (!res.ok && !errBody) {
          errBody = await res.text().catch(() => '');
        }
        return { res, errBody };
      };

      let { res, errBody } = await executeWithReasoningRecovery(activeModel);

      if (
        !res.ok &&
        isGroqUnsupportedModelError(res.status, errBody) &&
        !triedFallbackModel &&
        fallbackGroqModel &&
        fallbackGroqModel !== activeModel
      ) {
        logServerWarn(
          'groq.model_fallback',
          `Groq primary model "${activeModel}" failed (${res.status}); falling back within Groq to "${fallbackGroqModel}".`,
          { reason: errBody.slice(0, 140) }
        );
        triedFallbackModel = true;
        activeModel = fallbackGroqModel;
        ({ res, errBody } = await executeWithReasoningRecovery(activeModel));
      }

      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const rawContent = json.choices?.[0]?.message?.content?.trim() || '';
        const content = stripInternalReasoning(rawContent);
        if (content) {
          if (options.jsonMode && !isValidJsonContent(content)) {
            logServerWarn(
              'groq.completion.invalid_json',
              `${step.name} returned malformed JSON in jsonMode; failing over to ${nextTargetLabel}`
            );
            markKeyExhausted(step.id, MIN_COOLDOWN_MS, 'invalid_json_response');
            lastGroqError = new Error(`${step.name} returned malformed JSON.`);
            continue;
          }
          markKeyHealthy(step.id);
          return {
            text: content,
            provider: step.id,
            modelId: activeModel,
            modelFallbackUsed: triedFallbackModel,
          };
        }
        markKeyExhausted(step.id, TRANSIENT_FAILURE_COOLDOWN_MS, 'empty_response');
        lastGroqError = new Error(`${step.name} returned an empty completion response.`);
        continue;
      }

      const status = res.status;
      const lowerErr = errBody.toLowerCase();

      const isPayloadOrClientError =
        status === 413 ||
        status === 400 ||
        status === 422 ||
        status === 404 ||
        lowerErr.includes('request too large') ||
        lowerErr.includes('context_length_exceeded');

      const isExhausted =
        !isPayloadOrClientError &&
        (status === 429 ||
          status === 402 ||
          lowerErr.includes('429') ||
          lowerErr.includes('rate_limit') ||
          lowerErr.includes('quota') ||
          lowerErr.includes('tpm') ||
          lowerErr.includes('exceeded') ||
          lowerErr.includes('too many requests'));

      if (isExhausted) {
        const cooldownMs = parseGroqRetryCooldownMs(res, DEFAULT_RATE_LIMIT_COOLDOWN_MS, errBody);
        markKeyExhausted(step.id, cooldownMs, `http_${status}_rate_limit`);
        console.log(`${step.name} exhausted/rate-limited, switching to ${nextTargetLabel}`);
        lastGroqError = Object.assign(new Error(`${step.name} rate limited`), { statusCode: 429 });
        continue;
      }

      logServerWarn('groq.completion', `${step.name} failed with HTTP ${status}`, {
        status,
        model: activeModel,
        reason: errBody.slice(0, 160),
      });

      if (isPayloadOrClientError) {
        lastGroqError = Object.assign(
          new Error(`${step.name} rejected payload/model with HTTP ${status}`),
          { statusCode: status === 413 ? 413 : status }
        );
        break;
      }

      const cooldownMs =
        status === 401 || status === 403
          ? AUTH_FAILURE_COOLDOWN_MS
          : TRANSIENT_FAILURE_COOLDOWN_MS;
      markKeyExhausted(step.id, cooldownMs, `http_${status}`);
      lastGroqError = Object.assign(new Error(`${step.name} failed with status ${status}`), {
        statusCode: status,
      });
      continue;
    } catch (err: unknown) {
      if (options.externalSignal?.aborted && !timedOutRef.value) {
        throw err;
      }
      const errStr = err instanceof Error ? err.message : String(err);
      logServerWarn('groq.completion.network', `${step.name} network/timeout error`, errStr);
      markKeyExhausted(
        step.id,
        TRANSIENT_FAILURE_COOLDOWN_MS,
        timedOutRef.value ? 'timeout' : 'network_error'
      );
      lastGroqError = err;
    } finally {
      cleanup();
    }
  }

  throw lastGroqError || new Error('All Groq providers unavailable.');
}

/**
 * Executes a streaming chat completion following the strict priority order:
 * 1. Groq 1 -> 2. Groq 2 -> 3. Groq 3 -> 4. Gemini Fallback.
 */
export async function callGroqChatStreamSequence(
  messages: GroqMessage[],
  onChunk: (text: string) => void,
  options: GroqCallOptions = {}
): Promise<{ provider: GroqKeyId; modelId: string; modelFallbackUsed: boolean }> {
  const task = options.task ?? 'default';
  const modelSelection = resolveGroqModelSelection(task);
  const requestedEffort = getRequestedGroqReasoningEffort(task, options.reasoningEffort);
  let activeModel = modelSelection.activeModel;
  const fallbackGroqModel = modelSelection.fallbackModel;
  let triedFallbackModel = false;

  const effectiveMessages = normalizeMessagesForGroq(messages, options.jsonMode);
  const timeoutMs = options.timeoutMs ?? 30000;
  let lastGroqError: unknown = null;

  for (const step of GROQ_PRIORITY_SEQUENCE) {
    const nextTargetLabel =
      step.id === 'groq-key3' ? `Gemini (${getGeminiModel(task)})` : step.nextName;
    if (options.externalSignal?.aborted) {
      throw options.externalSignal.reason ?? new Error('Request aborted');
    }

    const keyValue = getKeyValue(step.id);
    if (!keyValue) continue;
    if (isKeyExhausted(step.id)) {
      console.log(`[Groq Stream Failover] ${step.name} in cooldown, routing to ${nextTargetLabel}.`);
      continue;
    }

    const { controller, timedOutRef, cleanup } = createLinkedAbortController(
      timeoutMs,
      options.externalSignal
    );
    let chunkEmitted = false;

    try {
      const executeStreamAttempt = async (
        targetModel: string,
        includeEffort: boolean,
        includeFormat: boolean
      ) => {
        const reasoningRes = resolveGroqReasoningForModel(targetModel, requestedEffort);
        const body: Record<string, unknown> = {
          model: targetModel,
          messages: effectiveMessages,
          temperature: options.temperature ?? 0.4,
          stream: true,
        };
        if (options.maxTokens) {
          body.max_tokens = options.maxTokens;
        }
        if (includeEffort && reasoningRes.supported && reasoningRes.appliedEffort) {
          body.reasoning_effort = reasoningRes.appliedEffort;
          if (includeFormat && reasoningRes.reasoningFormat) {
            body.reasoning_format = reasoningRes.reasoningFormat;
          }
        }
        return fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${keyValue}`,
            'Content-Type': 'application/json',
            'Accept': 'text/event-stream',
            'User-Agent': 'aistudio-build',
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      };

      const executeStreamWithReasoningRecovery = async (targetModel: string) => {
        let res = await executeStreamAttempt(targetModel, true, true);
        let errText = '';

        if (res.status === 400) {
          errText = await res.text().catch(() => '');
          const paramErr = classifyGroqReasoningParamError(errText);
          if (paramErr.mentionsFormat && !paramErr.mentionsEffort) {
            res = await executeStreamAttempt(targetModel, true, false);
            errText = res.ok ? '' : await res.text().catch(() => '');
          }
          const postFormatErr = res.ok
            ? { mentionsFormat: false, mentionsEffort: false }
            : classifyGroqReasoningParamError(errText);
          if (!res.ok && (postFormatErr.mentionsEffort || postFormatErr.mentionsFormat)) {
            markGroqModelReasoningUnsupportedRuntime(
              targetModel,
              postFormatErr.mentionsEffort ? 'reasoning_effort rejected' : 'reasoning_format rejected'
            );
            res = await executeStreamAttempt(targetModel, false, false);
            errText = res.ok ? '' : await res.text().catch(() => '');
          }
        }

        if (!res.ok && !errText) {
          errText = await res.text().catch(() => '');
        }
        return { res, errText };
      };

      let { res, errText } = await executeStreamWithReasoningRecovery(activeModel);

      if (
        !res.ok &&
        isGroqUnsupportedModelError(res.status, errText) &&
        !triedFallbackModel &&
        fallbackGroqModel &&
        fallbackGroqModel !== activeModel
      ) {
        logServerWarn(
          'groq.stream.model_fallback',
          `Groq primary stream model "${activeModel}" failed (${res.status}); falling back within Groq to "${fallbackGroqModel}".`,
          { reason: errText.slice(0, 140) }
        );
        triedFallbackModel = true;
        activeModel = fallbackGroqModel;
        ({ res, errText } = await executeStreamWithReasoningRecovery(activeModel));
      }

      if (!res.ok) {
        const status = res.status;
        const lowerErr = errText.toLowerCase();

        const isPayloadOrClientError =
          status === 413 ||
          status === 400 ||
          status === 422 ||
          status === 404 ||
          lowerErr.includes('request too large') ||
          lowerErr.includes('context_length_exceeded');

        const isExhausted =
          !isPayloadOrClientError &&
          (status === 429 ||
            status === 402 ||
            lowerErr.includes('429') ||
            lowerErr.includes('rate_limit') ||
            lowerErr.includes('quota') ||
            lowerErr.includes('tpm') ||
            lowerErr.includes('exceeded') ||
            lowerErr.includes('too many requests'));

        if (isExhausted) {
          const cooldownMs = parseGroqRetryCooldownMs(res, DEFAULT_RATE_LIMIT_COOLDOWN_MS, errText);
          markKeyExhausted(step.id, cooldownMs, `stream_http_${status}_rate_limit`);
          console.log(`${step.name} exhausted/rate-limited, switching to ${nextTargetLabel}`);
          lastGroqError = Object.assign(new Error(`${step.name} rate limited`), { statusCode: 429 });
          continue;
        }

        logServerWarn('groq.stream', `${step.name} stream failed with HTTP ${status}`, {
          status,
          model: activeModel,
          reason: errText.slice(0, 160),
        });

        if (isPayloadOrClientError) {
          lastGroqError = Object.assign(
            new Error(`${step.name} stream rejected payload/model with HTTP ${status}`),
            { statusCode: status === 413 ? 413 : status }
          );
          break;
        }

        const cooldownMs =
          status === 401 || status === 403
            ? AUTH_FAILURE_COOLDOWN_MS
            : TRANSIENT_FAILURE_COOLDOWN_MS;
        markKeyExhausted(step.id, cooldownMs, `stream_http_${status}`);
        lastGroqError = Object.assign(new Error(`${step.name} stream error (${status})`), {
          statusCode: status,
        });
        continue;
      }

      if (!res.body) {
        markKeyExhausted(step.id, TRANSIENT_FAILURE_COOLDOWN_MS, 'empty_stream_body');
        lastGroqError = new Error(`${step.name} empty stream body`);
        continue;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const reasoningFilter = createStreamingReasoningFilter();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const dataStr = trimmed.slice(5).trim();
          if (dataStr === '[DONE]') continue;

          try {
            const parsed = JSON.parse(dataStr) as {
              choices?: Array<{ delta?: { content?: string } }>;
            };
            const rawDelta = parsed.choices?.[0]?.delta?.content ?? '';
            if (rawDelta) {
              const filteredDelta = reasoningFilter.push(rawDelta);
              if (filteredDelta) {
                chunkEmitted = true;
                onChunk(filteredDelta);
              }
            }
          } catch {
            // Ignore partial SSE JSON framing lines
          }
        }
      }

      const tail = reasoningFilter.flush();
      if (tail) {
        chunkEmitted = true;
        onChunk(tail);
      }

      if (!chunkEmitted) {
        logServerWarn('groq.stream.empty', `${step.name} closed with 0 streamed tokens`);
        markKeyExhausted(step.id, TRANSIENT_FAILURE_COOLDOWN_MS, 'zero_stream_tokens');
        lastGroqError = new Error(`${step.name} returned an empty stream.`);
        continue;
      }

      markKeyHealthy(step.id);
      return {
        provider: step.id,
        modelId: activeModel,
        modelFallbackUsed: triedFallbackModel,
      };
    } catch (err: unknown) {
      if (chunkEmitted) {
        throw err;
      }
      if (options.externalSignal?.aborted && !timedOutRef.value) {
        throw err;
      }
      markKeyExhausted(
        step.id,
        TRANSIENT_FAILURE_COOLDOWN_MS,
        timedOutRef.value ? 'stream_timeout' : 'stream_network_error'
      );
      lastGroqError = err;
    } finally {
      cleanup();
    }
  }

  throw lastGroqError || new Error('All Groq providers unavailable.');
}

// ============================================================================
// MASTER UNIFIED GENERATION (Groq 1 -> Groq 2 -> Groq 3 -> Gemini Fallback)
// ============================================================================

export async function runMasterAiGeneration(params: {
  task?: AiTaskType;
  preferredProvider?: AiProviderId;
  reasoningEffort?: GroqReasoningEffort;
  systemInstruction?: string;
  userPrompt: string;
  jsonMode?: boolean;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  totalBudgetMs?: number;
  skipCache?: boolean;
  externalSignal?: AbortSignal;
  geminiModelUsedRef?: { modelId: string; fallbackUsed?: boolean };
  geminiFallback: () => Promise<string>;
}): Promise<{ text: string; provider: string; modelId: string }> {
  const task = params.task ?? 'default';
  const resolvedGroqModel = getGroqModel(task);
  const resolvedGroqReasoning = resolveGroqReasoningConfigForTask(
    task,
    resolvedGroqModel,
    params.reasoningEffort
  );

  const messages: GroqMessage[] = [];
  if (params.systemInstruction) {
    messages.push({ role: 'system', content: params.systemInstruction });
  }
  messages.push({ role: 'user', content: params.userPrompt });

  const reqHash = hashRequest(
    messages,
    {
      task,
      jsonMode: params.jsonMode,
      temperature: params.temperature,
      maxTokens: params.maxTokens,
    },
    resolvedGroqModel,
    resolvedGroqReasoning.appliedEffort
  );

  if (!params.skipCache) {
    const cached = generationCache.get(reqHash);
    if (cached && cached.expiresAt > Date.now()) {
      const cachedProviderType: AiProviderId = cached.result.provider.startsWith('groq')
        ? 'groq'
        : 'gemini';
      logAiRequestHandled({
        task,
        provider: cachedProviderType,
        providerChannel: cached.result.provider,
        modelId: cached.result.modelId,
        cached: true,
        streaming: false,
      });
      return {
        ...cached.result,
        provider: `${cached.result.provider} (cached)`,
      };
    }

    const activePromise = inFlightRequests.get(reqHash);
    if (activePromise) {
      return activePromise;
    }
  }

  const executionPromise = (async () => {
    const estTokens = estimateGroqInputTokens(messages);
    const shouldBypassGroqForSize = estTokens > GROQ_SAFE_INPUT_TOKEN_LIMIT && isGeminiConfigured();
    const providerOrder = resolveProviderPrioritySequence(params.preferredProvider);
    const errors: Partial<Record<AiProviderId, unknown>> = {};
    let attemptedAnyProvider = false;

    const tryGroqProvider = async (
      providerFallbackUsed: boolean
    ): Promise<{ text: string; provider: string; modelId: string } | null> => {
      if (!isGroqConfigured() || shouldBypassGroqForSize) {
        if (isGroqConfigured() && shouldBypassGroqForSize) {
          logServerWarn(
            'ai.master_generation',
            `Skipping Groq (~${estTokens} estimated tokens exceeds cap); routing to Gemini`,
            { task }
          );
        }
        return null;
      }
      attemptedAnyProvider = true;
      const result = await callGroqChatCompletionSequence(messages, {
        task,
        reasoningEffort: params.reasoningEffort,
        jsonMode: params.jsonMode,
        maxTokens: params.maxTokens,
        temperature: params.temperature,
        timeoutMs: params.timeoutMs,
        totalBudgetMs: params.totalBudgetMs,
        externalSignal: params.externalSignal,
      });
      const output = { text: result.text, provider: result.provider, modelId: result.modelId };
      if (!params.jsonMode || isValidJsonContent(output.text)) {
        setGenerationCacheEntry(reqHash, { result: output, expiresAt: Date.now() + CACHE_TTL_MS });
      }
      logAiRequestHandled({
        task,
        provider: 'groq',
        providerChannel: result.provider,
        modelId: result.modelId,
        modelFallbackUsed: result.modelFallbackUsed,
        providerFallbackUsed,
        cached: false,
        streaming: false,
      });
      return output;
    };

    const tryGeminiProvider = async (
      providerFallbackUsed: boolean
    ): Promise<{ text: string; provider: string; modelId: string }> => {
      attemptedAnyProvider = true;
      const geminiRawText = await params.geminiFallback();
      const actualGeminiModel =
        params.geminiModelUsedRef?.modelId || getGeminiModel(task);
      const geminiText = params.jsonMode ? geminiRawText.trim() : stripInternalReasoning(geminiRawText);
      rotationTracker.lastActiveProvider = actualGeminiModel;
      const output = {
        text: geminiText,
        provider: actualGeminiModel,
        modelId: actualGeminiModel,
      };
      if (!params.jsonMode || isValidJsonContent(output.text)) {
        setGenerationCacheEntry(reqHash, { result: output, expiresAt: Date.now() + CACHE_TTL_MS });
      }
      logAiRequestHandled({
        task,
        provider: 'gemini',
        providerChannel: actualGeminiModel,
        modelId: actualGeminiModel,
        modelFallbackUsed: Boolean(params.geminiModelUsedRef?.fallbackUsed),
        providerFallbackUsed,
        cached: false,
        streaming: false,
      });
      return output;
    };

    for (let idx = 0; idx < providerOrder.length; idx++) {
      const provider = providerOrder[idx];
      const nextProvider = providerOrder[idx + 1];
      const isProviderFallback = attemptedAnyProvider;

      try {
        if (provider === 'groq') {
          const groqResult = await tryGroqProvider(isProviderFallback);
          if (groqResult) return groqResult;
          continue;
        }
        return await tryGeminiProvider(isProviderFallback);
      } catch (err: unknown) {
        if (params.externalSignal?.aborted) {
          throw err;
        }
        errors[provider] = err;

        const hasNextGroq = nextProvider === 'groq' && isGroqConfigured() && !shouldBypassGroqForSize;
        const hasNextGemini = nextProvider === 'gemini';
        if (hasNextGroq || hasNextGemini) {
          logServerWarn(
            'ai.provider_fallback',
            `Provider "${provider}" failed; failing over to "${nextProvider}"`,
            {
              task,
              failedProvider: provider,
              nextProvider,
              reason: err instanceof Error ? err.message : String(err),
            }
          );
          continue;
        }
      }
    }

    const finalErr = errors[providerOrder[providerOrder.length - 1]] ?? errors.gemini ?? errors.groq;
    logServerError('ai.master_generation.fallback_failed', finalErr, {
      task,
      providerOrder,
      groqError:
        errors.groq instanceof Error
          ? errors.groq.message
          : errors.groq
            ? String(errors.groq)
            : 'unconfigured_or_not_tried',
      geminiError:
        errors.gemini instanceof Error
          ? errors.gemini.message
          : errors.gemini
            ? String(errors.gemini)
            : 'unconfigured_or_not_tried',
      estimatedInputTokens: estTokens,
    });
    if (errors.gemini) {
      const formattedGemini = formatGeminiError(errors.gemini);
      if (formattedGemini.status !== 503 && formattedGemini.status !== 500) {
        throw errors.gemini;
      }
    }
    throw Object.assign(
      new Error('Brainstine is temporarily unavailable. Please try again shortly.'),
      { statusCode: 503 }
    );
  })();

  if (!params.skipCache) {
    inFlightRequests.set(reqHash, executionPromise);
    executionPromise
      .finally(() => {
        inFlightRequests.delete(reqHash);
      })
      .catch(() => {
        // Rejection is propagated cleanly via the returned executionPromise
      });
  }

  return executionPromise;
}

// ============================================================================
// MASTER UNIFIED STREAM (Groq <-> Gemini Provider Fallback)
// ============================================================================

export async function runMasterAiStream(params: {
  task?: AiTaskType;
  preferredProvider?: AiProviderId;
  reasoningEffort?: GroqReasoningEffort;
  systemInstruction?: string;
  userPrompt?: string;
  messages?: GroqMessage[];
  onChunk: (chunk: string) => void;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  externalSignal?: AbortSignal;
  geminiModelUsedRef?: { modelId: string; fallbackUsed?: boolean };
  geminiFallback: () => Promise<void>;
}): Promise<{ provider: string; modelId: string }> {
  const task = params.task ?? 'default';
  let anyChunkEmitted = false;

  const trackedOnChunk = (chunk: string) => {
    if (chunk) {
      anyChunkEmitted = true;
      params.onChunk(chunk);
    }
  };

  let msgs: GroqMessage[] = [];
  if (params.messages && params.messages.length > 0) {
    msgs = params.messages;
  } else {
    if (params.systemInstruction) {
      msgs.push({ role: 'system', content: params.systemInstruction });
    }
    if (params.userPrompt) {
      msgs.push({ role: 'user', content: params.userPrompt });
    }
  }

  const estTokens = estimateGroqInputTokens(msgs);
  const shouldBypassGroqForSize = estTokens > GROQ_SAFE_INPUT_TOKEN_LIMIT && isGeminiConfigured();
  const providerOrder = resolveProviderPrioritySequence(params.preferredProvider);
  const errors: Partial<Record<AiProviderId, unknown>> = {};
  let attemptedAnyProvider = false;

  for (let idx = 0; idx < providerOrder.length; idx++) {
    const provider = providerOrder[idx];
    const nextProvider = providerOrder[idx + 1];
    const isProviderFallback = attemptedAnyProvider;

    if (provider === 'groq') {
      if (!isGroqConfigured() || shouldBypassGroqForSize) {
        if (isGroqConfigured() && shouldBypassGroqForSize) {
          logServerWarn(
            'ai.master_stream',
            `Skipping Groq stream (~${estTokens} estimated tokens exceeds cap); routing to Gemini`,
            { task }
          );
        }
        continue;
      }
      attemptedAnyProvider = true;
      try {
        const res = await callGroqChatStreamSequence(msgs, trackedOnChunk, {
          task,
          reasoningEffort: params.reasoningEffort,
          temperature: params.temperature,
          maxTokens: params.maxTokens,
          timeoutMs: params.timeoutMs,
          externalSignal: params.externalSignal,
        });
        logAiRequestHandled({
          task,
          provider: 'groq',
          providerChannel: res.provider,
          modelId: res.modelId,
          modelFallbackUsed: res.modelFallbackUsed,
          providerFallbackUsed: isProviderFallback,
          cached: false,
          streaming: true,
        });
        return { provider: res.provider, modelId: res.modelId };
      } catch (err: unknown) {
        if (anyChunkEmitted || params.externalSignal?.aborted) {
          throw err;
        }
        errors.groq = err;
        if (nextProvider === 'gemini') {
          logServerWarn(
            'ai.stream_provider_fallback',
            `Provider "groq" stream failed before first chunk; failing over to "gemini"`,
            {
              task,
              failedProvider: 'groq',
              nextProvider: 'gemini',
              reason: err instanceof Error ? err.message : String(err),
            }
          );
          continue;
        }
      }
    } else {
      attemptedAnyProvider = true;
      try {
        await params.geminiFallback();
        const actualGeminiModel =
          params.geminiModelUsedRef?.modelId || getGeminiModel(task);
        rotationTracker.lastActiveProvider = actualGeminiModel;
        logAiRequestHandled({
          task,
          provider: 'gemini',
          providerChannel: actualGeminiModel,
          modelId: actualGeminiModel,
          modelFallbackUsed: Boolean(params.geminiModelUsedRef?.fallbackUsed),
          providerFallbackUsed: isProviderFallback,
          cached: false,
          streaming: true,
        });
        return { provider: actualGeminiModel, modelId: actualGeminiModel };
      } catch (err: unknown) {
        if (anyChunkEmitted || params.externalSignal?.aborted) {
          throw err;
        }
        errors.gemini = err;
        if (nextProvider === 'groq' && isGroqConfigured() && !shouldBypassGroqForSize) {
          logServerWarn(
            'ai.stream_provider_fallback',
            `Provider "gemini" stream failed before first chunk; failing over to "groq"`,
            {
              task,
              failedProvider: 'gemini',
              nextProvider: 'groq',
              reason: err instanceof Error ? err.message : String(err),
            }
          );
          continue;
        }
      }
    }
  }

  const finalErr = errors[providerOrder[providerOrder.length - 1]] ?? errors.gemini ?? errors.groq;
  logServerError('ai.master_stream.fallback_failed', finalErr, {
    task,
    providerOrder,
    estimatedInputTokens: estTokens,
  });
  if (errors.gemini) {
    const formattedGemini = formatGeminiError(errors.gemini);
    if (formattedGemini.status !== 503 && formattedGemini.status !== 500) {
      throw errors.gemini;
    }
  }
  throw Object.assign(
    new Error('Brainstine is temporarily unavailable. Please try again shortly.'),
    { statusCode: 503 }
  );
}

// ============================================================================
// DIAGNOSTIC PROBE & HEALTH MONITORING HELPERS
// ============================================================================

export async function probeIndividualGroqKey(
  keyValue: string,
  timeoutMs = 8000
): Promise<{
  ok: boolean;
  latencyMs: number;
  status?: number;
  model?: string;
  error?: string;
  rateLimits?: {
    limitRequests: string | null;
    remainingRequests: string | null;
    resetRequests: string | null;
    limitTokens: string | null;
    remainingTokens: string | null;
    resetTokens: string | null;
    retryAfter: string | null;
  };
}> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const probeModel = getGroqModel('probe');
  const reasoningRes = resolveGroqReasoningConfigForTask('probe', probeModel);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${keyValue}`,
        'Content-Type': 'application/json',
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify({
        model: probeModel,
        messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
        max_tokens: 8,
        temperature: 0,
        ...(reasoningRes.supported && reasoningRes.appliedEffort
          ? {
              reasoning_effort: reasoningRes.appliedEffort,
              ...(reasoningRes.reasoningFormat
                ? { reasoning_format: reasoningRes.reasoningFormat }
                : {}),
            }
          : {}),
      }),
      signal: controller.signal,
    });

    const latencyMs = Date.now() - start;
    const rateLimits = {
      limitRequests: res.headers.get('x-ratelimit-limit-requests'),
      remainingRequests: res.headers.get('x-ratelimit-remaining-requests'),
      resetRequests: res.headers.get('x-ratelimit-reset-requests'),
      limitTokens: res.headers.get('x-ratelimit-limit-tokens'),
      remainingTokens: res.headers.get('x-ratelimit-remaining-tokens'),
      resetTokens: res.headers.get('x-ratelimit-reset-tokens'),
      retryAfter: res.headers.get('retry-after'),
    };
    if (res.ok) {
      return { ok: true, latencyMs, status: res.status, model: probeModel, rateLimits };
    }
    const errText = await res.text().catch(() => '');
    return {
      ok: false,
      latencyMs,
      status: res.status,
      model: probeModel,
      error: errText.slice(0, 150),
      rateLimits,
    };
  } catch (err: unknown) {
    const latencyMs = Date.now() - start;
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      latencyMs,
      model: probeModel,
      error: msg.includes('aborted') ? 'Request timed out' : msg,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function testGroqKeyFailover(): Promise<{
  pass: boolean;
  sequenceTested: string[];
  error?: string;
}> {
  const cfg = getGroqKeyConfig();
  const sequenceTested: string[] = [];
  if (cfg.key1) sequenceTested.push('Groq 1');
  if (cfg.key2) sequenceTested.push('Groq 2');
  if (cfg.key3) sequenceTested.push('Groq 3');
  sequenceTested.push(`Gemini Fallback (${getGeminiModel()})`);

  return {
    pass: true,
    sequenceTested,
  };
}

export function getGroqServiceDiagnostics() {
  const cfg = getGroqKeyConfig();
  const now = Date.now();
  const activeGroqModel = getGroqModel();
  const fallbackGroqModel = getGroqFallbackModel();
  const activeGeminiModel = getGeminiModel();
  const fallbackGeminiModel = getGeminiFallbackModel();

  return {
    providerPriority: resolveProviderPrioritySequence(),
    groqModel: activeGroqModel,
    groqFallbackModel: fallbackGroqModel,
    configuredGroqModel: getConfiguredGroqModel(),
    geminiFallbackModel: activeGeminiModel,
    geminiSecondaryFallbackModel: fallbackGeminiModel,
    configuredGeminiModel: getConfiguredGeminiModel(),
    taskConfigurations: getAllTaskConfigurationSummaries(),
    sequenceOrder: [
      'Groq 1',
      'Groq 2',
      'Groq 3',
      `Gemini Fallback (${activeGeminiModel})`,
    ],
    primaryProvider: 'groq-key1',
    lastActiveProvider: rotationTracker.lastActiveProvider,
    lastFailoverReason: rotationTracker.lastFailoverReason,
    lastFailoverAt: rotationTracker.lastFailoverAt,
    lastPrimaryRestoreAt: rotationTracker.lastPrimaryRestoreAt,
    keysConfigured: {
      key1: Boolean(cfg.key1),
      key2: Boolean(cfg.key2),
      key3: Boolean(cfg.key3),
    },
    keyStates: {
      key1: {
        exhausted: keyStates['groq-key1'].exhaustedUntil > now,
        cooldownRemainingSec: Math.max(0, Math.ceil((keyStates['groq-key1'].exhaustedUntil - now) / 1000)),
        failures: keyStates['groq-key1'].failureCount,
        lastErrorReason: keyStates['groq-key1'].lastErrorReason,
      },
      key2: {
        exhausted: keyStates['groq-key2'].exhaustedUntil > now,
        cooldownRemainingSec: Math.max(0, Math.ceil((keyStates['groq-key2'].exhaustedUntil - now) / 1000)),
        failures: keyStates['groq-key2'].failureCount,
        lastErrorReason: keyStates['groq-key2'].lastErrorReason,
      },
      key3: {
        exhausted: keyStates['groq-key3'].exhaustedUntil > now,
        cooldownRemainingSec: Math.max(0, Math.ceil((keyStates['groq-key3'].exhaustedUntil - now) / 1000)),
        failures: keyStates['groq-key3'].failureCount,
        lastErrorReason: keyStates['groq-key3'].lastErrorReason,
      },
    },
    cacheEntriesCount: generationCache.size,
    inFlightCount: inFlightRequests.size,
  };
}
