export type BieFeatureId = 'chatbot' | 'tutor' | 'summarizer' | 'quiz_maker';

export type BieVerificationKind =
  | 'automatically_verified'
  | 'rubric_based'
  | 'human_reviewed'
  | 'unverified';

export type BieTestStatus = 'passed' | 'failed' | 'blocked' | 'not_executed';

export type BieFailureCategory =
  | 'instruction_understanding_failure'
  | 'intent_recognition_failure'
  | 'knowledge_retrieval_failure'
  | 'document_parsing_failure'
  | 'context_retention_failure'
  | 'reasoning_failure'
  | 'calculation_failure'
  | 'unsupported_factual_claim'
  | 'verification_failure'
  | 'incomplete_response'
  | 'poor_explanation'
  | 'question_generation_failure'
  | 'incorrect_answer_key'
  | 'provider_failure'
  | 'execution_or_integration_failure'
  | 'undetermined';

export interface BieRubricCriterion {
  id: string;
  label: string;
  weight: number; // 0..1 summing to 1.0 across criteria
  description: string;
}

export interface BieRubricResult {
  criterionId: string;
  label: string;
  weight: number;
  score: number; // 0..1
  passed: boolean;
  evidence: string;
}

export interface BieExpectedCriteria {
  // Deterministic math / exact match
  expectedNumbers?: Array<{ label: string; value: number; tolerance?: number }>;
  requiredConceptGroups?: Array<{ label: string; anyOfPatterns: string[] }>;
  forbiddenPatterns?: Array<{ label: string; pattern: string }>;
  expectedIntent?: string;
  expectedKnowledgeSource?: string | string[];
  expectedMinSources?: number;
  expectedMaxSources?: number;
  expectedAdvanceStep?: boolean;
  expectedMode?: 'simple' | 'detailed' | 'comprehensive' | 'short';
  expectedMaxWords?: number;
  expectedMinWords?: number;
  expectedMinQuestions?: number;
  expectedMaxQuestions?: number;
  maxCopyOverlapRatio?: number;
  maxDuplicatePairRatio?: number;
  checkDiagramValid?: boolean;
  checkNoLeakedKeys?: boolean;
  requireNonEmptyReply?: boolean;
  requireCompleteProse?: boolean;
  requireStrictFormat?: {
    exactBullets?: number;
    maxWords?: number;
    noHeading?: boolean;
  };
  rubric?: BieRubricCriterion[];
  rubricNotes?: string;
}

export interface BieChatTurnInput {
  message: string;
  explanationStyle?: 'default' | 'shorter' | 'simpler' | 'detailed';
  needsTitle?: boolean;
  allowLibrarySearch?: boolean;
  attachedDocumentId?: string | null;
  documentContext?: {
    id?: string | null;
    title: string;
    type?: string;
    content: string;
  } | null;
  image?: 'right_triangle_diagram' | null;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface BieTutorTurnInput {
  message: string;
  tutorMode?: 'beginner' | 'standard' | 'advanced';
  currentTopic?: string;
  currentStep?: number;
  quickAction?: string;
  attachedDocumentId?: string | null;
  documentContext?: {
    id?: string | null;
    title: string;
    type?: string;
    content: string;
  } | null;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface BieSummarizerInput {
  title: string;
  subjectArea?: string;
  summaryLevel: 'short' | 'simple' | 'detailed' | 'comprehensive';
  extractedText: string;
  useFileExtractionPipeline?: boolean;
}

export interface BieQuizInput {
  sourceMode: 'topic' | 'material' | 'text' | 'summary';
  topicTitle: string;
  sourceText?: string;
  questionCount: number;
  difficulty: 'easy' | 'intermediate' | 'advanced' | 'mixed';
  assessmentMode: 'practice' | 'exam';
  timeLimitMinutes?: number | null;
  useLibraryContext?: boolean;
  verifyAnswerAndGradeEndpoints?: boolean;
  compareDifficultyBaselineWith?: 'easy' | 'advanced';
}

export interface BieTestCase {
  id: string;
  feature: BieFeatureId;
  category: string;
  title: string;
  description: string;
  verificationKind: BieVerificationKind;
  requiresCredentials?: Array<'groq' | 'gemini' | 'supabase'>;
  chatbotTurns?: BieChatTurnInput[];
  tutorTurns?: BieTutorTurnInput[];
  summarizerInput?: BieSummarizerInput;
  quizInput?: BieQuizInput;
  expected: BieExpectedCriteria;
}

export interface BieDataset {
  version: string;
  createdAt: string;
  description: string;
  tests: BieTestCase[];
}

export interface BieExecutionTrace {
  endpoint: string;
  httpStatus?: number;
  provider?: string | null;
  ragMeta?: Record<string, unknown> | null;
  sourcesCount?: number;
  diagnostics?: Record<string, unknown>;
}

export interface BieTestResult {
  testId: string;
  feature: BieFeatureId;
  category: string;
  title: string;
  status: BieTestStatus;
  score: number; // 0..100
  verificationKind: BieVerificationKind;
  failureCategory: BieFailureCategory | null;
  failureExplanation: string | null;
  expectedSummary: string;
  actualOutputPreview: string;
  actualStructuredMetrics?: Record<string, unknown>;
  rubricResults?: BieRubricResult[];
  checksPassed: string[];
  checksFailed: string[];
  trace: BieExecutionTrace;
  durationMs: number;
  blockedReason?: string;
}

export interface BieCategorySummary {
  feature: BieFeatureId;
  category: string;
  total: number;
  passed: number;
  failed: number;
  blocked: number;
  notExecuted: number;
  averageScore: number; // Over executed (passed + failed) tests; null/0 if none
  executedCount: number;
  verificationBreakdown: Record<BieVerificationKind, number>;
}

export interface BieFeatureSummary {
  feature: BieFeatureId;
  label: string;
  total: number;
  passed: number;
  failed: number;
  blocked: number;
  notExecuted: number;
  averageScore: number;
  automaticAverageScore: number | null;
  rubricAverageScore: number | null;
  executedCount: number;
  passRateExecuted: number; // 0..100
  failureCategoryCounts: Partial<Record<BieFailureCategory, number>>;
}

export interface BieEnvironmentSnapshot {
  nodeVersion: string;
  platform: string;
  executionMode: 'live_local_server';
  credentialsConfigured: {
    gemini: boolean;
    groqKey1: boolean;
    groqKey2: boolean;
    groqKey3: boolean;
    supabaseUrl: boolean;
    supabaseAnonKey: boolean;
  };
  providersObserved: string[];
}

export interface BieWeaknessFinding {
  id: string;
  severity: 'critical' | 'high' | 'medium';
  feature: BieFeatureId | 'cross_cutting';
  title: string;
  evidenceSummary: string;
  affectedTestIds: string[];
  failureCategory: BieFailureCategory;
}

export interface BieRunReport {
  runId: string;
  datasetVersion: string;
  executedAt: string;
  totalDurationMs: number;
  configuration: BieEnvironmentSnapshot;
  totals: {
    totalTests: number;
    passed: number;
    failed: number;
    blocked: number;
    notExecuted: number;
    overallAverageScoreExecuted: number;
    overallPassRateExecuted: number;
    verificationBreakdown: Record<BieVerificationKind, number>;
  };
  features: BieFeatureSummary[];
  categories: BieCategorySummary[];
  failureTaxonomy: Partial<Record<BieFailureCategory, number>>;
  weaknesses: BieWeaknessFinding[];
  results: BieTestResult[];
  executionLogs: string[];
}

export interface BieBaselineComparison {
  baselineRunId: string;
  candidateRunId: string;
  datasetVersionMatch: boolean;
  overallScoreDelta: number;
  overallPassRateDelta: number;
  featureDeltas: Array<{
    feature: BieFeatureId;
    baselineScore: number;
    candidateScore: number;
    scoreDelta: number;
    baselinePassed: number;
    candidatePassed: number;
  }>;
  newlyPassedTestIds: string[];
  regressedTestIds: string[];
  persistingFailureTestIds: string[];
}
