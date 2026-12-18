import { ThinkingLevel } from '@google/genai';

export type AiTaskType =
  | 'chatbot'
  | 'tutor'
  | 'summarization'
  | 'quiz_generation'
  | 'grading'
  | 'extraction'
  | 'probe'
  | 'default';

export type AiProviderId = 'groq' | 'gemini';
export type GroqReasoningEffort = 'low' | 'medium' | 'high';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite' as const;
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b' as const;
export const DEFAULT_GROQ_FALLBACK_MODEL = 'llama-3.3-70b-versatile' as const;
export const DEFAULT_IMAGE_GEN_MODEL = 'flux-schnell' as const;

export function resolveProviderPrioritySequence(
  preferredProvider?: AiProviderId
): AiProviderId[] {
  if (preferredProvider === 'gemini') return ['gemini', 'groq'];
  if (preferredProvider === 'groq') return ['groq', 'gemini'];

  const rawEnv = process.env.AI_PRIMARY_PROVIDER?.trim().toLowerCase();
  if (rawEnv === 'gemini') return ['gemini', 'groq'];
  if (rawEnv && rawEnv !== 'groq') {
    warnOnce(
      `ai-primary-provider:${rawEnv}`,
      `[AI Config] Ignoring invalid AI_PRIMARY_PROVIDER="${rawEnv}". Allowed values: groq, gemini. Defaulting to "groq".`
    );
  }
  return ['groq', 'gemini'];
}

export interface TaskReasoningProfile {
  task: AiTaskType;
  geminiThinkingLevel: ThinkingLevel;
  groqReasoningEffort: GroqReasoningEffort;
  rationale: string;
}

/**
 * Deliberate per-task reasoning defaults balancing response quality against latency and free-tier quotas.
 * Higher-stakes pedagogical, synthesis, assessment, and grading tasks receive MEDIUM reasoning;
 * interactive chat stays LOW for fast responsiveness; OCR/transcription/probes remain MINIMAL/low.
 */
export const TASK_REASONING_PROFILES: Readonly<Record<AiTaskType, TaskReasoningProfile>> = {
  chatbot: {
    task: 'chatbot',
    geminiThinkingLevel: ThinkingLevel.LOW,
    groqReasoningEffort: 'low',
    rationale: 'Balances accuracy with low time-to-first-token for interactive Q&A.',
  },
  tutor: {
    task: 'tutor',
    geminiThinkingLevel: ThinkingLevel.MEDIUM,
    groqReasoningEffort: 'medium',
    rationale: 'Supports multi-step pedagogical scaffolding, worked examples, and misconception diagnosis.',
  },
  summarization: {
    task: 'summarization',
    geminiThinkingLevel: ThinkingLevel.MEDIUM,
    groqReasoningEffort: 'medium',
    rationale: 'Preserves cross-section relationships, distinctions, and accurate academic synthesis.',
  },
  quiz_generation: {
    task: 'quiz_generation',
    geminiThinkingLevel: ThinkingLevel.MEDIUM,
    groqReasoningEffort: 'medium',
    rationale: 'Improves distractor quality, answer-key consistency, and causal explanations.',
  },
  grading: {
    task: 'grading',
    geminiThinkingLevel: ThinkingLevel.MEDIUM,
    groqReasoningEffort: 'medium',
    rationale: 'Evaluates multi-point marking rubrics carefully for fair partial-credit scoring.',
  },
  extraction: {
    task: 'extraction',
    geminiThinkingLevel: ThinkingLevel.MINIMAL,
    groqReasoningEffort: 'low',
    rationale: 'Perceptual OCR and audio transcription gain little from deep reasoning overhead.',
  },
  probe: {
    task: 'probe',
    geminiThinkingLevel: ThinkingLevel.MINIMAL,
    groqReasoningEffort: 'low',
    rationale: 'Minimal token and quota overhead for connectivity and key-health probes.',
  },
  default: {
    task: 'default',
    geminiThinkingLevel: ThinkingLevel.LOW,
    groqReasoningEffort: 'low',
    rationale: 'Sensible balanced baseline when callers do not specify a specialized task.',
  },
};

const warnedMessages = new Set<string>();
const runtimeUnsupportedGeminiThinkingModels = new Set<string>();
const runtimeUnsupportedGroqReasoningModels = new Set<string>();

function warnOnce(key: string, message: string): void {
  if (warnedMessages.has(key)) return;
  warnedMessages.add(key);
  console.warn(message);
}

export function resetAiConfigStateForTests(): void {
  warnedMessages.clear();
  runtimeUnsupportedGeminiThinkingModels.clear();
  runtimeUnsupportedGroqReasoningModels.clear();
}

export function markGeminiModelThinkingUnsupportedRuntime(modelId: string, reason?: string): void {
  const normalized = modelId.trim().toLowerCase();
  if (!normalized) return;
  runtimeUnsupportedGeminiThinkingModels.add(normalized);
  warnOnce(
    `gemini-runtime-thinking:${normalized}`,
    `[AI Config] Gemini model "${modelId}" rejected thinkingConfig at runtime${reason ? ` (${reason})` : ''}; future calls to this model will omit thinkingConfig.`
  );
}

export function markGroqModelReasoningUnsupportedRuntime(modelId: string, reason?: string): void {
  const normalized = modelId.trim().toLowerCase();
  if (!normalized) return;
  runtimeUnsupportedGroqReasoningModels.add(normalized);
  warnOnce(
    `groq-runtime-reasoning:${normalized}`,
    `[AI Config] Groq model "${modelId}" rejected reasoning parameters at runtime${reason ? ` (${reason})` : ''}; future calls to this model will omit unsupported reasoning fields.`
  );
}

function getTaskEnvKeySuffix(task: AiTaskType): string {
  switch (task) {
    case 'chatbot':
      return 'CHATBOT';
    case 'tutor':
      return 'TUTOR';
    case 'summarization':
      return 'SUMMARIZATION';
    case 'quiz_generation':
      return 'QUIZ_GENERATION';
    case 'grading':
      return 'GRADING';
    case 'extraction':
      return 'EXTRACTION';
    case 'probe':
      return 'PROBE';
    default:
      return 'DEFAULT';
  }
}

export interface ModelValidationResult {
  valid: boolean;
  normalizedModel: string | null;
  reason: string | null;
}

const DEPRECATED_GEMINI_PREFIXES = [
  'gemini-1.0',
  'gemini-1.5',
  'gemini-2.0',
];

const DEPRECATED_GEMINI_EXACT = new Set([
  'gemini-pro',
  'gemini-pro-vision',
  'gemini-ultra',
]);

const SPECIALIZED_NON_TEXT_GEMINI_SUBSTRINGS = [
  'embedding',
  'imagen',
  'veo',
  'lyria',
  '-tts',
  'transcribe',
  '-live',
  'nano-banana',
  'genie',
  'gemini-decision',
];

const PAID_ONLY_GEMINI_MODELS = new Set([
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-2.5-pro',
  'gemini-3-pro',
  'gemini-3.1-pro',
]);

export function validateGeminiModelCandidate(rawCandidate: string | undefined | null): ModelValidationResult {
  if (typeof rawCandidate !== 'string') {
    return { valid: false, normalizedModel: null, reason: 'Empty or non-string Gemini model value.' };
  }
  const stripped = rawCandidate.trim().replace(/^models\//i, '');
  if (!stripped) {
    return { valid: false, normalizedModel: null, reason: 'Gemini model value is empty.' };
  }
  const lower = stripped.toLowerCase();
  if (
    lower === 'undefined' ||
    lower === 'null' ||
    lower === 'none' ||
    lower.startsWith('my_') ||
    !/^[a-z0-9][a-z0-9._-]{1,80}$/.test(lower)
  ) {
    return {
      valid: false,
      normalizedModel: null,
      reason: `Malformed Gemini model name "${stripped}".`,
    };
  }
  if (!lower.startsWith('gemini-')) {
    return {
      valid: false,
      normalizedModel: null,
      reason: `"${stripped}" is not a Gemini model identifier.`,
    };
  }
  if (
    DEPRECATED_GEMINI_EXACT.has(lower) ||
    DEPRECATED_GEMINI_PREFIXES.some((prefix) => lower.startsWith(prefix))
  ) {
    return {
      valid: false,
      normalizedModel: null,
      reason: `Gemini model "${stripped}" is deprecated/retired.`,
    };
  }
  if (SPECIALIZED_NON_TEXT_GEMINI_SUBSTRINGS.some((sub) => lower.includes(sub))) {
    return {
      valid: false,
      normalizedModel: null,
      reason: `Gemini model "${stripped}" is a specialized modality model unsuitable for general academic generation.`,
    };
  }
  if (PAID_ONLY_GEMINI_MODELS.has(lower) && process.env.ALLOW_PAID_GEMINI_MODELS !== 'true') {
    return {
      valid: false,
      normalizedModel: null,
      reason: `Gemini model "${stripped}" requires paid billing (ALLOW_PAID_GEMINI_MODELS is not enabled); using validated free-tier default.`,
    };
  }
  return { valid: true, normalizedModel: lower, reason: null };
}

const DEPRECATED_GROQ_MODELS = new Set([
  'llama3-8b-8192',
  'llama3-70b-8192',
  'gemma-7b-it',
  'gemma2-9b-it',
  'llama-3.2-11b-vision-preview',
  'llama-3.2-90b-vision-preview',
  'mixtral-8x7b-32768',
]);

const NON_CHAT_GROQ_SUBSTRINGS = ['whisper', 'playai-tts', 'orpheus', 'prompt-guard', 'safeguard'];

export function validateGroqModelCandidate(rawCandidate: string | undefined | null): ModelValidationResult {
  if (typeof rawCandidate !== 'string') {
    return { valid: false, normalizedModel: null, reason: 'Empty or non-string Groq model value.' };
  }
  const trimmed = rawCandidate.trim();
  if (!trimmed) {
    return { valid: false, normalizedModel: null, reason: 'Groq model value is empty.' };
  }
  const lower = trimmed.toLowerCase();
  if (
    lower === 'undefined' ||
    lower === 'null' ||
    lower === 'none' ||
    lower.startsWith('my_') ||
    !/^[a-z0-9][a-z0-9._:/-]{1,100}$/i.test(trimmed)
  ) {
    return {
      valid: false,
      normalizedModel: null,
      reason: `Malformed Groq model name "${trimmed}".`,
    };
  }
  if (
    lower.startsWith('gemini-') ||
    lower.startsWith('gpt-4') ||
    lower.startsWith('gpt-3.5') ||
    lower.startsWith('claude-')
  ) {
    return {
      valid: false,
      normalizedModel: null,
      reason: `"${trimmed}" is not a valid Groq-hosted model identifier.`,
    };
  }
  if (DEPRECATED_GROQ_MODELS.has(lower)) {
    return {
      valid: false,
      normalizedModel: null,
      reason: `Groq model "${trimmed}" has been deprecated/decommissioned.`,
    };
  }
  if (NON_CHAT_GROQ_SUBSTRINGS.some((sub) => lower.includes(sub))) {
    return {
      valid: false,
      normalizedModel: null,
      reason: `Groq model "${trimmed}" is not a text chat completion model.`,
    };
  }
  return { valid: true, normalizedModel: trimmed, reason: null };
}

export interface ResolvedProviderModelConfig<TFallback extends string | null = string | null> {
  activeModel: string;
  fallbackModel: TFallback;
  configuredModel: string | null;
  usedDefaultFallback: boolean;
  validationNote: string | null;
}

export function resolveGeminiModelSelection(
  task: AiTaskType = 'default'
): ResolvedProviderModelConfig<string | null> {
  const taskEnvName = `GEMINI_MODEL_${getTaskEnvKeySuffix(task)}`;
  const taskOverride = process.env[taskEnvName]?.trim();
  const globalConfigured = process.env.GEMINI_MODEL?.trim();
  const primaryRaw = taskOverride || globalConfigured || null;

  let activeModel: string = DEFAULT_GEMINI_MODEL;
  let usedDefaultFallback = false;
  let validationNote: string | null = null;

  if (primaryRaw) {
    const check = validateGeminiModelCandidate(primaryRaw);
    if (check.valid && check.normalizedModel) {
      activeModel = check.normalizedModel;
    } else {
      usedDefaultFallback = true;
      validationNote = check.reason || `Invalid GEMINI_MODEL "${primaryRaw}"; using "${DEFAULT_GEMINI_MODEL}".`;
      warnOnce(`gemini-model:${primaryRaw}`, `[AI Config] ${validationNote} Falling back to "${DEFAULT_GEMINI_MODEL}".`);
    }
  }

  let fallbackModel: string | null = null;
  const configuredFallback = process.env.GEMINI_FALLBACK_MODEL?.trim();
  if (configuredFallback) {
    const fallbackCheck = validateGeminiModelCandidate(configuredFallback);
    if (fallbackCheck.valid && fallbackCheck.normalizedModel) {
      fallbackModel = fallbackCheck.normalizedModel;
    } else {
      warnOnce(
        `gemini-fallback:${configuredFallback}`,
        `[AI Config] Ignoring invalid GEMINI_FALLBACK_MODEL "${configuredFallback}" (${fallbackCheck.reason}); leaving Gemini fallback model unset.`
      );
    }
  }

  return {
    activeModel,
    fallbackModel,
    configuredModel: primaryRaw,
    usedDefaultFallback,
    validationNote,
  };
}

export function resolveGroqModelSelection(
  task: AiTaskType = 'default'
): ResolvedProviderModelConfig<string> {
  const taskEnvName = `GROQ_MODEL_${getTaskEnvKeySuffix(task)}`;
  const taskOverride = process.env[taskEnvName]?.trim();
  const globalConfigured = process.env.GROQ_MODEL?.trim();
  const primaryRaw = taskOverride || globalConfigured || null;

  let activeModel: string = DEFAULT_GROQ_MODEL;
  let usedDefaultFallback = false;
  let validationNote: string | null = null;

  if (primaryRaw) {
    const check = validateGroqModelCandidate(primaryRaw);
    if (check.valid && check.normalizedModel) {
      activeModel = check.normalizedModel;
    } else {
      usedDefaultFallback = true;
      validationNote = check.reason || `Invalid GROQ_MODEL "${primaryRaw}"; using "${DEFAULT_GROQ_MODEL}".`;
      warnOnce(`groq-model:${primaryRaw}`, `[AI Config] ${validationNote} Falling back to "${DEFAULT_GROQ_MODEL}".`);
    }
  }

  let fallbackModel: string = DEFAULT_GROQ_FALLBACK_MODEL;
  const configuredFallback = process.env.GROQ_FALLBACK_MODEL?.trim();
  if (configuredFallback) {
    const fallbackCheck = validateGroqModelCandidate(configuredFallback);
    if (fallbackCheck.valid && fallbackCheck.normalizedModel) {
      fallbackModel = fallbackCheck.normalizedModel;
    } else {
      warnOnce(
        `groq-fallback:${configuredFallback}`,
        `[AI Config] Ignoring invalid GROQ_FALLBACK_MODEL "${configuredFallback}" (${fallbackCheck.reason}); using "${fallbackModel}".`
      );
    }
  }

  return {
    activeModel,
    fallbackModel,
    configuredModel: primaryRaw,
    usedDefaultFallback,
    validationNote,
  };
}

function parseGeminiThinkingLevelEnv(raw: string | undefined, envName: string): ThinkingLevel | null {
  if (!raw || !raw.trim()) return null;
  const normalized = raw.trim().toUpperCase();
  switch (normalized) {
    case 'MINIMAL':
      return ThinkingLevel.MINIMAL;
    case 'LOW':
      return ThinkingLevel.LOW;
    case 'MEDIUM':
      return ThinkingLevel.MEDIUM;
    case 'HIGH':
      return ThinkingLevel.HIGH;
    default:
      warnOnce(
        `gemini-thinking-env:${envName}:${raw}`,
        `[AI Config] Ignoring invalid ${envName}="${raw}". Allowed values: MINIMAL, LOW, MEDIUM, HIGH.`
      );
      return null;
  }
}

function parseGroqReasoningEffortEnv(
  raw: string | undefined,
  envName: string
): GroqReasoningEffort | null {
  if (!raw || !raw.trim()) return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'low' || normalized === 'medium' || normalized === 'high') {
    return normalized;
  }
  warnOnce(
    `groq-reasoning-env:${envName}:${raw}`,
    `[AI Config] Ignoring invalid ${envName}="${raw}". Allowed values: low, medium, high.`
  );
  return null;
}

export function getRequestedGeminiThinkingLevel(
  task: AiTaskType = 'default',
  explicitLevel?: ThinkingLevel
): ThinkingLevel {
  if (explicitLevel) return explicitLevel;
  const suffix = getTaskEnvKeySuffix(task);
  const taskEnvName = `GEMINI_REASONING_${suffix}`;
  const taskLevel = parseGeminiThinkingLevelEnv(process.env[taskEnvName], taskEnvName);
  if (taskLevel) return taskLevel;

  if (task !== 'probe' && task !== 'extraction') {
    const globalLevel = parseGeminiThinkingLevelEnv(
      process.env.GEMINI_REASONING_LEVEL,
      'GEMINI_REASONING_LEVEL'
    );
    if (globalLevel) return globalLevel;
  }

  return TASK_REASONING_PROFILES[task].geminiThinkingLevel;
}

export function getRequestedGroqReasoningEffort(
  task: AiTaskType = 'default',
  explicitEffort?: GroqReasoningEffort
): GroqReasoningEffort {
  if (explicitEffort) return explicitEffort;
  const suffix = getTaskEnvKeySuffix(task);
  const taskEnvName = `GROQ_REASONING_${suffix}`;
  const taskEffort = parseGroqReasoningEffortEnv(process.env[taskEnvName], taskEnvName);
  if (taskEffort) return taskEffort;

  if (task !== 'probe' && task !== 'extraction') {
    const globalEffort = parseGroqReasoningEffortEnv(
      process.env.GROQ_REASONING_EFFORT,
      'GROQ_REASONING_EFFORT'
    );
    if (globalEffort) return globalEffort;
  }

  return TASK_REASONING_PROFILES[task].groqReasoningEffort;
}

export interface GeminiThinkingResolution {
  modelId: string;
  supported: boolean;
  requestedLevel: ThinkingLevel;
  appliedLevel: ThinkingLevel | null;
  adjusted: boolean;
  reason: string | null;
  thinkingConfig: { thinkingLevel: ThinkingLevel } | undefined;
}

/**
 * Resolves whether a given Gemini model supports the requested ThinkingLevel and returns
 * the exact thinkingConfig to attach (or undefined if unsupported).
 */
export function resolveGeminiThinkingForModel(
  modelId: string,
  requestedLevel: ThinkingLevel
): GeminiThinkingResolution {
  const lower = modelId.trim().toLowerCase();

  if (runtimeUnsupportedGeminiThinkingModels.has(lower)) {
    return {
      modelId,
      supported: false,
      requestedLevel,
      appliedLevel: null,
      adjusted: true,
      reason: `Gemini model "${modelId}" previously rejected thinkingConfig; omitted explicitly.`,
      thinkingConfig: undefined,
    };
  }

  // Gemini 2.5 and earlier do not support v3/v4 thinkingLevel enum configuration
  if (/^gemini-(?:1\.|2\.0|2\.5)/.test(lower)) {
    const reason = `Gemini model "${modelId}" does not support ThinkingLevel (${requestedLevel}); omitted thinkingConfig explicitly.`;
    warnOnce(`gemini-thinking-cap:${lower}`, `[AI Config] ${reason}`);
    return {
      modelId,
      supported: false,
      requestedLevel,
      appliedLevel: null,
      adjusted: true,
      reason,
      thinkingConfig: undefined,
    };
  }

  // Gemini 4 models reject ThinkingLevel.MINIMAL with HTTP 400; lowest supported tier is LOW
  if (/^gemini-4-/.test(lower) && requestedLevel === ThinkingLevel.MINIMAL) {
    const reason = `Gemini 4 model "${modelId}" does not support ThinkingLevel.MINIMAL; adjusted explicitly to LOW.`;
    warnOnce(`gemini-4-minimal:${lower}`, `[AI Config] ${reason}`);
    return {
      modelId,
      supported: true,
      requestedLevel,
      appliedLevel: ThinkingLevel.LOW,
      adjusted: true,
      reason,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    };
  }

  return {
    modelId,
    supported: true,
    requestedLevel,
    appliedLevel: requestedLevel,
    adjusted: false,
    reason: null,
    thinkingConfig: { thinkingLevel: requestedLevel },
  };
}

export interface GroqReasoningResolution {
  modelId: string;
  supported: boolean;
  requestedEffort: GroqReasoningEffort;
  appliedEffort: GroqReasoningEffort | null;
  reasoningFormat: 'hidden' | null;
  adjusted: boolean;
  reason: string | null;
}

/**
 * Resolves whether a given Groq model supports `reasoning_effort` / `reasoning_format`
 * rather than silently sending parameters that cause HTTP 400 or pretending reasoning ran.
 */
export function resolveGroqReasoningForModel(
  modelId: string,
  requestedEffort: GroqReasoningEffort
): GroqReasoningResolution {
  const lower = modelId.trim().toLowerCase();

  if (runtimeUnsupportedGroqReasoningModels.has(lower)) {
    return {
      modelId,
      supported: false,
      requestedEffort,
      appliedEffort: null,
      reasoningFormat: null,
      adjusted: true,
      reason: `Groq model "${modelId}" previously rejected reasoning parameters; omitted explicitly.`,
    };
  }

  if (lower.includes('gpt-oss')) {
    return {
      modelId,
      supported: true,
      requestedEffort,
      appliedEffort: requestedEffort,
      reasoningFormat: 'hidden',
      adjusted: false,
      reason: null,
    };
  }

  const reason = `Groq model "${modelId}" does not support reasoning_effort="${requestedEffort}"; omitted reasoning parameters explicitly.`;
  warnOnce(`groq-reasoning-cap:${lower}`, `[AI Config] ${reason}`);
  return {
    modelId,
    supported: false,
    requestedEffort,
    appliedEffort: null,
    reasoningFormat: null,
    adjusted: true,
    reason,
  };
}

export interface TaskConfigurationSummary {
  task: AiTaskType;
  groq: {
    model: string;
    fallbackModel: string;
    usedDefaultFallback: boolean;
    reasoningSupported: boolean;
    requestedReasoningEffort: GroqReasoningEffort;
    appliedReasoningEffort: GroqReasoningEffort | null;
    reasoningNote: string | null;
  };
  gemini: {
    model: string;
    fallbackModel: string | null;
    usedDefaultFallback: boolean;
    thinkingSupported: boolean;
    requestedThinkingLevel: ThinkingLevel;
    appliedThinkingLevel: ThinkingLevel | null;
    thinkingNote: string | null;
  };
  rationale: string;
}

export function getTaskConfigurationSummary(task: AiTaskType): TaskConfigurationSummary {
  const groqModelRes = resolveGroqModelSelection(task);
  const groqRequested = getRequestedGroqReasoningEffort(task);
  const groqReasoning = resolveGroqReasoningForModel(groqModelRes.activeModel, groqRequested);

  const geminiModelRes = resolveGeminiModelSelection(task);
  const geminiRequested = getRequestedGeminiThinkingLevel(task);
  const geminiThinking = resolveGeminiThinkingForModel(geminiModelRes.activeModel, geminiRequested);

  return {
    task,
    groq: {
      model: groqModelRes.activeModel,
      fallbackModel: groqModelRes.fallbackModel,
      usedDefaultFallback: groqModelRes.usedDefaultFallback,
      reasoningSupported: groqReasoning.supported,
      requestedReasoningEffort: groqReasoning.requestedEffort,
      appliedReasoningEffort: groqReasoning.appliedEffort,
      reasoningNote: groqModelRes.validationNote ?? groqReasoning.reason,
    },
    gemini: {
      model: geminiModelRes.activeModel,
      fallbackModel: geminiModelRes.fallbackModel,
      usedDefaultFallback: geminiModelRes.usedDefaultFallback,
      thinkingSupported: geminiThinking.supported,
      requestedThinkingLevel: geminiThinking.requestedLevel,
      appliedThinkingLevel: geminiThinking.appliedLevel,
      thinkingNote: geminiModelRes.validationNote ?? geminiThinking.reason,
    },
    rationale: TASK_REASONING_PROFILES[task].rationale,
  };
}

export function getAllTaskConfigurationSummaries(): Record<AiTaskType, TaskConfigurationSummary> {
  return {
    chatbot: getTaskConfigurationSummary('chatbot'),
    tutor: getTaskConfigurationSummary('tutor'),
    summarization: getTaskConfigurationSummary('summarization'),
    quiz_generation: getTaskConfigurationSummary('quiz_generation'),
    grading: getTaskConfigurationSummary('grading'),
    extraction: getTaskConfigurationSummary('extraction'),
    probe: getTaskConfigurationSummary('probe'),
    default: getTaskConfigurationSummary('default'),
  };
}

export interface AiHandledLogMeta {
  task: AiTaskType;
  provider: AiProviderId;
  providerChannel?: string;
  modelId: string;
  modelFallbackUsed?: boolean;
  providerFallbackUsed?: boolean;
  cached?: boolean;
  streaming?: boolean;
}

export function logAiRequestHandled(meta: AiHandledLogMeta): void {
  console.log(
    `[AI Request Handled] ${JSON.stringify({
      task: meta.task,
      provider: meta.provider,
      ...(meta.providerChannel ? { providerChannel: meta.providerChannel } : {}),
      modelId: meta.modelId,
      modelFallbackUsed: Boolean(meta.modelFallbackUsed),
      providerFallbackUsed: Boolean(meta.providerFallbackUsed),
      cached: Boolean(meta.cached),
      streaming: Boolean(meta.streaming),
    })}`
  );
}

export type EnvConfigCategory =
  | 'primary_provider_credential'
  | 'optional_model_fallback'
  | 'optional_image_generation';

export interface EnvironmentConfigSchemaEntry {
  name: string;
  category: EnvConfigCategory;
  required: boolean;
  defaultValue: string | null;
  description: string;
}

/**
 * Canonical schema separating genuinely required primary AI provider credentials
 * from optional model/fallback configuration and optional external image generation.
 */
export const BRAIN_ENV_CONFIG_SCHEMA: ReadonlyArray<EnvironmentConfigSchemaEntry> = [
  {
    name: 'GROQ_API_KEY',
    category: 'primary_provider_credential',
    required: false,
    defaultValue: null,
    description: 'Primary GroqCloud credential (required unless GEMINI_API_KEY is provided).',
  },
  {
    name: 'GEMINI_API_KEY',
    category: 'primary_provider_credential',
    required: false,
    defaultValue: null,
    description: 'Primary Gemini API credential (required unless GROQ_API_KEY is provided; also used for OCR/audio).',
  },
  {
    name: 'GROQ_MODEL',
    category: 'optional_model_fallback',
    required: false,
    defaultValue: DEFAULT_GROQ_MODEL,
    description: 'Optional override for primary Groq model.',
  },
  {
    name: 'GROQ_FALLBACK_MODEL',
    category: 'optional_model_fallback',
    required: false,
    defaultValue: DEFAULT_GROQ_FALLBACK_MODEL,
    description: 'Optional intra-Groq fallback model; defaults in code to llama-3.3-70b-versatile.',
  },
  {
    name: 'GEMINI_MODEL',
    category: 'optional_model_fallback',
    required: false,
    defaultValue: DEFAULT_GEMINI_MODEL,
    description: 'Optional override for primary Gemini model.',
  },
  {
    name: 'GEMINI_FALLBACK_MODEL',
    category: 'optional_model_fallback',
    required: false,
    defaultValue: null,
    description: 'Optional Gemini fallback model; remains unset unless a valid supported model ID is explicitly set.',
  },
  {
    name: 'IMAGE_GEN_API_URL',
    category: 'optional_image_generation',
    required: false,
    defaultValue: null,
    description: 'Optional HTTP diffusion endpoint for on-demand raster visuals.',
  },
  {
    name: 'IMAGE_GEN_API_KEY',
    category: 'optional_image_generation',
    required: false,
    defaultValue: null,
    description: 'Optional bearer token for IMAGE_GEN_API_URL.',
  },
  {
    name: 'IMAGE_GEN_MODEL',
    category: 'optional_image_generation',
    required: false,
    defaultValue: DEFAULT_IMAGE_GEN_MODEL,
    description: 'Optional diffusion model name when IMAGE_GEN_API_URL is configured.',
  },
  {
    name: 'ALLOW_LOCAL_IMAGE_GEN',
    category: 'optional_image_generation',
    required: false,
    defaultValue: 'false',
    description: 'Optional flag permitting localhost/loopback IMAGE_GEN_API_URL; defaults strictly to false.',
  },
  {
    name: 'HF_TOKEN',
    category: 'optional_image_generation',
    required: false,
    defaultValue: null,
    description: 'Optional Hugging Face token enabling optional FLUX/SDXL image generation.',
  },
];

export function sanitizeOptionalSecret(rawValue: string | undefined | null): string | null {
  if (typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower === 'undefined' ||
    lower === 'null' ||
    lower === 'none' ||
    lower === 'false' ||
    lower === 'true' ||
    lower === 'changeme' ||
    lower === 'placeholder' ||
    lower.startsWith('my_') ||
    lower.startsWith('your-') ||
    lower.startsWith('your_') ||
    lower.startsWith('replace-') ||
    lower.startsWith('replace_') ||
    /^(hf|gsk|sk|pk)_\.\.\.$/i.test(trimmed) ||
    /^\.\.\.$/.test(trimmed) ||
    /^<[^>]+>$/.test(trimmed) ||
    /\s/.test(trimmed) ||
    trimmed.length < 4
  ) {
    return null;
  }
  return trimmed;
}

export function validateSafeImageEndpointUrl(
  rawUrl: string | undefined | null,
  allowLocalhost: boolean
): URL | null {
  const sanitized = sanitizeOptionalSecret(rawUrl);
  if (!sanitized) return null;
  try {
    const parsed = new URL(sanitized);
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    if (isLocal) {
      if (!allowLocalhost) return null;
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : null;
    }
    if (parsed.protocol !== 'https:') return null;
    const isPrivateOrMetadata =
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^fc00:|^fe80:/i.test(host);
    if (isPrivateOrMetadata) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getEnvironmentConfigurationStatus() {
  const groqPrimary = Boolean(
    sanitizeOptionalSecret(process.env.GROQ_API_KEY_1 || process.env.GROQ_API_KEY1 || process.env.GROQ_API_KEY) ||
      sanitizeOptionalSecret(process.env.GROQ_API_KEY_2 || process.env.GROQ_API_KEY2) ||
      sanitizeOptionalSecret(process.env.GROQ_API_KEY_3 || process.env.GROQ_API_KEY3)
  );
  const geminiPrimary = Boolean(
    sanitizeOptionalSecret(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)
  );

  const groqSelection = resolveGroqModelSelection('default');
  const geminiSelection = resolveGeminiModelSelection('default');
  const allowLocalImageGen = process.env.ALLOW_LOCAL_IMAGE_GEN?.trim().toLowerCase() === 'true';

  return {
    startupReady: true,
    requiredPrimaryProviders: {
      atLeastOneConfigured: groqPrimary || geminiPrimary,
      groqConfigured: groqPrimary,
      geminiConfigured: geminiPrimary,
    },
    optionalFallbackConfig: {
      groqFallbackModel: groqSelection.fallbackModel,
      groqFallbackExplicitlySet: Boolean(process.env.GROQ_FALLBACK_MODEL?.trim()),
      geminiFallbackModel: geminiSelection.fallbackModel,
      geminiFallbackExplicitlySet: Boolean(process.env.GEMINI_FALLBACK_MODEL?.trim()),
    },
    optionalImageGenerationConfig: {
      imageGenApiUrlConfigured:
        validateSafeImageEndpointUrl(process.env.IMAGE_GEN_API_URL, allowLocalImageGen) !== null,
      imageGenApiKeyConfigured: Boolean(sanitizeOptionalSecret(process.env.IMAGE_GEN_API_KEY)),
      imageGenModel: process.env.IMAGE_GEN_MODEL?.trim() || DEFAULT_IMAGE_GEN_MODEL,
      allowLocalImageGen,
      hfTokenAvailable: Boolean(sanitizeOptionalSecret(process.env.HF_TOKEN)),
    },
  };
}

