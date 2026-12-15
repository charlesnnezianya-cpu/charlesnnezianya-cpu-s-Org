import crypto from 'crypto';
import { formatScientificText } from '../src/lib/scientificFormatter.ts';
import {
  buildLatentTopicModel,
  cosineVectorSimilarity,
  extractStructuredTablesAndCleanText,
  extractYakeKeyphrases,
  segmentUnitsByTopicDepth,
  type ExtractedSourceTable,
} from './cognitiveNlp.ts';
import type { ExtractedDocumentSection, FormulaVariableNote } from '../src/types/brainstine.ts';

export interface DocumentChunk {
  documentId: string;
  userId: string;
  pageNumber: number | null;
  sectionHeading?: string | null;
  chunkPosition: number;
  originalText: string;
  keywords: string[];
}

export interface RetrievalResult {
  chunk: DocumentChunk;
  score: number;
  matchedKeywords: string[];
}

export interface IndexedDocumentRecord {
  id: string;
  userId: string;
  title: string;
  type: string;
  extractedText: string;
}

export interface AnalyzedUnit {
  text: string;
  formattedText: string;
  pageNumber: number | null;
  sectionHeading: string | null;
  subheading: string | null;
  subSubheading?: string | null;
  headingPath?: string[];
  antecedentSubject?: string | null;
  orderIndex: number;
  isBullet: boolean;
  isStep: boolean;
  score: number;
  tokens: Set<string>;
  quantitiesUnits: string[];
  fingerprint: string;
  topicVector?: number[];
}

export interface ExtractedDefinition {
  term: string;
  definition: string;
  rawDefinition: string;
  origin: 'source';
  sectionHeading: string | null;
  pageNumber: number | null;
  salience: number;
  sourceText: string;
}

export interface ExtractedFormula {
  name: string;
  expressionOrStructure: string;
  usage: string;
  rawUsage: string;
  variables: FormulaVariableNote[];
  sectionHeading: string | null;
  pageNumber: number | null;
  salience: number;
  sourceText: string;
  isChemicalReaction: boolean;
}

export interface ExtractedProcessStep {
  stepNumber: number;
  text: string;
  rawText: string;
  pageNumber: number | null;
}

export interface ExtractedProcess {
  heading: string;
  sectionHeading: string | null;
  steps: ExtractedProcessStep[];
}

export interface ExtractedDistinction {
  pairTitle: string;
  subjectA: string | null;
  subjectB: string | null;
  comparison: string;
  rawComparison: string;
  sectionHeading: string | null;
  pageNumber: number | null;
  salience: number;
  sourceText: string;
}

export interface ExtractedCauseEffect {
  cause: string;
  effect: string;
  relationshipText: string;
  sectionHeading: string | null;
  pageNumber: number | null;
  salience: number;
}

export interface ExtractedClassificationType {
  name: string;
  explanation: string;
  characteristics: string[];
  examples: string[];
  pageNumber: number | null;
}

export interface ExtractedClassification {
  category: string;
  members: string[];
  statement: string;
  overviewStatement: string;
  types: ExtractedClassificationType[];
  comparisonNote?: string;
  sourceFingerprints: string[];
  sectionHeading: string | null;
  pageNumber: number | null;
  salience: number;
}

export interface ExtractedCharacteristic {
  topic: string;
  statement: string;
  sectionHeading: string | null;
  pageNumber: number | null;
  salience: number;
  sourceText: string;
}

export interface ExtractedStructureFunction {
  entity: string;
  verb: string;
  roleOrFunction: string;
  statement: string;
  sectionHeading: string | null;
  pageNumber: number | null;
  salience: number;
}

export interface ExtractedExample {
  title: string;
  example: string;
  origin: 'source';
  sectionHeading: string | null;
  pageNumber: number | null;
  salience: number;
}

export interface ExtractedProgrammingConcept {
  concept: string;
  kind: 'operator' | 'control_flow' | 'pseudocode' | 'syntax_example' | 'data_representation';
  explanation: string;
  codeOrExpression: string | null;
  sectionHeading: string | null;
  pageNumber: number | null;
  salience: number;
}

export interface ExtractedAdvantageDisadvantage {
  topic: string;
  kind: 'advantage' | 'disadvantage';
  statement: string;
  sectionHeading: string | null;
  pageNumber: number | null;
  salience: number;
  sourceText: string;
}

export interface DocumentKnowledgeSubtopic {
  heading: string;
  depth: number;
  pageNumbers: number[];
  preservedText: string;
  unitCount: number;
  nestedSubtopics?: DocumentKnowledgeSubtopic[];
}

export interface DocumentKnowledgeSection {
  index: number;
  heading: string;
  pageNumbers: number[];
  preservedText: string;
  salience: number;
  subtopics: DocumentKnowledgeSubtopic[];
  definitionCount: number;
  classificationCount: number;
  processCount: number;
  tableCount: number;
  formulaCount: number;
  exampleCount: number;
  programmingConceptCount: number;
  advantageDisadvantageCount?: number;
}

export interface DocumentKnowledgeRepresentation {
  title: string;
  subjectArea: string;
  centralThesis: string;
  fullReadableText: string;
  pageSegments: Array<{ pageNumber: number | null; text: string }>;
  sections: DocumentKnowledgeSection[];
  definitions: ExtractedDefinition[];
  classifications: ExtractedClassification[];
  processes: ExtractedProcess[];
  tables: ExtractedSourceTable[];
  formulas: ExtractedFormula[];
  distinctions: ExtractedDistinction[];
  causeEffects: ExtractedCauseEffect[];
  examples: ExtractedExample[];
  programmingConcepts: ExtractedProgrammingConcept[];
  advantagesDisadvantages: ExtractedAdvantageDisadvantage[];
}

export interface DocumentSectionCluster {
  heading: string;
  pageNumbers: number[];
  units: AnalyzedUnit[];
  salience: number;
}

export interface ExtractedSectionRelationship {
  fromSection: string;
  toSection: string;
  sharedConcepts: string[];
  connectionNote: string;
}

export interface CrossSectionConceptCluster {
  conceptLabel: string;
  coreTokens: string[];
  sectionHeadings: string[];
  pageNumbers: number[];
  unitIndices: number[];
  salience: number;
}

export interface ExtractedDifficultConcept {
  concept: string;
  sourceContext: string;
  plainExplanation: string;
  pageNumber: number | null;
}

export interface ExtractionQualityMetrics {
  wordCount: number;
  alphaWordCount: number;
  sentenceCount: number;
  pageCount: number;
  hasStructuredHeadings: boolean;
  clarityScore: number;
  isBrief: boolean;
  lowClarity: boolean;
}

export interface DocumentIntelligenceProfile {
  contentHash: string;
  title: string;
  subjectArea: string;
  centralThesis: string;
  normalizedText: string;
  chunks: DocumentChunk[];
  units: AnalyzedUnit[];
  sections: DocumentSectionCluster[];
  sectionRelationships: ExtractedSectionRelationship[];
  conceptClusters: CrossSectionConceptCluster[];
  difficultConcepts: ExtractedDifficultConcept[];
  definitions: ExtractedDefinition[];
  formulas: ExtractedFormula[];
  processes: ExtractedProcess[];
  distinctions: ExtractedDistinction[];
  causeEffects: ExtractedCauseEffect[];
  classifications: ExtractedClassification[];
  characteristics: ExtractedCharacteristic[];
  structureFunctions: ExtractedStructureFunction[];
  examples: ExtractedExample[];
  programmingConcepts: ExtractedProgrammingConcept[];
  advantagesDisadvantages: ExtractedAdvantageDisadvantage[];
  knowledgeRepresentation: DocumentKnowledgeRepresentation;
  keyTerminology: string[];
  keyPhrases: string[];
  tables: ExtractedSourceTable[];
  topicThemes: string[][];
  quality: ExtractionQualityMetrics;
  globalTermFreq: Map<string, number>;
}

const STOP_WORDS = new Set([
  'the', 'and', 'to', 'a', 'of', 'in', 'is', 'that', 'for', 'it', 'with', 'as',
  'was', 'on', 'are', 'by', 'an', 'be', 'this', 'which', 'or', 'from', 'at',
  'its', 'they', 'their', 'we', 'you', 'your', 'has', 'have', 'had',
  'not', 'but', 'all', 'one', 'she', 'he', 'his', 'her', 'them', 'our',
  'will', 'would', 'can', 'could', 'should', 'shall', 'may', 'might', 'must',
  'do', 'does', 'did', 'done', 'doing', 'so', 'if', 'then', 'else', 'than',
  'too', 'very', 'just', 'about', 'into', 'over', 'after', 'before', 'between',
  'through', 'during', 'under', 'above', 'below', 'up', 'down', 'out', 'off',
  'again', 'further', 'once', 'here', 'there', 'when', 'where', 'why',
  'how', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor',
  'only', 'own', 'same', 's', 't', 'don', 'now', 'page', 'pdf', 'text', 'document', 'material',
]);

export const ACADEMIC_STOP_WORDS = new Set([
  ...STOP_WORDS,
  'onto', 'upon', 'while', 'what', 'whose', 'whom', 'these', 'those', 'having',
  'been', 'being', 'were', 'make', 'made', 'makes', 'also', 'many', 'every',
  'much', 'both', 'well', 'used', 'using', 'called', 'known', 'because',
  'however', 'therefore', 'moreover', 'furthermore', 'additionally', 'example',
  'study', 'notes', 'chapter', 'section', 'lecture', 'important', 'overview',
  'summary', 'introduction', 'conclusion', 'following',
  'across', 'despite', 'prior', 'order', 'unlike', 'without', 'within', 'since',
  'along', 'among', 'toward', 'towards', 'whether', 'though', 'although',
  'whereas', 'until', 'unless', 'before', 'after', 'during', 'under', 'above',
  'below', 'separate', 'recently', 'generally', 'widely', 'instead', 'rather',
  'due', 'several', 'various', 'modern', 'other', 'another', 'often', 'always',
  'usually', 'typically', 'sometimes', 'swiftly', 'directly', 'passively',
  'automatically', 'unpredictably', 'predominantly', 'mainly', 'actually',
  'primarily', 'largely', 'mostly', 'high', 'higher', 'low', 'lower', 'most',
  'more', 'less', 'new', 'old', 'first', 'second', 'third', 'last', 'next',
  'early', 'late', 'able', 'can', 'play', 'plays', 'role',
  'two', 'three', 'four', 'five', 'six', 'main', 'overall',
  'acknowledged', 'recognized', 'accepted', 'understood', 'observed', 'noted',
  'emphasized', 'discussed', 'mentioned', 'indicated', 'suggested', 'described',
  'explained', 'presented', 'introduced', 'focused', 'allow', 'allows', 'allowed',
  'allowing', 'enable', 'enables', 'enabled', 'enabling', 'help', 'helps',
  'provide', 'provides', 'provided', 'require', 'requires', 'required',
  'ensure', 'ensures', 'ensuring', 'remain', 'remains', 'become', 'becomes',
  'became', 'involve', 'involves', 'involved', 'involving', 'include', 'includes',
  'included', 'including', 'consist', 'consists', 'contain', 'contains',
  'occur', 'occurs', 'occurred', 'achieve', 'achieves', 'achieved',
  'prevent', 'prevents', 'maintain', 'maintains', 'support', 'supports',
  'depend', 'depends', 'relies', 'rely', 'relied', 'crucial', 'vital',
  'essential', 'fundamental', 'significant', 'major', 'minor', 'key', 'core',
  'basic', 'specific', 'certain', 'common', 'particular', 'appropriate',
  'effective', 'efficient', 'useful', 'necessary', 'wait', 'waiting',
]);

export const SUBJECT_LEXICONS: Array<{ subject: string; terms: string[]; peerTerms: string[] }> = [
  {
    subject: 'Chemistry',
    terms: [
      'molecule', 'molar', 'mole', 'stoichiometry', 'acid', 'base', 'ph',
      'equilibrium', 'enthalpy', 'entropy', 'gibbs', 'covalent', 'ionic',
      'oxidation', 'reduction', 'redox', 'catalyst', 'reactant', 'product',
      'titration', 'solution', 'solvent', 'solute', 'valency', 'orbital',
      'electronegativity', 'hydrocarbon', 'alkane', 'alkene', 'polymer',
      'isotope', 'atomic', 'periodic', 'compound', 'chemical', 'reaction',
    ],
    peerTerms: [
      'Covalent bond', 'Ionic lattice', 'Buffer solution', 'Activation energy',
      'Equilibrium constant', 'Endothermic reaction', 'Le Chatelier principle', 'Electronegativity',
    ],
  },
  {
    subject: 'Biology',
    terms: [
      'cell', 'cellular', 'mitochondria', 'chloroplast', 'photosynthesis',
      'respiration', 'glycolysis', 'atp', 'nadh', 'nadph', 'enzyme', 'protein',
      'dna', 'rna', 'transcription', 'translation', 'mitosis', 'meiosis',
      'chromosome', 'gene', 'allele', 'membrane', 'osmosis', 'diffusion',
      'homeostasis', 'neuron', 'synapse', 'presynaptic', 'postsynaptic',
      'vesicle', 'exocytosis', 'neurobiology', 'dendritic', 'axon', 'receptor',
      'organism', 'metabolism', 'tissue', 'evolution', 'ecosystem', 'rubisco',
      'calvin', 'glucose', 'pyruvate',
    ],
    peerTerms: [
      'Krebs cycle', 'Calvin cycle', 'Endoplasmic reticulum', 'Active transport',
      'Golgi apparatus', 'Oxidative phosphorylation', 'Enzyme catalysis', 'Ribosome',
    ],
  },
  {
    subject: 'Physics',
    terms: [
      'velocity', 'acceleration', 'momentum', 'impulse', 'force', 'newton',
      'kinetic', 'potential', 'energy', 'work', 'power', 'torque', 'gravity',
      'gravitational', 'friction', 'thermodynamics', 'wavelength', 'frequency',
      'amplitude', 'refraction', 'diffraction', 'voltage', 'current',
      'resistance', 'capacitance', 'magnetic', 'electric', 'induction',
      'quantum', 'photon', 'relativity', 'mass', 'scalar', 'vector', 'joule',
    ],
    peerTerms: [
      'Conservation of momentum', 'Gravitational potential energy', 'Electromagnetic induction',
      'Thermal equilibrium', 'Centripetal acceleration', 'Simple harmonic motion', 'Ohmic resistance',
    ],
  },
  {
    subject: 'Mathematics',
    terms: [
      'derivative', 'integral', 'calculus', 'matrix', 'eigenvalue', 'vector',
      'polynomial', 'quadratic', 'theorem', 'proof', 'probability', 'variance',
      'deviation', 'logarithm', 'trigonometry', 'sine', 'cosine', 'tangent',
      'asymptote', 'differential', 'equation', 'gradient', 'convergent',
      'limit', 'permutation', 'combination',
    ],
    peerTerms: [
      'Chain rule', 'Definite integral', 'Eigenvalue decomposition', 'Standard deviation',
      'Linear independence', 'Taylor expansion', 'Mean value theorem',
    ],
  },
  {
    subject: 'Computer Science',
    terms: [
      'algorithm', 'complexity', 'database', 'recursion', 'compiler', 'binary',
      'encryption', 'protocol', 'network', 'thread', 'concurrency', 'pointer',
      'array', 'hash', 'graph', 'tree', 'latency', 'throughput', 'api', 'http',
      'architecture', 'operating', 'memory', 'cache', 'software',
    ],
    peerTerms: [
      'Dynamic programming', 'Hash table', 'Binary search tree', 'Deadlock prevention',
      'Asymptotic complexity', 'Virtual memory', 'Breadth-first search',
    ],
  },
  {
    subject: 'Economics',
    terms: [
      'inflation', 'gdp', 'monetary', 'fiscal', 'elasticity', 'supply',
      'demand', 'equilibrium', 'marginal', 'utility', 'opportunity', 'tariff',
      'microeconomics', 'macroeconomics', 'recession', 'market', 'monopoly',
      'oligopoly', 'interest', 'investment',
    ],
    peerTerms: [
      'Price elasticity', 'Opportunity cost', 'Monetary policy', 'Aggregate demand',
      'Marginal utility', 'Market equilibrium', 'Fiscal multiplier',
    ],
  },
  {
    subject: 'Psychology',
    terms: [
      'cognition', 'cognitive', 'memory', 'conditioning', 'reinforcement', 'behaviorism',
      'perception', 'attention', 'neurotransmitter', 'dopamine', 'serotonin', 'hippocampus',
      'amygdala', 'synaptic', 'schema', 'heuristics', 'developmental', 'personality',
    ],
    peerTerms: [
      'Operant conditioning', 'Classical conditioning', 'Working memory', 'Long-term potentiation',
      'Cognitive dissonance', 'Confirmation bias', 'Episodic memory', 'Sensory register',
    ],
  },
  {
    subject: 'Medicine & Anatomy',
    terms: [
      'cardiac', 'ventricle', 'atrium', 'aorta', 'nephron', 'glomerulus', 'alveoli',
      'hemoglobin', 'pathology', 'etiology', 'diagnosis', 'homeostasis', 'hormone',
      'endocrine', 'immune', 'antibody', 'antigen', 'inflammation', 'vascular', 'artery',
    ],
    peerTerms: [
      'Stroke volume', 'Cardiac output', 'Glomerular filtration', 'Adaptive immunity',
      'Negative feedback', 'Baroreceptor reflex', 'Gas exchange', 'Renin-angiotensin system',
    ],
  },
  {
    subject: 'History & Governance',
    terms: [
      'sovereignty', 'constitution', 'empire', 'revolution', 'treaty', 'democracy',
      'parliament', 'federalism', 'republic', 'legislation', 'colonial', 'industrialization',
      'feudalism', 'renaissance', 'diplomacy', 'statute', 'jurisdiction', 'amendment',
    ],
    peerTerms: [
      'Separation of powers', 'Constitutional monarchy', 'Social contract', 'Judicial review',
      'Balance of power', 'Mercantilism', 'Popular sovereignty', 'Federal republic',
    ],
  },
  {
    subject: 'Accounting & Finance',
    terms: [
      'liability', 'equity', 'asset', 'depreciation', 'amortization', 'dividend',
      'revenue', 'solvency', 'liquidity', 'valuation', 'balance sheet', 'cash flow',
      'compound interest', 'portfolio', 'arbitrage', 'bond', 'yield', 'accrual',
    ],
    peerTerms: [
      'Present value', 'Working capital', 'Return on equity', 'Debt-to-equity ratio',
      'Accrual accounting', 'Systematic risk', 'Weighted average cost of capital', 'Operating margin',
    ],
  },
  {
    subject: 'Financial Markets & Forex Trading',
    terms: [
      'forex', 'foreign exchange', 'currency pair', 'candlestick', 'candlesticks',
      'ohlc', 'pip', 'pips', 'bid', 'ask', 'spread', 'leverage', 'lot size',
      'stop loss', 'take profit', 'price action', 'chart pattern', 'trendline',
      'moving average', 'ema', 'sma', 'rsi', 'macd', 'bollinger', 'fibonacci',
      'retracement', 'breakout', 'doji', 'engulfing', 'pin bar', 'hammer',
      'shooting star', 'head and shoulders', 'double top', 'double bottom',
      'bullish', 'bearish', 'exchange rate', 'base currency', 'quote currency',
      'timeframe', 'swing trading', 'scalping', 'day trading', 'order block',
      'support and resistance', 'eur/usd', 'gbp/usd', 'usd/jpy', 'margin call',
      'technical analysis', 'fundamental analysis', 'wick', 'shadow',
    ],
    peerTerms: [
      'Support and resistance', 'Candlestick anatomy', 'Risk-to-reward ratio',
      'Moving average crossover', 'Trendline breakout', 'Fibonacci retracement',
      'Base and quote currency', 'Stop-loss placement',
    ],
  },
  {
    subject: 'Law & Legal Studies',
    terms: [
      'tort', 'contract', 'plaintiff', 'defendant', 'jurisdiction', 'precedent',
      'stare decisis', 'negligence', 'liability', 'indictment', 'verdict',
      'statute', 'injunction', 'consideration', 'fiduciary', 'appellate',
    ],
    peerTerms: [
      'Breach of duty', 'Strict liability', 'Judicial precedent', 'Consideration in contracts',
      'Due process', 'Statutory interpretation',
    ],
  },
  {
    subject: 'Engineering & Applied Systems',
    terms: [
      'structural load', 'beam', 'stress', 'strain', 'shear', 'bending moment',
      'control system', 'feedback loop', 'pid controller', 'signal processing',
      'thermodynamic cycle', 'fluid mechanics', 'bernoulli', 'reynolds number',
    ],
    peerTerms: [
      'Shear force diagram', 'Stress-strain curve', 'PID control', 'Laminar flow',
    ],
  },
];

// ============================================================================
// SHARED BOUNDED CACHES & SUPABASE USER/MATERIAL RESOLUTION (FOR RAG SERVICES)
// ============================================================================

const MAX_CACHE_ENTRIES = 120;
const MAX_PROFILE_CACHE_ENTRIES = 60;
const tokenVerifyCache = new Map<string, { userId: string; expiresAt: number }>();
const materialsCache = new Map<string, { docs: IndexedDocumentRecord[]; expiresAt: number }>();
const chunkCache = new Map<string, DocumentChunk[]>();
const intelligenceProfileCache = new Map<string, DocumentIntelligenceProfile>();

export function setBoundedCacheEntry<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  maxEntries = MAX_CACHE_ENTRIES
) {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxEntries) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, value);
}

function stripEnvWrappingQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getSupabaseServerConfig(): {
  url: string;
  anonKey: string;
  serviceRoleKey?: string;
} | null {
  const rawUrl = stripEnvWrappingQuotes(
    process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || ''
  ).replace(/\/+$/, '');
  const anonKey = stripEnvWrappingQuotes(
    process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || ''
  );
  if (!rawUrl || !anonKey) return null;
  if (rawUrl.includes('your-project-id') || anonKey.includes('your-supabase-anon-key')) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
  } catch {
    return null;
  }
  const serviceRoleKey = stripEnvWrappingQuotes(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY || ''
  );
  return {
    url: rawUrl,
    anonKey,
    ...(serviceRoleKey && !serviceRoleKey.includes('your-') ? { serviceRoleKey } : {}),
  };
}

export function extractBearerToken(authHeader?: string | string[]): string | null {
  if (!authHeader) return null;
  const headerStr = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!headerStr) return null;
  const match = headerStr.trim().match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Verifies a Supabase user access token against Supabase Auth and returns the verified user ID.
 */
export async function resolveAuthorizedUserFromBearer(
  authHeader?: string | string[]
): Promise<{ userId: string; accessToken: string } | null> {
  const token = extractBearerToken(authHeader);
  if (!token) return null;

  const cfg = getSupabaseServerConfig();
  if (!cfg) return null;

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const cached = tokenVerifyCache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    return { userId: cached.userId, accessToken: token };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${cfg.url}/auth/v1/user`, {
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    if (!data?.id || typeof data.id !== 'string') return null;

    setBoundedCacheEntry(tokenVerifyCache, tokenHash, {
      userId: data.id,
      expiresAt: Date.now() + 60_000,
    });
    return { userId: data.id, accessToken: token };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Queries the student's study_materials from Supabase under their own RLS-scoped JWT.
 */
export async function fetchAuthorizedUserMaterials(
  accessToken: string,
  verifiedUserId: string,
  bypassCache = false
): Promise<IndexedDocumentRecord[]> {
  const cfg = getSupabaseServerConfig();
  if (!cfg) return [];

  const cached = !bypassCache ? materialsCache.get(verifiedUserId) : undefined;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.docs;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `${cfg.url}/rest/v1/study_materials?select=id,user_id,title,material_type,extracted_text,created_at&user_id=eq.${encodeURIComponent(
      verifiedUserId
    )}&order=created_at.desc&limit=25`;

    const res = await fetch(url, {
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return [];

    const rows = (await res.json()) as Array<{
      id?: string;
      user_id?: string;
      title?: string;
      material_type?: string;
      extracted_text?: string;
    }>;
    if (!Array.isArray(rows)) return [];

    const docs: IndexedDocumentRecord[] = rows
      .filter(
        (r) =>
          typeof r?.id === 'string' &&
          r.user_id === verifiedUserId &&
          typeof r?.extracted_text === 'string' &&
          r.extracted_text.trim().length > 0
      )
      .map((r) => ({
        id: r.id as string,
        userId: verifiedUserId,
        title: (r.title || 'Uploaded Study Material').trim(),
        type: `Uploaded ${(r.material_type || 'document').toUpperCase()} Material`,
        extractedText: r.extracted_text as string,
      }));

    setBoundedCacheEntry(materialsCache, verifiedUserId, {
      docs,
      expiresAt: Date.now() + 45_000,
    });
    return docs;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export function getOrBuildDocumentChunks(doc: IndexedDocumentRecord): DocumentChunk[] {
  const textHash = crypto
    .createHash('sha256')
    .update(doc.extractedText)
    .digest('hex')
    .slice(0, 16);
  const key = `${doc.userId}:${doc.id}:${textHash}`;
  const cached = chunkCache.get(key);
  if (cached) return cached;

  const built = chunkDocumentText(doc.id, doc.userId, doc.extractedText, 1200, 200);
  setBoundedCacheEntry(chunkCache, key, built);
  return built;
}

// ============================================================================
// BASELINE TEXT NORMALIZATION, SEGMENTATION, CHUNKING & BM25/TF-IDF RETRIEVAL
// ============================================================================

/**
 * Normalizes and cleans raw document text (removes control characters, standardizes line breaks, trims whitespace).
 */
export function normalizeTextPreservingColumns(text: string): string {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00AD/g, '')
    .replace(/ﬁ/g, 'fi')
    .replace(/ﬂ/g, 'fl')
    .replace(/ﬀ/g, 'ff')
    .replace(/ﬃ/g, 'ffi')
    .replace(/ﬄ/g, 'ffl')
    // Common UTF-8 / Windows-1252 PDF mojibake cleanup
    .replace(/â€¢/g, '- ')
    .replace(/â€“/g, '–')
    .replace(/â€”/g, '—')
    .replace(/â€™|â€˜/g, "'")
    .replace(/â€œ|â€\x9D/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    // Convert PDF Private Use Area bullets (Wingdings/Symbol) & square/dingbat bullet glyphs to clean list markers
    .replace(/(^|\n)[ \t]*[\uE000-\uF8FF\u25A0-\u25FF\u2700-\u27BF\uFFFD\u2022\u2023\u2043]+[ \t]*/g, '$1- ')
    // Strip remaining unsupported inline Private Use Area, empty-box tofu, replacement & zero-width glyphs
    .replace(/[\uE000-\uF8FF\uFFFD\u25A0-\u25FF\u2700-\u27BF]/g, ' ')
    .replace(/[\u200B-\u200F\uFEFF\u2028\u2029]/g, '')
    .replace(/([A-Za-z]{2,})-[ \t]*\n[ \t]*([a-z]{2,})/g, '$1$2')
    .replace(/[\u0000-\u0008\u000B-\u000C\u000E-\u001F\u007F-\u009F]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

export function normalizeText(text: string): string {
  const pre = normalizeTextPreservingColumns(text);
  if (!pre) return '';
  return pre
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/**
 * Segments document text into distinct paragraphs separated by double newlines or structural line breaks.
 */
export function segmentParagraphs(text: string): string[] {
  const normalized = normalizeText(text);
  if (!normalized) return [];
  const rawParagraphs = normalized.split(/\n{2,}/);
  const result: string[] = [];
  for (const p of rawParagraphs) {
    const cleaned = p.replace(/\n/g, ' ').trim();
    if (cleaned.length > 0) {
      result.push(cleaned);
    }
  }
  return result;
}

/**
 * Extracts deterministic keywords from text using frequency and stop-word filtering.
 */
export function extractKeywords(text: string, maxKeywords = 8): string[] {
  const cleaned = normalizeText(text).toLowerCase();
  if (!cleaned) return [];

  const words = cleaned.match(/\b[a-z0-9][a-z0-9'-]{2,}\b/g) || [];
  const freqMap = new Map<string, number>();

  for (const w of words) {
    if (STOP_WORDS.has(w)) continue;
    if (/^\d+$/.test(w)) continue;
    freqMap.set(w, (freqMap.get(w) || 0) + 1);
  }

  const sorted = Array.from(freqMap.entries()).sort((a, b) => b[1] - a[1]);
  return sorted.slice(0, maxKeywords).map(([word]) => word);
}

/**
 * Chunks document text with controlled character length, section heading tracking,
 * and paragraph/sentence overlap. Preserves page references if '[Page N]' markers exist.
 */
export function chunkDocumentText(
  documentId: string,
  userId: string,
  extractedText: string,
  maxChunkChars = 1400,
  overlapChars = 200
): DocumentChunk[] {
  const normalized = normalizeText(extractedText);
  if (!normalized) return [];

  const normalizedMarkers = normalized
    .replace(/(^|\n)(?:[-=]{2,})\s*(?:Pages?|Slide)\s+(\d+)\s*(?:[-=]{2,})[ \t]*/gi, '$1[Page $2]\n')
    .replace(/(^|\n)Page\s+(\d+)\s*:\s*/gi, '$1[Page $2]\n');
  const pageSegments = normalizedMarkers.split(/(?=\[Page\s+\d+\])/i);
  const chunks: DocumentChunk[] = [];
  let chunkPosition = 0;
  let activeHeading: string | null = null;

  for (const seg of pageSegments) {
    const pageMatch = seg.match(/^\[Page\s+(\d+)\]/i);
    const pageNumber = pageMatch ? parseInt(pageMatch[1], 10) : null;
    const cleanSeg = pageMatch ? seg.replace(/^\[Page\s+\d+\]/i, '').trim() : seg.trim();

    if (!cleanSeg) continue;

    // Preserve line structure to identify headings inside each page before grouping paragraphs
    const rawBlocks = cleanSeg.split(/\n{2,}/);
    const structuredParagraphs: Array<{ text: string; heading: string | null; startsNewSection: boolean }> = [];

    for (const rawBlock of rawBlocks) {
      const lines = rawBlock
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) continue;

      let bufLines: string[] = [];
      let blockStartsNewSection = false;

      for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        const nextLine = lines[li + 1];
        const headingInfo = detectHeadingInfo(line, nextLine);
        if (headingInfo) {
          if (bufLines.length > 0) {
            structuredParagraphs.push({
              text: bufLines.join(' ').trim(),
              heading: activeHeading,
              startsNewSection: blockStartsNewSection,
            });
            bufLines = [];
            blockStartsNewSection = false;
          }
          activeHeading = headingInfo.title;
          blockStartsNewSection = true;
          bufLines.push(line);
        } else {
          bufLines.push(line);
        }
      }

      if (bufLines.length > 0) {
        structuredParagraphs.push({
          text: bufLines.join(' ').trim(),
          heading: activeHeading,
          startsNewSection: blockStartsNewSection,
        });
      }
    }

    let currentBuffer = '';
    let currentHeading: string | null = activeHeading;

    const pushBuffer = (buf: string, heading: string | null) => {
      const trimmed = buf.trim();
      if (trimmed.length >= 15) {
        const kwText = heading ? `${heading} ${trimmed}` : trimmed;
        chunks.push({
          documentId,
          userId,
          pageNumber,
          sectionHeading: heading,
          chunkPosition: chunkPosition++,
          originalText: trimmed,
          keywords: extractKeywords(kwText, 10),
        });
      }
    };

    for (const para of structuredParagraphs) {
      // Flush cleanly on a major heading transition once the current chunk has decent substance
      if (
        para.startsNewSection &&
        currentBuffer.length >= 260 &&
        currentHeading !== para.heading
      ) {
        pushBuffer(currentBuffer, currentHeading);
        currentBuffer = para.text;
        currentHeading = para.heading;
        continue;
      }

      if (!currentBuffer) {
        currentHeading = para.heading;
      }

      if (currentBuffer.length + para.text.length + 2 <= maxChunkChars) {
        currentBuffer = currentBuffer ? `${currentBuffer}\n\n${para.text}` : para.text;
      } else {
        if (currentBuffer) {
          pushBuffer(currentBuffer, currentHeading);
          const tailSentences = smartSentenceSplit(currentBuffer);
          const tail =
            tailSentences.length > 0 && tailSentences[tailSentences.length - 1].length <= overlapChars + 80
              ? tailSentences[tailSentences.length - 1]
              : '';
          currentHeading = para.heading;
          currentBuffer =
            tail && !para.startsNewSection && tail.length + para.text.length + 2 <= maxChunkChars
              ? `${tail}\n\n${para.text}`
              : para.text;
        } else {
          // Split oversized paragraph strictly at sentence boundaries (or whitespace fallback), never mid-word
          const sentences = smartSentenceSplit(para.text);
          if (sentences.length >= 2) {
            let sentBuf = '';
            let lastSent = '';
            for (const s of sentences) {
              if (sentBuf && sentBuf.length + s.length + 1 > maxChunkChars) {
                pushBuffer(sentBuf, para.heading);
                sentBuf =
                  lastSent && lastSent.length <= overlapChars && lastSent.length + s.length + 1 <= maxChunkChars
                    ? `${lastSent} ${s}`
                    : s;
              } else {
                sentBuf = sentBuf ? `${sentBuf} ${s}` : s;
              }
              lastSent = s;
            }
            if (sentBuf) pushBuffer(sentBuf, para.heading);
          } else {
            let start = 0;
            while (start < para.text.length) {
              let end = Math.min(start + maxChunkChars, para.text.length);
              if (end < para.text.length) {
                const spaceBack = para.text.lastIndexOf(' ', end);
                if (spaceBack > start + Math.floor(maxChunkChars * 0.55)) {
                  end = spaceBack;
                }
              }
              const sub = para.text.slice(start, end).trim();
              pushBuffer(sub, para.heading);
              if (end >= para.text.length) break;
              const rawOverlapStart = Math.max(start + 1, end - overlapChars);
              const spaceForward = para.text.indexOf(' ', rawOverlapStart);
              start =
                spaceForward > rawOverlapStart && spaceForward < end
                  ? spaceForward + 1
                  : rawOverlapStart;
            }
          }
          currentBuffer = '';
        }
      }
    }

    if (currentBuffer) {
      pushBuffer(currentBuffer, currentHeading);
    }
  }

  if (chunks.length === 0 && normalized.length > 0) {
    chunks.push({
      documentId,
      userId,
      pageNumber: null,
      sectionHeading: null,
      chunkPosition: 0,
      originalText: normalized.slice(0, maxChunkChars),
      keywords: extractKeywords(normalized, 10),
    });
  }

  return chunks;
}

function lightStem(word: string): string {
  if (word.length <= 4) return word;
  return word
    .replace(/(?:ization|ation|ition|ement|ment|ness|ance|ence|able|ible|ally|ing|ied|ies|ed|es|s)$/i, '');
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface RetrievalOptions {
  expandedTerms?: string[];
}

/**
 * Enhanced hybrid BM25 / TF-IDF + section-heading + structural intent passage retrieval
 * with query term expansion support and strict per-user/per-document authorization isolation.
 */
export function retrieveRelevantPassages(
  question: string,
  chunks: DocumentChunk[],
  authUserId: string,
  targetDocumentId?: string,
  topK = 3,
  options?: RetrievalOptions
): RetrievalResult[] {
  const cleanQ = normalizeText(question).toLowerCase();
  if (!cleanQ || chunks.length === 0 || !authUserId) return [];

  const qKeywords = extractKeywords(cleanQ, 12);
  const qTermsSet = new Set(qKeywords);
  const qWords = cleanQ.match(/\b[a-z0-9][a-z0-9'-]{2,}\b/g) || [];
  const orderedQueryTerms: string[] = [];
  for (const w of qWords) {
    if (!STOP_WORDS.has(w)) {
      qTermsSet.add(w);
      orderedQueryTerms.push(w);
    }
  }

  const expandedTermsSet = new Set<string>();
  if (Array.isArray(options?.expandedTerms)) {
    for (const rawExp of options.expandedTerms) {
      const cleanExp = rawExp.toLowerCase().trim();
      if (cleanExp.length >= 3 && !STOP_WORDS.has(cleanExp) && !qTermsSet.has(cleanExp)) {
        expandedTermsSet.add(cleanExp);
      }
    }
  }

  const qTerms = Array.from(qTermsSet);
  const expandedTerms = Array.from(expandedTermsSet).slice(0, 14);
  if (qTerms.length === 0 && expandedTerms.length === 0) return [];

  const eligibleChunks = chunks.filter(
    (chunk) =>
      chunk.userId === authUserId &&
      (!targetDocumentId || chunk.documentId === targetDocumentId)
  );
  if (eligibleChunks.length === 0) return [];

  const queryBigrams: string[] = [];
  for (let i = 0; i < orderedQueryTerms.length - 1; i++) {
    queryBigrams.push(`${orderedQueryTerms[i]} ${orderedQueryTerms[i + 1]}`);
  }

  const queryTrigrams: string[] = [];
  for (let i = 0; i < orderedQueryTerms.length - 2; i++) {
    queryTrigrams.push(
      `${orderedQueryTerms[i]} ${orderedQueryTerms[i + 1]} ${orderedQueryTerms[i + 2]}`
    );
  }

  const totalDocs = eligibleChunks.length;
  const termDf = new Map<string, number>();
  const lowerTexts = eligibleChunks.map((c) => c.originalText.toLowerCase());
  const lowerHeadings = eligibleChunks.map((c) => (c.sectionHeading || '').toLowerCase());
  const docLengths = lowerTexts.map((t) => Math.max(1, t.split(/\s+/).length));
  const avgDocLen =
    docLengths.reduce((sum, len) => sum + len, 0) / Math.max(1, docLengths.length);

  for (const term of [...qTerms, ...expandedTerms]) {
    const stem = lightStem(term);
    let df = 0;
    for (let i = 0; i < eligibleChunks.length; i++) {
      const chunk = eligibleChunks[i];
      const textLower = lowerTexts[i];
      const headingLower = lowerHeadings[i];
      if (
        chunk.keywords.includes(term) ||
        textLower.includes(term) ||
        (headingLower && headingLower.includes(term)) ||
        (stem.length >= 5 && textLower.includes(stem))
      ) {
        df++;
      }
    }
    termDf.set(term, df);
  }

  const wantsFormulaOrDef = /\b(formula|equation|law|defined as|definition|refers to|what is)\b/i.test(cleanQ);
  const wantsClassification = /\b(types?|categories|kinds|forms|classes|classification|classified into)\b/i.test(cleanQ);
  const wantsProcess = /\b(steps?|stages?|phases?|process|mechanism|how does|pathway|sequence|procedure)\b/i.test(cleanQ);
  const wantsComparison = /\b(compare|contrast|difference|differences|versus|vs|distinguish|unlike|similarities)\b/i.test(cleanQ);
  const wantsExamplesOrProps = /\b(examples?|for instance|characteristics?|properties|features|advantages?|disadvantages?)\b/i.test(cleanQ);

  const k1 = 1.5;
  const b = 0.55;
  const results: RetrievalResult[] = [];

  for (let i = 0; i < eligibleChunks.length; i++) {
    const chunk = eligibleChunks[i];
    const chunkTextLower = lowerTexts[i];
    const headingLower = lowerHeadings[i];
    const dlNorm = 1 - b + b * (docLengths[i] / Math.max(1, avgDocLen));
    const matchedKeywords: string[] = [];
    const distinctPrimaryMatches = new Set<string>();
    let matchScore = 0;

    for (const term of qTerms) {
      const df = termDf.get(term) || 0;
      if (df === 0) continue;

      const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
      const wordRegex = new RegExp(`\\b${escapeRegExp(term)}\\b`, 'g');
      const exactMatches = chunkTextLower.match(wordRegex);
      const tf = exactMatches ? exactMatches.length : 0;
      const bm25Tf = tf > 0 ? (tf * (k1 + 1)) / (tf + k1 * dlNorm) : 0;

      if (headingLower && wordRegex.test(headingLower)) {
        matchScore += 1.65 * Math.max(0.6, idf);
        distinctPrimaryMatches.add(term);
        matchedKeywords.push(term);
      }

      if (chunk.keywords.includes(term)) {
        const effectiveTf = tf > 0 ? bm25Tf : 1.0;
        matchScore += (2.5 + effectiveTf) * idf;
        distinctPrimaryMatches.add(term);
        matchedKeywords.push(term);
      } else if (tf > 0) {
        matchScore += 1.55 * bm25Tf * idf;
        distinctPrimaryMatches.add(term);
        matchedKeywords.push(term);
      } else {
        const stem = lightStem(term);
        if (stem.length >= 5 && chunkTextLower.includes(stem)) {
          matchScore += 0.95 * idf;
          distinctPrimaryMatches.add(term);
          matchedKeywords.push(term);
        }
      }
    }

    // Weighted semantic/domain expansion matches (never matches alone without primary signal or strong multi-term evidence)
    let expansionScore = 0;
    let expansionHits = 0;
    for (const expTerm of expandedTerms) {
      const df = termDf.get(expTerm) || 0;
      if (df === 0) continue;
      const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
      const wordRegex = new RegExp(`\\b${escapeRegExp(expTerm)}\\b`);
      if (headingLower && wordRegex.test(headingLower)) {
        expansionScore += 0.95 * Math.max(0.5, idf);
        expansionHits++;
        matchedKeywords.push(expTerm);
      } else if (wordRegex.test(chunkTextLower)) {
        expansionScore += 0.72 * idf;
        expansionHits++;
        matchedKeywords.push(expTerm);
      }
    }
    if (distinctPrimaryMatches.size > 0 || expansionHits >= 2) {
      matchScore += Math.min(3.5, expansionScore);
    }

    for (const bigram of queryBigrams) {
      if (chunkTextLower.includes(bigram) || headingLower.includes(bigram)) {
        matchScore += 1.85;
      }
    }

    for (const trigram of queryTrigrams) {
      if (chunkTextLower.includes(trigram) || headingLower.includes(trigram)) {
        matchScore += 2.1;
      }
    }

    if (cleanQ.length >= 6 && chunkTextLower.includes(cleanQ)) {
      matchScore += 4.5;
    }

    // Coverage bonus: passages matching multiple distinct primary concepts rank higher than single-word repetition
    if (distinctPrimaryMatches.size >= 2) {
      matchScore += Math.min(2.4, (distinctPrimaryMatches.size - 1) * 0.65);
    }

    // Structural intent alignment cues
    if (
      wantsFormulaOrDef &&
      (/[=→⇌]/.test(chunk.originalText) || /\b(is defined as|refers to|means|defined as)\b/i.test(chunk.originalText))
    ) {
      matchScore += 0.75;
    }
    if (
      wantsClassification &&
      /\b(types?|categories|classes|classified into|kinds|forms|consists of|divided into)\b/i.test(chunk.originalText)
    ) {
      matchScore += 0.8;
    }
    if (
      wantsProcess &&
      (/\b(step\s*\d+|first|second|next|finally|stage|phase|followed by)\b/i.test(chunk.originalText) ||
        /(?:^|\n)\s*\d+[.)]\s+/m.test(chunk.originalText))
    ) {
      matchScore += 0.7;
    }
    if (
      wantsComparison &&
      /\b(whereas|unlike|while|in contrast|compared to|difference|similarly|both)\b/i.test(chunk.originalText)
    ) {
      matchScore += 0.7;
    }
    if (
      wantsExamplesOrProps &&
      /\b(for example|for instance|such as|characteristic|property|properties|feature|features|advantage)\b/i.test(
        chunk.originalText
      )
    ) {
      matchScore += 0.65;
    }

    if (matchScore > 0) {
      results.push({
        chunk,
        score: Number(matchScore.toFixed(4)),
        matchedKeywords: Array.from(new Set(matchedKeywords)),
      });
    }
  }

  results.sort((a, b) => b.score - a.score);

  // Deduplicate near-identical overlapping chunks unless fewer than topK unique results remain
  const selected: RetrievalResult[] = [];
  const selectedTokensList: Set<string>[] = [];

  for (const res of results) {
    if (selected.length >= topK) break;
    const tok = contentTokens(res.chunk.originalText);
    const isNearDuplicate = selectedTokensList.some((prevTok) => {
      const { containment } = tokenSimilarity(tok, prevTok);
      return containment >= 0.86;
    });
    if (!isNearDuplicate) {
      selected.push(res);
      selectedTokensList.push(tok);
    }
  }

  return selected.length > 0 ? selected : results.slice(0, topK);
}

// ============================================================================
// STRUCTURED ACADEMIC DOCUMENT INTELLIGENCE HELPERS (SHARED BY ALL ENGINES)
// ============================================================================

const AMBIGUOUS_DOMAIN_TERMS = new Set([
  'resistance', 'momentum', 'potential', 'power', 'current', 'wave',
  'base', 'acid', 'cell', 'heart', 'market', 'bond', 'work', 'energy',
  'trend', 'volume', 'frequency', 'margin', 'rate', 'order', 'action',
  'level', 'range', 'ratio', 'yield', 'equity', 'capital', 'circulation',
  'hammer', 'shadow', 'liquidity', 'investment', 'interest',
]);

export function inferSubjectArea(
  title: string,
  text: string,
  requestedSubject = ''
): string {
  const cleanRequested = (requestedSubject || '').trim();
  if (cleanRequested && cleanRequested.toLowerCase() !== 'general studies') {
    return cleanRequested;
  }

  const lowerTitle = (title || '').toLowerCase();
  const combined = `${lowerTitle} ${text}`.toLowerCase();
  let bestSubject = cleanRequested || 'General Studies';
  let bestScore = 0;

  for (const entry of SUBJECT_LEXICONS) {
    let score = 0;
    let unambiguousHits = 0;
    for (const term of entry.terms) {
      const escaped = escapeRegExp(term);
      const regex = new RegExp(`\\b${escaped}\\b`, 'g');
      const matches = combined.match(regex);
      if (!matches) continue;

      const isMultiWord = term.includes(' ') || term.includes('/');
      const isAmbiguous = !isMultiWord && AMBIGUOUS_DOMAIN_TERMS.has(term);
      const titleHit = new RegExp(`\\b${escaped}\\b`).test(lowerTitle);

      if (isAmbiguous) {
        score += Math.min(1.4, matches.length * 0.7);
      } else {
        unambiguousHits += 1;
        const unitWeight = isMultiWord ? 2.4 : 1.4;
        score += Math.min(4.5, matches.length * unitWeight) + (titleHit ? 3 : 0);
      }
    }

    if ((unambiguousHits >= 1 || score >= 5) && score > bestScore) {
      bestScore = score;
      bestSubject = entry.subject;
    }
  }

  return bestScore >= 3.5 ? bestSubject : cleanRequested || 'General Studies';
}

export function getSubjectPeerTerms(subjectArea: string): string[] {
  const found = SUBJECT_LEXICONS.find(
    (entry) => entry.subject.toLowerCase() === subjectArea.trim().toLowerCase()
  );
  return found ? [...found.peerTerms] : [];
}

export function contentTokens(text: string): Set<string> {
  const words =
    text
      .toLowerCase()
      .replace(/\(pages?\s+\d+(?:\s*[-–]\s*\d+)?\)/gi, '')
      .match(/\b[a-z0-9][a-z0-9'-]{2,}\b/g) || [];
  const set = new Set<string>();
  for (const w of words) {
    if (!ACADEMIC_STOP_WORDS.has(w) && !/^\d+$/.test(w)) {
      set.add(w);
    }
  }
  return set;
}

export function normalizedFingerprint(text: string): string {
  return text
    .toLowerCase()
    .replace(/\(pages?\s+\d+(?:\s*[-–]\s*\d+)?\)/gi, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenSimilarity(
  a: Set<string>,
  b: Set<string>
): { jaccard: number; containment: number } {
  if (a.size === 0 || b.size === 0) return { jaccard: 0, containment: 0 };
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  const minSize = Math.min(a.size, b.size);
  return {
    jaccard: union > 0 ? intersection / union : 0,
    containment: minSize > 0 ? intersection / minSize : 0,
  };
}

export function isRedundantAgainstPool(
  candidateText: string,
  candidateTokens: Set<string>,
  pool: Array<{ fp: string; tokens: Set<string> }>,
  jaccardThreshold = 0.54,
  containmentThreshold = 0.74,
  minNovelTokensForOverride = Infinity
): boolean {
  const fp = normalizedFingerprint(candidateText);
  if (!fp) return true;

  for (const item of pool) {
    if (item.fp === fp) return true;
    if (
      fp.length >= 24 &&
      item.fp.length >= 24 &&
      (item.fp.includes(fp) || fp.includes(item.fp))
    ) {
      return true;
    }
    const { jaccard, containment } = tokenSimilarity(candidateTokens, item.tokens);
    if (jaccard >= jaccardThreshold || containment >= containmentThreshold) {
      if (Number.isFinite(minNovelTokensForOverride) && jaccard < 0.72 && candidateTokens.size >= 5) {
        let novelCount = 0;
        for (const tok of candidateTokens) {
          if (tok.length >= 4 && !item.tokens.has(tok)) {
            novelCount++;
          }
        }
        if (novelCount >= minNovelTokensForOverride) {
          continue;
        }
      }
      return true;
    }
  }
  return false;
}

export function stripBoilerplatePrefix(text: string): string {
  let cleaned = text
    .replace(
      /^(?:it is (?:important|worth|essential) to note that|note that|in addition|furthermore|moreover|additionally|besides|consequently|basically|actually|as mentioned (?:above|earlier|before)|as we can see,?|in this (?:section|chapter|document|note|guide),?)\s*,?\s*/i,
      ''
    )
    .trim();

  if (
    cleaned.length > 0 &&
    /^[a-z]/.test(cleaned) &&
    !/^(?:e\.g\.|i\.e\.|pH|mRNA|tRNA|rRNA|cDNA)/.test(cleaned)
  ) {
    cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }
  return cleaned;
}

export function isMetaFillerSentence(text: string): boolean {
  const lower = text.toLowerCase().trim();
  if (
    /^(?:this (?:document|chapter|section|lecture|guide|paper|text|module|unit) (?:discusses|covers|introduces|explains|presents|outlines|focuses on)|in this (?:chapter|section|lesson|unit|module|lecture),?\s+(?:we\s+(?:will|shall)?|you\s+will)?\s*(?:learn|explore|study|cover|discuss|examine)|by the end of this (?:chapter|section|lesson|unit|module|lecture),?\s+(?:you|students)\s+(?:will|should)|learning objectives?\s*:|course\s+(?:code|title|syllabus|outline)\s*:|instructor\s*:|lecturer\s*:|professor\s*:|office hours?\s*:|recommended reading\s*:|bibliography\s*:|welcome to|read the following|see figure|refer to (?:table|figure)|table of contents|page \d+ of \d+|all rights reserved|copyright|isbn\s*[:\d-]|doi\s*:)/i.test(
      lower
    )
  ) {
    return true;
  }
  if (/^[a-z]{2,5}\s+\d{2,4}\b.*(?:—|–|-|\|)\s*page\s+\d+/i.test(lower)) return true;
  if (/^https?:\/\/\S+$/i.test(lower)) return true;
  return false;
}

export function isCodeOrSyntaxLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;

  // Always preserve academic prose explaining programming operators, Python syntax, or pseudocode logic
  const hasProgrammingExplanationCue =
    /\b(?:is|are|refers|means|because|whereas|returns?|evaluates?|yields?|computes?|calculates?|checks?|compares?|raises?|divides?|performs?|represents?|stores?|assigns?|used\s+(?:to|for)|operator|operators|expression|expressions|python|pseudocode|remainder|quotient|exponentiation|floor\s+division|logical|relational|boolean|comparison|modulo|example|for\s+instance)\b/i.test(
      t
    );

  if (
    /^(?:import\s+[A-Za-z0-9_.*]+|from\s+[A-Za-z0-9_.]+\s+import\s+|def\s+[A-Za-z0-9_]+\s*\(|async\s+def\s+|class\s+[A-Za-z0-9_]+\s*[(:]|#include\s*<|using\s+namespace\s+|public\s+(?:static|class)\s+|pip\s+install\s+|npm\s+install\s+|console\.log\(|System\.out\.print|printf\s*\(|return\s+[A-Za-z0-9_[\]{}().,+\-*/\s]+;?$)/i.test(
      t
    )
  ) {
    return true;
  }
  if (/^[{}[\];]+$/.test(t)) return true;
  if (
    /^(?:if|elif|else|for|while|try|except|finally|with|switch|case)\b[^.?!]{0,80}:\s*$/i.test(t) &&
    /[=()[\]_]/.test(t) &&
    !hasProgrammingExplanationCue
  ) {
    return true;
  }
  // High code-syntax density without readable explanation prose (e.g. raw dot-method chains & boilerplate syntax dumps)
  const rawMethodCalls = (t.match(/[A-Za-z_]+\.[A-Za-z_]+\(|_[a-z]+_|::/g) || []).length;
  const opTokens = (t.match(/==|!=|<=|>=|\*\*|\/\//g) || []).length;
  if (rawMethodCalls >= 2 && t.split(/\s+/).length <= 14 && !hasProgrammingExplanationCue) {
    return true;
  }
  if (opTokens >= 3 && t.split(/\s+/).length <= 10 && !hasProgrammingExplanationCue) {
    return true;
  }
  return false;
}

export type DetectedHeadingKind =
  | 'md'
  | 'chapter'
  | 'numeric'
  | 'alpha'
  | 'bold'
  | 'caps'
  | 'colon'
  | 'titlecase';

export function detectHeadingInfo(
  line: string,
  nextLine?: string
): {
  title: string;
  level: 1 | 2;
  depth: number;
  kind: DetectedHeadingKind;
  mdDepth?: number;
} | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 95) return null;
  if (isCodeOrSyntaxLine(trimmed)) return null;
  if (
    /^(?:#|\/\/|\/\*|--)?\s*(?:display|print|compute|calculate|input|read|write|assign|return|declare|initialize|increment|decrement|store|prompt|set)\s+(?:the\s+)?(?:result|output|value|sum|variable|data|input|number|message|screen|console|string|total|values|numbers)\b/i.test(
      trimmed
    )
  ) {
    return null;
  }

  const mdMatch = trimmed.match(/^(#{1,4})\s+(.+?)\s*#*$/);
  if (mdMatch) {
    const mdDepth = mdMatch[1].length;
    return {
      title: mdMatch[2].replace(/:$/, '').trim(),
      level: mdDepth >= 2 ? 2 : 1,
      depth: mdDepth,
      kind: 'md',
      mdDepth,
    };
  }

  // Multi-level numbered outlines: "1.1 Subtopic", "1.1.1 Nested Detail", "2.3.1 Title"
  const subSecMatch = trimmed.match(/^(\d+(?:\.\d+)+)[.)]?\s+([A-Z0-9][^\n]{1,76})$/);
  if (subSecMatch && !/[.!?]$/.test(trimmed)) {
    const dotParts = subSecMatch[1].split('.').filter(Boolean);
    const numericDepth = Math.min(4, Math.max(2, dotParts.length));
    return {
      title: subSecMatch[2].replace(/:$/, '').trim(),
      level: 2,
      depth: numericDepth,
      kind: 'numeric',
    };
  }

  // Explicit Chapter / Section / Unit / Module / Part / Topic or Roman numeral headings
  const chapterMatch = trimmed.match(
    /^(?:chapter|section|unit|module|part|topic)\s+\d+(?:\.\d+)*[:.\s-]+([A-Z][^\n]{2,72})$/i
  );
  if (chapterMatch && !/[.!?]$/.test(trimmed)) {
    return {
      title: chapterMatch[1].replace(/:$/, '').trim(),
      level: 1,
      depth: 1,
      kind: 'chapter',
    };
  }

  const romanMatch = trimmed.match(/^([IVX]+)\.\s+([A-Z][^\n]{2,72})$/);
  if (romanMatch && !/[.!?]$/.test(trimmed)) {
    return {
      title: romanMatch[2].replace(/:$/, '').trim(),
      level: 1,
      depth: 1,
      kind: 'chapter',
    };
  }

  // Single-level numbered topic headings: "1. Topic Name" (only when NOT a list item in a consecutive enumeration)
  const simpleNumMatch = trimmed.match(/^\d+[.)]\s+([A-Z][A-Za-z0-9\s,&/()-]{2,64})$/);
  const nextIsAdjacentListItem = Boolean(
    nextLine && /^\s*(?:\d+[.)]|[-*•▪◦])\s+/.test(nextLine.trim())
  );
  if (
    simpleNumMatch &&
    !nextIsAdjacentListItem &&
    !/[.!?;]$/.test(trimmed) &&
    !/\b(?:is|are|was|were|has|have|had|will|can|may|convert|produces|occurs|means|refers|includes?|consists?|enables?|allows?|provides?|ensures?)\b/i.test(
      simpleNumMatch[1]
    ) &&
    simpleNumMatch[1].split(/\s+/).length <= 8
  ) {
    return {
      title: simpleNumMatch[1].replace(/:$/, '').trim(),
      level: 1,
      depth: 1,
      kind: 'numeric',
    };
  }

  // Alpha outline subheadings: "A. Subtopic" (Depth 2) or "a) Nested Subtopic" (Depth 3)
  const alphaMatch = trimmed.match(/^([A-Za-z])[.)]\s+([A-Z][A-Za-z0-9\s,&/()-]{2,64})$/);
  if (
    alphaMatch &&
    nextLine &&
    nextLine.trim().length > 0 &&
    !/[.!?]$/.test(trimmed) &&
    !/\b(?:is|are|was|were|has|have|had|will|can|convert|produces|occurs|means|refers|includes?|consists?)\b/i.test(
      alphaMatch[2]
    ) &&
    alphaMatch[2].split(/\s+/).length <= 7
  ) {
    const isLowercaseSub = /^[a-z]$/.test(alphaMatch[1]);
    return {
      title: alphaMatch[2].replace(/:$/, '').trim(),
      level: 2,
      depth: isLowercaseSub ? 3 : 2,
      kind: 'alpha',
    };
  }

  // Standalone bold subheading lines: "**Subtopic Title**" or "__Subtopic Title__:"
  const boldMatch = trimmed.match(/^(?:\*\*|__)([A-Z][^*\n_]{2,68})(?:\*\*|__):?$/);
  if (
    boldMatch &&
    nextLine &&
    nextLine.trim().length > 0 &&
    !/[.!?]$/.test(boldMatch[1].trim())
  ) {
    const inner = boldMatch[1].replace(/:$/, '').trim();
    if (
      inner.split(/\s+/).length <= 8 &&
      !/^(?:note|examples?|formula|equation|reaction|warning|tip|page|step\s*\d+|figure\s*\d+|table\s*\d+)$/i.test(
        inner
      ) &&
      !/\b(?:is|are|was|were|will|can|has|have|had|means|refers)\b/i.test(inner)
    ) {
      return {
        title: inner,
        level: 2,
        depth: 2,
        kind: 'bold',
      };
    }
  }

  // ALL-CAPS academic section headings (2 to 8 words, no sentence punctuation)
  if (
    /^[A-Z0-9][A-Z0-9\s,&/:()-]{4,64}$/.test(trimmed) &&
    /[A-Z]{2,}/.test(trimmed) &&
    !/[a-z]/.test(trimmed) &&
    !/[.!?;=]$/.test(trimmed) &&
    trimmed.split(/\s+/).length >= 2 &&
    trimmed.split(/\s+/).length <= 8 &&
    !/^(?:TABLE|FIGURE|FIG\.?|PAGE|COURSE|CODE)\b/i.test(trimmed)
  ) {
    const titleCased = trimmed
      .toLowerCase()
      .replace(/\b([a-z])/g, (_, ch: string) => ch.toUpperCase());
    return {
      title: titleCased.replace(/:$/, '').trim(),
      level: 1,
      depth: 1,
      kind: 'caps',
    };
  }

  if (
    /^[A-Z][A-Za-z0-9\s,&/()-]{3,55}:$/.test(trimmed) &&
    nextLine &&
    nextLine.trim().length > 0
  ) {
    const candidate = trimmed.slice(0, -1).trim();
    if (
      !/^(?:note|example|formula|equation|reaction|warning|tip|page|step\s*\d+|figure\s*\d+|table\s*\d+|author|date|instructor|lecturer|course|course code|topic|title|department|university|semester|session|duration|time|source|reference|copyright|version|definition|answer|solution|output|input|scenario)$/i.test(
        candidate
      ) &&
      !/^(?:there|these|those|this|the\s+(?:\d+|two|three|four|five|six|seven|following))\b/i.test(candidate) &&
      !/\b(?:as follows|listed below|shown below)\b/i.test(candidate) &&
      !/\b(?:are|is|were|was|include|includes|consist|consists|comprise|comprises|follows?|divided|classified)\b/i.test(
        candidate
      )
    ) {
      return { title: candidate, level: 2, depth: 2, kind: 'colon' };
    }
  }

  if (
    nextLine &&
    nextLine.trim().length > trimmed.length &&
    trimmed.length >= 4 &&
    trimmed.length <= 64 &&
    !/[.!?,;=→⇌]$/.test(trimmed) &&
    !/^[-*•|]/.test(trimmed) &&
    !/^[01]{2,}$/.test(trimmed) &&
    !/^(?:Table|Figure|Fig\.?|Page|Slide|Step|Example|Ex\.?|Note|Output|Input)\s*(?:\d+|:)?\b/i.test(trimmed)
  ) {
    const words = trimmed.split(/\s+/);
    if (words.length >= 1 && words.length <= 8) {
      const capWords = words.filter((w) => /^[A-Z0-9(]/.test(w)).length;
      const endsWithDanglingWord = /^(?:and|or|of|for|to|in|on|with|the|a|an|by|from|into)$/i.test(
        words[words.length - 1]
      );
      if (
        !endsWithDanglingWord &&
        capWords >= Math.ceil(words.length * 0.65) &&
        !/\b(?:is|are|was|were|will|can|has|have|does|do)\b/.test(trimmed)
      ) {
        return { title: trimmed, level: 1, depth: 1, kind: 'titlecase' };
      }
    }
  }

  return null;
}

export function detectHeadingLine(line: string, nextLine?: string): string | null {
  return detectHeadingInfo(line, nextLine)?.title ?? null;
}

export function smartSentenceSplit(paragraph: string): string[] {
  const protectedText = paragraph
    .replace(/(\d)\.(\d)/g, '$1__DEC_DOT__$2')
    .replace(
      /\b(e\.g|i\.e|i\.a|etc|vs|cf|et al|Dr|Prof|Mr|Mrs|Ms|Fig|Eq|approx|ca|No|Vol|Ch|Sec|pH|sp|ssp|pp|Inc|Ltd|Corp|U\.S|U\.K|Ph\.D|M\.Sc|B\.Sc|B\.A|a\.m|p\.m|Jan|Feb|Mar|Apr|Aug|Sep|Sept|Oct|Nov|Dec)\./gi,
      (m) => m.replace(/\./g, '__ABBR_DOT__')
    )
    .replace(/(?<=[A-Z][a-z]{2,}\s+[A-Z])\.(?=\s+[A-Z][a-z]{2,})/g, '__ABBR_DOT__');

  return protectedText
    .split(/(?<=[.!?])\s+(?=[A-Z0-9("ΔαβγλμΣΩ])|(?<=[.!?]["”’)])\s+(?=[A-Z0-9(])/)
    .map((s) =>
      s
        .replace(/__DEC_DOT__/g, '.')
        .replace(/__ABBR_DOT__/g, '.')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((s) => (/[=→⇌]/.test(s) ? s.length >= 6 : s.length >= 10));
}

interface ParsedPageSegment {
  pageNumber: number | null;
  text: string;
}

function splitPagesPreservingMarkers(normalized: string): ParsedPageSegment[] {
  const normalizedMarkers = normalized
    .replace(/(^|\n)(?:[-=]{2,})\s*(?:Pages?|Slide)\s+(\d+)\s*(?:[-=]{2,})[ \t]*/gi, '$1[Page $2]\n')
    .replace(/(^|\n)Page\s+(\d+)\s*:\s*/gi, '$1[Page $2]\n');

  if (!/\[Page\s+\d+\]/i.test(normalizedMarkers)) {
    return [{ pageNumber: null, text: normalizedMarkers }];
  }

  const rawSegs = normalizedMarkers.split(/(?=\[Page\s+\d+\])/i);
  const pages: ParsedPageSegment[] = [];

  for (const seg of rawSegs) {
    const match = seg.match(/^\[Page\s+(\d+)\]\s*([\s\S]*)$/i);
    if (match) {
      const pNum = parseInt(match[1], 10);
      const body = match[2].trim();
      if (body) pages.push({ pageNumber: pNum, text: body });
    } else if (seg.trim()) {
      pages.push({ pageNumber: null, text: seg.trim() });
    }
  }

  return pages;
}

function normalizeChromePattern(line: string): string {
  return line
    .trim()
    .toLowerCase()
    .replace(/\bpages?\s+\d+(?:\s*(?:of|\/)\s*\d+)?\b/gi, 'page #')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ');
}

function isStandalonePageNumberOrTocLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  // Never strip standalone multi-bit binary values (e.g. 1010, 1110, 1111) as page footers
  if (/^[01]{3,}$/.test(t)) return false;
  // Standalone Arabic / Roman page footer numbers: "12", "- 12 -", "Page 4 of 12", "iv"
  if (
    /^(?:[-–—|•]?\s*\d{1,4}\s*[-–—|•]?|pages?\s+\d+(?:\s*(?:of|\/)\s*\d+)?|slide\s+\d+(?:\s*(?:of|\/)\s*\d+)?|[ivxlcdm]{1,6})$/i.test(
      t
    )
  ) {
    // Preserve uppercase single Roman numerals only if NOT isolated lowercase page numbers when followed by dot/heading
    if (/^[IVXLCDM]+$/.test(t) && t.length <= 2) return false;
    return true;
  }
  if (/^(?:table of contents|contents)\s*$/i.test(t)) {
    return true;
  }
  // Course/header banner ending with Page N (e.g., "CS 402 Distributed Systems — Page 1")
  if (/^[A-Za-z0-9\s,&:/()-]{4,75}(?:—|–|-|\|)\s*(?:Page|Slide)\s+\d+\s*$/i.test(t)) {
    return true;
  }
  // Table-of-contents dot-leader entries: "1.2 Cell Membranes ........... 14"
  if (/\.{3,}\s*(?:\d{1,4}|[ivxlcdm]{1,6})\s*$/i.test(t) && t.length <= 120) {
    return true;
  }
  return false;
}

function stripRepeatingPageChrome(pages: ParsedPageSegment[]): ParsedPageSegment[] {
  const cleanedPerLine = pages.map((page) => ({
    pageNumber: page.pageNumber,
    lines: page.text
      .split('\n')
      .filter((l) => !isStandalonePageNumberOrTocLine(l)),
  }));

  if (cleanedPerLine.length < 3) {
    return cleanedPerLine.map((p) => ({
      pageNumber: p.pageNumber,
      text: p.lines.join('\n').trim(),
    }));
  }

  const lineFreq = new Map<string, number>();
  const edgePatternFreq = new Map<string, number>();

  for (const page of cleanedPerLine) {
    const nonEmpty = page.lines.map((l) => l.trim()).filter(Boolean);
    const uniqueLines = new Set(nonEmpty.filter((l) => l.length > 0 && l.length <= 90));
    for (const l of uniqueLines) {
      lineFreq.set(l, (lineFreq.get(l) || 0) + 1);
    }

    // Track top 2 and bottom 2 lines normalized for changing page numbers ("Bio Notes | Page 4")
    const edgeLines = [...nonEmpty.slice(0, 2), ...nonEmpty.slice(-2)].filter(
      (l) => l.length >= 4 && l.length <= 90
    );
    const uniquePatterns = new Set(edgeLines.map(normalizeChromePattern));
    for (const pat of uniquePatterns) {
      edgePatternFreq.set(pat, (edgePatternFreq.get(pat) || 0) + 1);
    }
  }

  const threshold = Math.max(3, Math.ceil(cleanedPerLine.length * 0.55));
  const repeatedChrome = new Set<string>();
  for (const [line, count] of lineFreq.entries()) {
    if (count >= threshold) repeatedChrome.add(line);
  }

  const repeatedEdgePatterns = new Set<string>();
  for (const [pat, count] of edgePatternFreq.entries()) {
    if (count >= threshold) repeatedEdgePatterns.add(pat);
  }

  return cleanedPerLine.map((page) => ({
    pageNumber: page.pageNumber,
    text: page.lines
      .filter((rawLine, idx, arr) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return true;
        if (repeatedChrome.has(trimmed)) return false;
        const isEdge = idx < 3 || idx >= arr.length - 3;
        if (isEdge && repeatedEdgePatterns.has(normalizeChromePattern(trimmed))) {
          return false;
        }
        return true;
      })
      .join('\n')
      .trim(),
  }));
}

export function attachPageCitation(text: string, pageNumber: number | null): string {
  const clean = text.trim();
  if (!pageNumber || /\(Pages?\s+\d+/i.test(clean)) return clean;

  const trailingPunctMatch = clean.match(/^(.*?)([.!?])$/);
  if (trailingPunctMatch) {
    return `${trailingPunctMatch[1].trim()} (Page ${pageNumber})${trailingPunctMatch[2]}`;
  }
  return `${clean} (Page ${pageNumber})`;
}

function extractQuantitiesAndUnits(text: string): string[] {
  const matches =
    text.match(
      /\b\d+(?:\.\d+)?(?:\s*[×x]\s*10[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+|\s*(?:m\/s²?|km\/h|kg|mg|g|mol(?:⁻¹)?|nm|mm|cm|km|kPa|atm|bar|kJ|J|W|Hz|MHz|V|A|Ω|K|°C|%|ATP|NADH|NADPH|FADH₂|FADH2|mol\/L|M))\b/g
    ) || [];
  return Array.from(new Set(matches.map((m) => m.trim())));
}

function extractVariableNotes(text: string): FormulaVariableNote[] {
  const whereMatch = text.match(
    /\b(?:where|in which|here,?|in this equation,?)\s+(.{6,260})$/i
  );
  let tail = whereMatch ? whereMatch[1].replace(/[.?!]$/, '').trim() : '';

  // Also check parenthetical variable lists like "(F = force, m = mass, a = acceleration)"
  if (!tail) {
    const parenMatch = text.match(/\(([^()]{8,220})\)/);
    if (parenMatch && /=|\bis\b|\brepresents?\b|\bdenotes?\b/i.test(parenMatch[1])) {
      tail = parenMatch[1].trim();
    }
  }
  if (!tail) return [];

  const segments = tail.split(/,\s*(?:and\s+)?|\s+and\s+|\s*;\s*/);
  const vars: FormulaVariableNote[] = [];

  for (const seg of segments) {
    const m = seg
      .trim()
      .match(
        /^([A-Za-zΔαβγλμθωΩ][A-Za-z0-9_₀-₉¹²³⁰-⁹'/]*)\s+(?:is|are|represents?|denotes?|stands?\s+for|means?|=|:)\s+(.{3,95})$/i
      );
    if (m) {
      vars.push({
        symbol: formatScientificText(m[1].trim()),
        meaning: formatScientificText(m[2].trim()),
      });
    }
  }
  return vars.slice(0, 8);
}

function extractFormulaFromUnit(
  unit: AnalyzedUnit,
  nextUnit?: AnalyzedUnit
): ExtractedFormula | null {
  const text = unit.formattedText;

  if (/[→⇌]/.test(text)) {
    const reactionMatch = text.match(
      /([A-Za-z0-9₀-₉⁰-⁹⁺⁻()[\]]+(?:\s*[+]\s*[A-Za-z0-9₀-₉⁰-⁹⁺⁻()[\]]+)*\s*[→⇌]\s*[A-Za-z0-9₀-₉⁰-⁹⁺⁻()[\]]+(?:\s*[+]\s*[A-Za-z0-9₀-₉⁰-⁹⁺⁻()[\]]+)*)/
    );
    const expr = reactionMatch ? reactionMatch[1].trim() : text;
    if (expr.length >= 7 && expr.length <= 140) {
      let name = unit.sectionHeading || 'Chemical Reaction';
      const colonPrefix = text.match(/^([A-Z][A-Za-z0-9\s-]{2,42}):\s+/);
      if (colonPrefix) {
        name = colonPrefix[1].trim();
      } else if (/photosynthesis/i.test(text)) {
        name = 'Photosynthesis Equation';
      } else if (/respiration/i.test(text)) {
        name = 'Cellular Respiration Equation';
      } else if (/neutralization/i.test(text)) {
        name = 'Acid-Base Neutralization';
      } else if (/combustion/i.test(text)) {
        name = 'Combustion Reaction';
      }

      const usageBase =
        text.length > expr.length + 12
          ? text
              .replace(expr, '')
              .replace(/^[:,\s-]+|[:,\s-]+$/g, '')
              .replace(/^(?:is represented by|equation:?|reaction:?)\s*/i, '')
              .trim()
          : `Reaction pathway from ${unit.sectionHeading || 'source material'}`;

      const rawUsage =
        usageBase.length >= 10
          ? usageBase.charAt(0).toUpperCase() + usageBase.slice(1)
          : `Balanced chemical process${unit.sectionHeading ? ` in ${unit.sectionHeading}` : ''}`;

      return {
        name,
        expressionOrStructure: expr,
        usage: attachPageCitation(rawUsage, unit.pageNumber),
        rawUsage,
        variables: [],
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score,
        sourceText: text,
        isChemicalReaction: true,
      };
    }
  }

  const eqMatch = text.match(
    /(?:^|[\s:(])([A-Za-zΔαβγλμθωΩ][A-Za-z0-9_₀-₉¹²³⁰-⁹']*)\s*([=≈∝])\s*([A-Za-z0-9ΔαβγλμθπρσωΩ₀-₉¹²³⁰-⁹⁺⁻*/·×÷+\-^()[\].\s]{1,55})(?=[,.;:)]|\s+where\b|\s+for\b|$)/
  );
  if (eqMatch) {
    const lhs = eqMatch[1].trim();
    const op = eqMatch[2];
    const rhs = eqMatch[3].trim();

    const rhsHasMathSignal =
      /[0-9+\-*/×·÷()[\]²³⁻¹⁻²⁻³⁰-⁹₀-₉]/.test(rhs) ||
      /^[A-Za-zΔαβγλμθπρσωΩ]{1,4}(?:\s*[A-Za-z0-9_]{1,4})*$/.test(rhs);
    if (rhsHasMathSignal && lhs.length <= 18 && rhs.length > 0 && rhs.split(/\s+/).length <= 8) {
      const expr = `${lhs} ${op} ${rhs}`;
      let variables = extractVariableNotes(text);
      if (
        variables.length === 0 &&
        nextUnit &&
        /^(?:here|where|in this equation|in the (?:formula|equation) above)\b/i.test(
          nextUnit.formattedText
        )
      ) {
        variables = extractVariableNotes(nextUnit.formattedText);
      }

      let name = unit.sectionHeading || 'Formula';
      const beforeEq = text.slice(0, text.indexOf(eqMatch[0])).trim();
      const labelColonMatch = beforeEq.match(/([A-Z][A-Za-z0-9\s'-]{2,45}):\s*$/);
      const statesMatch = beforeEq.match(
        /([A-Z][A-Za-z0-9\s'-]{2,48}?)\s+(?:states that|is expressed as|is given by|is calculated as|is defined as|equation|formula)\s*$/i
      );
      if (labelColonMatch) {
        name = labelColonMatch[1].trim();
      } else if (statesMatch) {
        name = statesMatch[1].trim();
      } else if (lhs === 'F' && /ma/.test(rhs)) {
        name = "Newton's Second Law";
      } else if (/^E$/i.test(lhs) && /mc/.test(rhs)) {
        name = 'Mass-Energy Equivalence';
      } else if (lhs === 'KE' || lhs === 'K' || lhs === 'E_k') {
        name = 'Kinetic Energy';
      } else if (lhs === 'PE' || lhs === 'U' || lhs === 'E_p') {
        name = 'Potential Energy';
      } else if (lhs === 'PV') {
        name = 'Ideal Gas Law';
      } else if (lhs === 'pH') {
        name = 'pH Definition';
      } else if (lhs === 'ΔG') {
        name = 'Gibbs Free Energy';
      } else if (lhs === 'V' && /IR/.test(rhs)) {
        name = "Ohm's Law";
      } else if (!unit.sectionHeading) {
        name = `Equation (${lhs})`;
      }

      let rawUsage = text.replace(/\bwhere\s+.+$/i, '').trim();
      if (rawUsage.length < 18) {
        rawUsage = text;
      }
      rawUsage = stripBoilerplatePrefix(rawUsage);

      return {
        name,
        expressionOrStructure: expr,
        usage: attachPageCitation(rawUsage, unit.pageNumber),
        rawUsage,
        variables,
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score,
        sourceText: text,
        isChemicalReaction: false,
      };
    }
  }

  // Named quantitative or qualitative Principles, Laws, Theorems, Rules & Hypotheses
  const principleMatch = text.match(
    /^(?:The\s+)?([A-Z][A-Za-z0-9'’\s-]{2,48}?\b(?:Law|Principle|Theorem|Hypothesis|Rule|Postulate|Doctrine|Paradox|Trilemma|Lemma|Corollary|Axiom|Model|Effect))\s+(?:states|holds|establishes|proposes|asserts|predicts|dictates|requires|demonstrates|shows)\s+(?:that\s+)?(.{18,220}?)[.?!]?$/i
  );
  if (principleMatch) {
    const principleName = principleMatch[1].trim();
    const coreStatement = principleMatch[2].trim();
    const conciseCore =
      coreStatement.length > 90
        ? `${coreStatement.split(/[,;]\s+/)[0].trim()}`
        : coreStatement;
    return {
      name: principleName,
      expressionOrStructure: conciseCore.charAt(0).toUpperCase() + conciseCore.slice(1),
      usage: attachPageCitation(stripBoilerplatePrefix(text), unit.pageNumber),
      rawUsage: stripBoilerplatePrefix(text),
      variables: [],
      sectionHeading: unit.sectionHeading,
      pageNumber: unit.pageNumber,
      salience: unit.score,
      sourceText: text,
      isChemicalReaction: false,
    };
  }

  return null;
}

function isDummyExpletiveIt(text: string): boolean {
  return /^(?:It\s+(?:should|must|can|may|might|will|could|would)\s+be\s+(?:noted|emphasized|remembered|highlighted|understood|observed|acknowledged|recognized|seen)\b|It\s+(?:is|was|has\s+been)\s+(?:important|worth|essential|critical|clear|evident|apparent|possible|likely|unlikely|true|widely|generally|broadly|commonly|often|noted|acknowledged|recognized|understood|observed|shown|established|assumed|estimated)\b)/i.test(
    text.trim()
  );
}

function resolveTextWithAntecedent(unit: AnalyzedUnit): string {
  const text = unit.formattedText;
  if (!unit.antecedentSubject || isDummyExpletiveIt(text)) return text;
  const sub = unit.antecedentSubject.trim();
  if (!sub) return text;

  const isPluralSub = /s$/i.test(sub) && !/(?:sis|ss|us|is)$/i.test(sub);
  if (
    /^(?:It|This)\s+(?=(?:is|was|has|can|may|will|must|should|does|(?:(?:also|then|frequently|often|usually|typically|primarily|directly|subsequently|ultimately|further|nevertheless)\s+)?[a-z]+s\b))/i.test(
      text
    )
  ) {
    return text.replace(/^(?:It|This)\b/i, sub);
  }
  if (/^This\s+(?:process|mechanism|pathway|method|system|principle|reaction|effect|technique|phenomenon|structure|approach|concept|stage|phase)\b/i.test(text)) {
    return text.replace(
      /^This\s+(?:process|mechanism|pathway|method|system|principle|reaction|effect|technique|phenomenon|structure|approach|concept|stage|phase)\b/i,
      sub
    );
  }
  if (isPluralSub && /^(?:They|These)\s+/i.test(text)) {
    return text.replace(/^(?:They|These)\b/i, sub);
  }
  return text;
}

function extractDefinitionFromUnit(unit: AnalyzedUnit): ExtractedDefinition | null {
  const rawResolved = resolveTextWithAntecedent(unit);
  const text = rawResolved.replace(/\*\*([^*]{2,64})\*\*/g, '$1').trim();
  if (text.length < 22 || text.length > 620) return null;
  // Never extract table-flattened comparison prose ("Scope features Algorithms: ...; Heuristics: ...") as a dictionary definition
  if (/\sfeatures\s+[A-Z][^:]{1,40}:\s+[^;]{4,};\s*[A-Z][^:]{1,40}:/i.test(text)) {
    return null;
  }

  const colonMatch = text.match(/^([A-Za-z0-9ΔαβγλμθωΩ₀-₉⁰-⁹\s'()-]{2,52}):\s+(.{18,})$/);
  if (colonMatch) {
    const rawTerm = colonMatch[1].trim();
    const rawDef = colonMatch[2].trim();
    if (
      rawTerm.split(/\s+/).length <= 6 &&
      !/^(?:note|example|formula|equation|reaction|step\s*\d+|page\s*\d+|figure\s*\d+|table\s*\d+|section\s*\d+|chapter\s*\d+|case\s*\d+|warning|caution|tip|hint|important|remember|summary|recap)$/i.test(
        rawTerm
      ) &&
      !/\bfeatures\s+[A-Z]/i.test(rawTerm) &&
      !/^\s*[A-Za-z0-9]+\s*=/.test(rawDef) &&
      !/\s(?:->|→|=)\s/.test(rawDef)
    ) {
      const cleanTerm = rawTerm.replace(/^(?:the|an?)\s+/i, '');
      return {
        term: cleanTerm,
        definition: attachPageCitation(rawDef, unit.pageNumber),
        rawDefinition: rawDef,
        origin: 'source',
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score,
        sourceText: text,
      };
    }
  }

  // Dash / em-dash definition: "Term — definition text"
  const dashMatch = text.match(/^([A-Za-z0-9ΔαβγλμθωΩ₀-₉⁰-⁹\s'()-]{2,52})\s+[—–-]\s+(.{18,})$/);
  if (dashMatch) {
    const rawTerm = dashMatch[1].trim().replace(/^(?:the|an?)\s+/i, '');
    const rawDef = dashMatch[2].trim();
    if (
      rawTerm.split(/\s+/).length <= 6 &&
      !/^(?:note|example|step\s*\d+|page\s*\d+|figure\s*\d+|warning|summary|recap)/i.test(rawTerm) &&
      !/^[A-Z]{2,5}\s+\d{2,4}\b/i.test(rawTerm) &&
      !/table of contents/i.test(rawTerm) &&
      !/^(?:page\s+\d+|table\s+of\s+contents|slide\s+\d+|chapter\s+\d+)/i.test(rawDef)
    ) {
      return {
        term: rawTerm,
        definition: attachPageCitation(rawDef, unit.pageNumber),
        rawDefinition: rawDef,
        origin: 'source',
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score,
        sourceText: text,
      };
    }
  }

  // Parenthetical definition: "Chlorophyll (a green pigment that absorbs light energy) ..."
  const parenDefMatch = text.match(
    /\b([A-Z][A-Za-z0-9ΔαβγλμθωΩ₀-₉⁰-⁹'-]{2,34})\s+\(((?:a|an|the|also called)\s+[^()]{14,140})\)/i
  );
  if (parenDefMatch) {
    const rawTerm = parenDefMatch[1].trim();
    const rawDef = parenDefMatch[2].replace(/^also called\s+/i, '').trim();
    if (!/^(?:e\.g\.|i\.e\.|see|page|fig)/i.test(rawDef) && rawTerm.split(/\s+/).length <= 4) {
      const cleanDef = rawDef.charAt(0).toUpperCase() + rawDef.slice(1);
      return {
        term: rawTerm,
        definition: attachPageCitation(cleanDef, unit.pageNumber),
        rawDefinition: cleanDef,
        origin: 'source',
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score * 0.95,
        sourceText: text,
      };
    }
  }

  // Appositive phrase definition: "Term, a/an/the <description that/which...>, <predicate>"
  const appositiveMatch = text.match(
    /^([A-Z][A-Za-z0-9ΔαβγλμθωΩ₀-₉⁰-⁹'-]+(?:\s+[A-Za-z0-9ΔαβγλμθωΩ₀-₉⁰-⁹'-]+){0,3}),\s+((?:a|an|the)\s+(?:[a-z-]+\s+){1,14}(?:that|which|who|used|responsible|capable|found|secreted|produced)[^,]{6,95}),\s+(.{8,})$/i
  );
  if (appositiveMatch) {
    const rawTerm = appositiveMatch[1].trim();
    const rawDef = appositiveMatch[2].trim();
    if (rawTerm.length >= 3 && rawDef.length >= 16) {
      const cleanDef = rawDef.charAt(0).toUpperCase() + rawDef.slice(1);
      return {
        term: rawTerm,
        definition: attachPageCitation(cleanDef, unit.pageNumber),
        rawDefinition: cleanDef,
        origin: 'source',
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score * 0.96,
        sourceText: text,
      };
    }
  }

  const defMatch = text.match(
    /^([A-Za-z0-9ΔαβγλμθωΩ₀-₉⁰-⁹()'-]+(?:\s+[A-Za-z0-9ΔαβγλμθωΩ₀-₉⁰-⁹()'-]+){0,5})\s+(is defined as|are defined as|(?:is|are)\s+known as|(?:is|are)\s+called|refers to|means|denotes|represents|describes|consists of|is characterized by|occurs when|measures|is the process(?: of| by which)?|(?:is|are) (?:a|an|the)?\s*(?:[a-z-]+\s+){0,3}(?:process|pathway|reaction|mechanism|molecule|compound|substance|pigment|enzyme|catalysts?|hormone|protein|organelle|carrier|force|law|principle|measure|quantity|ratio|rate|property|state|system|bond|energy|unit|branch|study|theory|phenomenon|structure|device|method|movement|transfer|conversion|set|region|layer|fluid|gas|ion|acid|base|technique|algorithm|model|concept|framework|metric|rule|value|field|function|component|condition|disorder|syndrome|doctrine|policy|institution|circuit|cell|organ|bilayers?|macromolecules?|polymers?|monomers?|receptors?|transporters?|indicators?))\b\s*(.+)$/i
  );

  if (defMatch) {
    const rawTerm = defMatch[1].trim().replace(/^(?:the|an?)\s+/i, '');
    const connector = defMatch[2].trim();
    const rest = defMatch[3].trim();

    if (
      rawTerm.length >= 2 &&
      rawTerm.length <= 52 &&
      !/^(?:it|this|that|these|those|they|there|here|which|what|such|some|many|there\s+(?:is|are)|below\s+(?:is|are)|following\s+(?:is|are))$/i.test(
        rawTerm
      ) &&
      !/\b(?:there\s+(?:is|are)|several\s+core|many\s+(?:types|kinds))\b/i.test(rawTerm) &&
      !/\bfeatures\s+[A-Z]/i.test(rawTerm) &&
      rest.length >= 12
    ) {
      let cleanDef = '';
      if (/^(?:is defined as|are defined as|(?:is|are)\s+known as|(?:is|are)\s+called|refers to|means|denotes|represents|describes)$/i.test(connector)) {
        cleanDef = rest.replace(/^(?:the|a|an)\s+/i, (m) => m.charAt(0).toUpperCase() + m.slice(1));
        cleanDef = cleanDef.charAt(0).toUpperCase() + cleanDef.slice(1);
      } else if (/^occurs when$/i.test(connector)) {
        cleanDef = `Occurs when ${rest}`;
      } else if (/^consists of$/i.test(connector)) {
        cleanDef = `Consists of ${rest}`;
      } else if (/^is characterized by$/i.test(connector)) {
        cleanDef = `Characterized by ${rest}`;
      } else if (/^measures$/i.test(connector)) {
        cleanDef = `Measures ${rest}`;
      } else {
        const strippedVerb = connector.replace(/^(?:is|are)\s+(?:a(?:n)?\s+|the\s+)?/i, '');
        const combined = `${strippedVerb} ${rest}`.trim();
        cleanDef = combined.charAt(0).toUpperCase() + combined.slice(1);
      }

      return {
        term: rawTerm,
        definition: attachPageCitation(cleanDef, unit.pageNumber),
        rawDefinition: cleanDef,
        origin: 'source',
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score,
        sourceText: text,
      };
    }
  }

  // Doctrinal / conceptual humanities & legal pattern: "The doctrine/theory/concept of X holds/establishes/means ..."
  const doctrineDefMatch = text.match(
    /^(?:The\s+)?(?:doctrine|principle|theory|concept|rule|law|model)\s+of\s+([A-Za-z0-9\s'-]{2,48}?)\s+(?:holds|establishes|states|means|requires|signifies|asserts|provides)\s+(?:that\s+)?(.{16,})$/i
  );
  if (doctrineDefMatch) {
    const rawTerm = doctrineDefMatch[1].trim();
    const rawDef = doctrineDefMatch[2].trim();
    const cleanDef = rawDef.charAt(0).toUpperCase() + rawDef.slice(1);
    return {
      term: rawTerm,
      definition: attachPageCitation(cleanDef, unit.pageNumber),
      rawDefinition: cleanDef,
      origin: 'source',
      sectionHeading: unit.sectionHeading,
      pageNumber: unit.pageNumber,
      salience: unit.score * 0.94,
      sourceText: text,
    };
  }

  return null;
}

function extractDistinctionFromUnit(unit: AnalyzedUnit): ExtractedDistinction | null {
  const text = resolveTextWithAntecedent(unit);
  if (text.length < 26) return null;

  const hasContrast =
    /\b(whereas|in contrast|unlike|differs from|difference between|compared (?:to|with)|on the other hand|as opposed to|by contrast|conversely|rather than|versus|\bvs\.?\b)\b/i.test(
      text
    ) ||
    /^(?:While|Whereas)\s+[A-Za-z0-9\s'-]{3,45}\s+(?:is|are|uses|occurs|produces|relies|favors|operates|requires|increases|decreases|proceeds|releases)\b[^.]{4,95},\s+[A-Za-z0-9\s'-]{3,45}\s+(?:is|are|uses|occurs|produces|relies|favors|operates|requires|increases|decreases|proceeds|releases)\b/i.test(
      text
    );
  if (!hasContrast) return null;

  const trimContrastSubject = (raw: string): string =>
    raw
      .replace(/^(?:the|an?)\s+/i, '')
      .replace(/\s+(?:that|which|who|where|like|such\s+as)\s+.+$/i, '')
      .trim()
      .replace(/^(.)/, (c) => c.toUpperCase());

  let pairTitle = unit.sectionHeading ? `${unit.sectionHeading} Distinction` : 'Key Distinction';
  let subjectA: string | null = null;
  let subjectB: string | null = null;

  const diffBetween = text.match(
    /difference between\s+([A-Za-z0-9\s'-]{2,34}?)\s+and\s+([A-Za-z0-9\s'-]{2,34}?)(?=\s+(?:is|are|lies|involves)|[,.;])/i
  );
  const unlikeMatch = text.match(
    /^(?:Unlike|In contrast (?:to|with)|Compared (?:with|to)|As opposed to)\s+(?:the\s+)?([A-Za-z0-9\s'-]{2,52}?)(?:\s+(?:that|which|like|such\s+as)\s+[^,]{3,60})?,\s+(?:the\s+)?([A-Za-z0-9\s'-]{2,36}?)\s+(?:is|are|has|have|uses|occurs|produces|transfers|takes|relies|pumps|moves|operates|executes|maintains|releases|requires|favors|prioritizes|lowers|increases|reduces|raises|alters?|suppresses|promotes|stimulates|activates|inhibits|triggers|differs|acts)/i
  );
  const whereasMatch = text.match(
    /^([A-Z][A-Za-z0-9\s'-]{1,34}?)\s+(?:is|are|occurs|uses|involves|produces|has|have|relies|favors|operates|moves|manages|proceeds|provides|guarantees|maintains|supports|enables|requires|lacks|stores|exhibits|achieves|delivers|yields|does\s+(?:not\s+)?[a-z]+)\b[^;,.]{3,95},?\s+(?:whereas|while)\s+(?:the\s+)?([A-Za-z0-9\s'-]{2,34}?)\s+(?:is|are|occurs|uses|involves|produces|has|have|relies|favors|operates|moves|passively|proceeds|provides|guarantees|maintains|supports|enables|requires|lacks|stores|exhibits|achieves|delivers|yields|does\s+(?:not\s+)?[a-z]+)/i
  );
  const differsMatch = text.match(
    /^([A-Z][A-Za-z0-9\s'-]{2,34}?)\s+differs from\s+(?:the\s+)?([A-Za-z0-9\s'-]{2,34}?)(?=\s+(?:in|by|because|since)|[,.;])/i
  );
  const whileMatch = text.match(
    /^(?:While|Whereas)\s+(?:the\s+)?([A-Za-z0-9\s'-]{2,36}?)\s+(?:is|are|uses|occurs|produces|relies|favors|operates|requires|increases|decreases|proceeds|releases)\b[^,.]{3,85},\s+(?:the\s+)?([A-Za-z0-9\s'-]{2,36}?)\s+(?:is|are|uses|occurs|produces|relies|favors|operates|requires|increases|decreases|proceeds|releases)/i
  );

  if (diffBetween) {
    subjectA = trimContrastSubject(diffBetween[1]);
    subjectB = trimContrastSubject(diffBetween[2]);
    pairTitle = `${subjectA} vs. ${subjectB}`;
  } else if (unlikeMatch) {
    subjectA = trimContrastSubject(unlikeMatch[2]);
    subjectB = trimContrastSubject(unlikeMatch[1]);
    pairTitle = `${subjectA} vs. ${subjectB}`;
  } else if (whereasMatch) {
    subjectA = trimContrastSubject(whereasMatch[1]);
    subjectB = trimContrastSubject(whereasMatch[2]);
    pairTitle = `${subjectA} vs. ${subjectB}`;
  } else if (differsMatch) {
    subjectA = trimContrastSubject(differsMatch[1]);
    subjectB = trimContrastSubject(differsMatch[2]);
    pairTitle = `${subjectA} vs. ${subjectB}`;
  } else if (whileMatch) {
    subjectA = trimContrastSubject(whileMatch[1]);
    subjectB = trimContrastSubject(whileMatch[2]);
    pairTitle = `${subjectA} vs. ${subjectB}`;
  }

  const rawComparison = stripBoilerplatePrefix(text);
  return {
    pairTitle: formatScientificText(pairTitle),
    subjectA: subjectA ? formatScientificText(subjectA) : null,
    subjectB: subjectB ? formatScientificText(subjectB) : null,
    comparison: attachPageCitation(rawComparison, unit.pageNumber),
    rawComparison,
    sectionHeading: unit.sectionHeading,
    pageNumber: unit.pageNumber,
    salience: unit.score,
    sourceText: text,
  };
}

function isProcessOrMechanismUnit(unit: AnalyzedUnit): boolean {
  const text = unit.formattedText;
  const heading = (unit.sectionHeading || '').toLowerCase();
  const subheading = (unit.subheading || '').toLowerCase();

  if (
    unit.isStep ||
    /\b(process|mechanism|pathway|cycle|stages?|phases?|steps?|cascade|synthesis|glycolysis|phosphorylation|dna\s+replication|transcription|(?:protein|rna|mrna|ribosom\w+|genetic)\s+translation|workflow|procedure|protocol|signaling|feedback\s+loop|election|methodology|lifecycle|development\s+cycle|problem[- ]solving\s+process)\b/i.test(
      `${heading} ${subheading}`
    )
  ) {
    return true;
  }

  return (
    /^(?:first|initially|second|third|fourth|next|then|subsequently|meanwhile|thereafter|ultimately|finally|in the (?:first|second|next|final)\s+(?:stage|step|phase))\b/i.test(
      text
    ) ||
    /\b(?:stage\s+\d+|phase\s+\d+|step\s+\d+|splits\s+.+?\s+into|converts\s+.+?\s+into|transforms\s+.+?\s+into|breaks down\s+.+?\s+into|catalyzes|synthesizes|transports|pumps|triggers|activates|phosphorylates|oxidizes|transitions\s+into|followed\s+by)\b/i.test(
      text
    )
  );
}

function extractCauseEffectFromUnit(unit: AnalyzedUnit): ExtractedCauseEffect | null {
  const text = stripBoilerplatePrefix(resolveTextWithAntecedent(unit));
  if (text.length < 28 || text.length > 320) return null;

  const forwardMatch = text.match(
    /^(.{12,145}?)\s+(causes|leads to|results in|triggers|produces|generates|drives|enables|prevents|lowers|increases|decreases|reduces|induces|promotes|inhibits|accelerates|suppresses)\s+(.{10,155}?)[.?!]?$/i
  );
  if (forwardMatch) {
    const cause = forwardMatch[1].trim();
    const verb = forwardMatch[2].trim().toLowerCase();
    const effect = `${verb} ${forwardMatch[3].trim()}`.replace(/\s+/g, ' ');
    const isMultiSentenceSplit = /[.?!]\s+[A-Z]/.test(cause);
    const isImperativeStepLead =
      /^(?:identify|define|explore|select|implement|test|evaluate|list|compare|calculate|verify|check|consider|note)\s+(?:the|a|an|all|each)\b/i.test(
        cause
      );
    if (
      !isMultiSentenceSplit &&
      !isImperativeStepLead &&
      !/^(?:it|this|that|they|which)$/i.test(cause)
    ) {
      return {
        cause,
        effect,
        relationshipText: text,
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score,
      };
    }
  }

  const becauseMatch = text.match(/^(.{15,155}?)\s+(?:because|since)\s+(.{12,155}?)[.?!]?$/i);
  if (becauseMatch) {
    return {
      cause: becauseMatch[2].trim(),
      effect: becauseMatch[1].trim(),
      relationshipText: text,
      sectionHeading: unit.sectionHeading,
      pageNumber: unit.pageNumber,
      salience: unit.score,
    };
  }

  const dueToMatch = text.match(/^(?:Due to|As a result of)\s+([^,]{10,110}),\s+(.{14,165}?)[.?!]?$/i);
  if (dueToMatch) {
    return {
      cause: dueToMatch[1].trim(),
      effect: dueToMatch[2].trim(),
      relationshipText: text,
      sectionHeading: unit.sectionHeading,
      pageNumber: unit.pageNumber,
      salience: unit.score,
    };
  }

  const whenIfMatch = text.match(
    /^(?:When|Whenever|If)\s+([^,]{12,135}),\s+(.{14,175}?)[.?!]?$/i
  );
  if (
    whenIfMatch &&
    /\b(?:increases?|decreases?|rises?|falls?|drops?|triggers?|causes?|leads?\s+to|produces?|reduces?|inhibits?|stimulates?|activates?|accelerates?|suppresses?|prevents?|results?\s+in)\b/i.test(
      text
    )
  ) {
    return {
      cause: whenIfMatch[1].trim(),
      effect: whenIfMatch[2].trim(),
      relationshipText: text,
      sectionHeading: unit.sectionHeading,
      pageNumber: unit.pageNumber,
      salience: unit.score,
    };
  }

  return null;
}

function cleanMemberLabel(raw: string): string {
  return raw
    .replace(/^(?:such as|including|namely|e\.g\.|for example|firstly|secondly|thirdly|\d+[.)]|[-*])\s+/i, '')
    .replace(/[.?!:;]+$/, '')
    .trim();
}

function splitMemberList(rawList: string): string[] {
  return rawList
    .split(/,\s*(?:and\s+|or\s+)?|\s+and\s+|\s*;\s*/i)
    .map((m) => cleanMemberLabel(m))
    .filter((m) => m.length >= 2 && m.length <= 58 && !/^(?:etc|and so on|others|more)$/i.test(m));
}

function extractClassificationFromUnit(unit: AnalyzedUnit): ExtractedClassification | null {
  let text = stripBoilerplatePrefix(unit.formattedText);
  if (text.length < 24 || text.length > 380) return null;

  // Strip optional leading label such as "Types of Memory Models: There are..." without stripping "There are two main types of X: ..."
  if (
    !/^(?:there\s+(?:are|is)\b|the\s+(?:\d+|two|three|four|five|six|seven)\s*(?:main|primary|major|basic|common|key)?\s*(?:types|classes|categories|forms|groups|kinds|subtypes|variants)\s+of\b)/i.test(
      text
    )
  ) {
    text = text
      .replace(/^[A-Z][A-Za-z0-9\s'-]{2,48}:\s+(?=(?:There|The|Two|Three|Four|Five|Six|Seven)\b)/i, '')
      .replace(/^(?:In|Under|Within|According to|From|Across|Throughout)\s+[A-Za-z0-9\s,'-]{3,65},\s+/i, '')
      .trim();
  }

  const qualifierPhrase = `(?:\\s+(?:based on|according to|depending on|by|with respect to|in terms of)\\s+[A-Za-z0-9\\s,'-]{3,55})?`;

  const patterns: Array<{ regex: RegExp; categoryIdx: number; membersIdx: number }> = [
    // "There are two main types of problems: well-defined problems and ill-defined problems."
    {
      regex: new RegExp(
        `^(?:there\\s+(?:are|is)\\s+(?:several|many|\\d+|two|three|four|five|six|seven|eight)?\\s*(?:main|primary|major|basic|common|key|distinct|fundamental|core)?\\s*(?:types|kinds|categories|classes|forms|groups|levels|models|approaches|methods|subtypes|variants|branches|elements|pillars|mechanisms|instruments|tools|factors|causes|principles|stages)\\s+of\\s+)([A-Za-z0-9\\s'-]{3,54}?)${qualifierPhrase}(?:\\s*:\\s*|\\s+(?:which\\s+are|namely|including|are)\\s+)(.{8,260}?)[.?!]?$`,
        'i'
      ),
      categoryIdx: 1,
      membersIdx: 2,
    },
    // "There are three cloud deployment models: public cloud, private cloud, and hybrid cloud."
    {
      regex: new RegExp(
        `^(?:there\\s+(?:are|is)\\s+(?:several|many|\\d+|two|three|four|five|six|seven|eight)\\s+(?:main|primary|major|basic|common|key|distinct|fundamental|core)?\\s*)([A-Za-z0-9\\s'-]{3,54}?\\s+(?:types|kinds|categories|classes|forms|groups|levels|models|approaches|methods|subtypes|variants|branches|elements|pillars|mechanisms|instruments|tools|factors|principles|stages|architectures|structures|frameworks|layers|patterns|styles|strategies))${qualifierPhrase}(?:\\s*:\\s*|\\s+(?:which\\s+are|namely|including|are)\\s+)(.{8,260}?)[.?!]?$`,
        'i'
      ),
      categoryIdx: 1,
      membersIdx: 2,
    },
    // "The two primary categories of memory are short-term memory and long-term memory."
    {
      regex:
        /^(?:the\s+)?(?:\d+|two|three|four|five|six|seven|eight)?\s*(?:main|primary|major|basic|common|key|fundamental|core)?\s*(?:types|classes|categories|forms|groups|kinds|subtypes|variants|branches|elements|pillars|mechanisms|instruments|tools|factors|principles)\s+of\s+([A-Za-z0-9\s'-]{3,54}?)\s+(?:include|are|consist of|comprise|encompass|involve)\s+(.{8,260}?)[.?!]?$/i,
      categoryIdx: 1,
      membersIdx: 2,
    },
    // "Synapses are divided into two fundamental types based on transmission mechanism: Chemical Synapses and Electrical Synapses"
    {
      regex: new RegExp(
        `^([A-Za-z0-9\\s'-]{3,54}?)\\s+(?:(?:is|are|can be)\\s+(?:broadly\\s+|commonly\\s+|generally\\s+)?(?:classified|divided|grouped|categorized|split|partitioned|organized|structured)|fall(?:s)?)\\s+into\\s+(?:(?:\\d+|two|three|four|five|six|seven|eight)\\s+(?:main\\s+|primary\\s+|major\\s+|distinct\\s+|fundamental\\s+|broad\\s+|basic\\s+)?(?:types|classes|categories|classifications|forms|groups|branches|tiers|elements|levels|models|paradigms|domains)${qualifierPhrase}\\s*(?::|—|–|,?\\s+namely)\\s*)?(.{8,260}?)[.?!]?$`,
        'i'
      ),
      categoryIdx: 1,
      membersIdx: 2,
    },
    // "Monetary policy operates through / relies on / comprises three primary instruments: A, B, and C"
    {
      regex: new RegExp(
        `^([A-Za-z0-9\\s'-]{3,54}?)\\s+(?:operates?\\s+(?:through|via)|relies?\\s+on|employs?|uses?|deploys?|comprises?|consists?\\s+of|rests?\\s+on|requires?)\\s+(?:\\d+|two|three|four|five|six|seven|eight)\\s+(?:main|primary|major|key|core|fundamental|distinct)?\\s*(?:types|classes|categories|elements|pillars|mechanisms|instruments|tools|factors|principles|methods|approaches|branches|components)${qualifierPhrase}\\s*(?::|—|–|,?\\s+namely)\\s*(.{8,260}?)[.?!]?$`,
        'i'
      ),
      categoryIdx: 1,
      membersIdx: 2,
    },
    // "Modern democratic governance divides sovereign state power into three primary branches: A, B, and C."
    {
      regex: new RegExp(
        `^([A-Za-z0-9\\s'-]{3,54}?)\\s+(?:divides?|splits?|partitions?|separates?|classifies?|groups?|categorizes?|breaks?\\s+down)\\s+(?:[A-Za-z0-9\\s'-]{2,44}?\\s+)?into\\s+(?:\\d+|two|three|four|five|six|seven|eight)\\s+(?:main|primary|major|key|core|fundamental|distinct)?\\s*(?:types|classes|categories|forms|groups|branches|tiers|elements|levels|pillars|phases|stages|components|mechanisms)${qualifierPhrase}\\s*(?::|—|–|,?\\s+namely)\\s*(.{8,260}?)[.?!]?$`,
        'i'
      ),
      categoryIdx: 1,
      membersIdx: 2,
    },
  ];

  for (const pat of patterns) {
    const match = text.match(pat.regex);
    if (!match) continue;
    const category = match[pat.categoryIdx].trim();
    const members = splitMemberList(match[pat.membersIdx]).map((m) =>
      m.charAt(0).toUpperCase() + m.slice(1)
    );
    if (members.length >= 2) {
      return {
        category,
        members,
        statement: text,
        overviewStatement: attachPageCitation(text, unit.pageNumber),
        types: [],
        sourceFingerprints: [unit.fingerprint],
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score,
      };
    }
  }

  return null;
}

function isCharacteristicUnit(unit: AnalyzedUnit): boolean {
  const text = unit.formattedText;
  const heading = (unit.sectionHeading || unit.subheading || '').toLowerCase();
  if (/\b(?:characteristics?|properties|features|attributes|traits|advantages?|disadvantages?|limitations?|drawbacks?|strengths?|weaknesses?|pros?\s+and\s+cons?)\b/i.test(heading)) {
    return true;
  }
  return /\b(?:characteristics?\s+(?:of|include)|characterized\s+by|key\s+features?\s+(?:of|include)|properties\s+(?:of|include)|typically\s+(?:exhibits?|displays?|possesses?|has|have)|distinctive\s+feature|essential\s+property|(?:major|key|main|primary)?\s*advantages?\s+(?:of|include|is|are)|(?:major|key|main|primary)?\s*disadvantages?\s+(?:of|include|is|are)|drawbacks?\s+(?:of|include|is|are)|limitations?\s+(?:of|include|is|are)|strengths?\s+(?:of|include)|weaknesses?\s+(?:of|include)|benefits?\s+of)\b/i.test(
    text
  );
}

function buildDetailedClassifications(
  units: AnalyzedUnit[],
  distinctions: ExtractedDistinction[]
): ExtractedClassification[] {
  const classifications: ExtractedClassification[] = [];
  const seenCategories = new Set<string>();

  // 1. Seed from explicit inline classification intro sentences
  const unitClassSeeds: Array<{ cls: ExtractedClassification; seedOrder: number }> = [];
  for (const u of units) {
    const cls = extractClassificationFromUnit(u);
    if (!cls) continue;
    const key = cls.category.toLowerCase();
    if (seenCategories.has(key)) continue;
    seenCategories.add(key);
    unitClassSeeds.push({ cls, seedOrder: u.orderIndex });
  }

  // 1b. Detect intro sentences ending in ":" followed by separate bullet / colon-labeled child member items
  for (let i = 0; i < units.length; i++) {
    const intro = units[i];
    const introClean = stripBoilerplatePrefix(intro.formattedText);
    const colonLeadMatch = introClean.match(
      /^(?:there\s+(?:are|is)\s+(?:several|many|\d+|two|three|four|five|six|seven|eight)?\s*(?:[A-Za-z-]+\s+){0,2}(?:types|kinds|categories|classifications|classes|forms|groups|subtypes|variants|models|architectures|paradigms|approaches|methods|strategies|frameworks|patterns)\s+of\s+([A-Za-z0-9\s'-]{3,48})|([A-Z][A-Za-z0-9\s'-]{3,48})\s+(?:consists?\s+of|comprises?|divides?\s+into|(?:is|are)\s+(?:broadly\s+|commonly\s+|generally\s+)?(?:classified|divided|grouped|categorized|organized)\s+into)\s+(?:several|many|\d+|two|three|four|five|six|seven|eight)?\s*(?:[A-Za-z-]+\s+){0,3}(?:types|kinds|categories|classifications|classes|forms|groups|models|architectures|paradigms|approaches|methods|strategies|frameworks|patterns))\s*:\s*$/i
    );
    if (!colonLeadMatch) continue;
    const catName = (colonLeadMatch[1] || colonLeadMatch[2] || '').trim();
    if (!catName || seenCategories.has(catName.toLowerCase())) continue;

    const memberNames: string[] = [];
    const seenM = new Set<string>();
    const childFps: string[] = [intro.fingerprint];

    for (let j = i + 1; j < Math.min(units.length, i + 10); j++) {
      const child = units[j];
      if (intro.sectionHeading && child.sectionHeading && child.sectionHeading !== intro.sectionHeading) {
        break;
      }
      const rawChild = (child.text || child.formattedText).trim();
      const isNumberedOrBulleted =
        child.isBullet || /^(?:\d+[.)]\s+|[-*•]\s+)/.test(rawChild);
      if (!isNumberedOrBulleted && !/^[A-Z][A-Za-z0-9\s'()-]{2,48}\s*(?::|—|–)\s+\S/.test(child.formattedText)) {
        if (memberNames.length >= 2) break;
        continue;
      }
      const cleanChild = child.formattedText.replace(/^(?:\d+[.)]\s+|[-*•]\s+)/, '').trim();
      const itemLead = cleanChild.match(
        /^([A-Z][A-Za-z0-9\s'()-]{2,48}?)(?:\s*:\s*|\s+[—–]\s+)(.{10,})$/
      );
      if (itemLead && itemLead[1].split(/\s+/).length <= 6) {
        const mName = itemLead[1].trim();
        if (!seenM.has(mName.toLowerCase())) {
          seenM.add(mName.toLowerCase());
          memberNames.push(mName);
          childFps.push(child.fingerprint);
        }
      } else if (isNumberedOrBulleted) {
        // Extract subject noun phrase before main finite verb (e.g., "Public cloud platforms provide ..." -> "Public cloud platforms")
        const subjectMatch = cleanChild.match(
          /^([A-Z][A-Za-z0-9\s'-]{2,42}?)\s+(?:is|are|was|were|provides?|delivers?|bridges?|shares?|offers?|enables?|uses?|employs?|operates?|focuses?|involves?|requires?|consists?|represents?|allows?|supports?|creates?|handles?|processes?)\b/
        );
        const shortLead = (subjectMatch ? subjectMatch[1] : cleanChild.split(/[,.;—:]/)[0]).trim();
        if (
          shortLead.length >= 3 &&
          shortLead.length <= 44 &&
          shortLead.split(/\s+/).length <= 5 &&
          !seenM.has(shortLead.toLowerCase())
        ) {
          seenM.add(shortLead.toLowerCase());
          memberNames.push(shortLead);
          childFps.push(child.fingerprint);
        }
      }
    }

    if (memberNames.length >= 2) {
      seenCategories.add(catName.toLowerCase());
      const statement = `${introClean} ${memberNames.join(', ')}.`;
      unitClassSeeds.push({
        cls: {
          category: catName,
          members: memberNames,
          statement,
          overviewStatement: attachPageCitation(statement, intro.pageNumber),
          types: [],
          sourceFingerprints: childFps,
          sectionHeading: intro.sectionHeading,
          pageNumber: intro.pageNumber,
          salience: intro.score,
        },
        seedOrder: intro.orderIndex,
      });
    }
  }

  // 2. Detect heading-based classifications ("Types of X" / "Categories of Y") with numbered/headed child items
  const headingGroups = new Map<string, AnalyzedUnit[]>();
  for (const u of units) {
    const h = u.sectionHeading || '';
    if (!h) continue;
    const arr = headingGroups.get(h) || [];
    arr.push(u);
    headingGroups.set(h, arr);
  }

  for (const [heading, secUnits] of headingGroups.entries()) {
    const typeHeadingMatch = heading.match(
      /^(?:types|categories|classes|forms|kinds|subtypes|classification)\s+of\s+(.{3,48})$/i
    );
    if (!typeHeadingMatch) continue;
    const catName = typeHeadingMatch[1].trim();
    if (seenCategories.has(catName.toLowerCase())) continue;

    // Look for subheadings or colon-led items under this heading
    const memberNames: string[] = [];
    const seenM = new Set<string>();
    for (const su of secUnits) {
      if (su.subheading && !seenM.has(su.subheading.toLowerCase())) {
        seenM.add(su.subheading.toLowerCase());
        memberNames.push(su.subheading);
      } else {
        const itemLead = su.formattedText.match(/^([A-Z][A-Za-z0-9\s'()-]{2,46})(?::|\s+—)\s+.{15,}$/);
        if (
          itemLead &&
          !/^(?:note|example|formula|characteristic|summary)$/i.test(itemLead[1].trim()) &&
          !seenM.has(itemLead[1].trim().toLowerCase())
        ) {
          seenM.add(itemLead[1].trim().toLowerCase());
          memberNames.push(itemLead[1].trim());
        }
      }
    }

    if (memberNames.length >= 2) {
      seenCategories.add(catName.toLowerCase());
      const firstPage = secUnits[0]?.pageNumber ?? null;
      const overviewStatement = attachPageCitation(
        `${catName.charAt(0).toUpperCase() + catName.slice(1)} is organized into ${memberNames.length} categories in this section: ${memberNames.join(', ')}.`,
        firstPage
      );
      unitClassSeeds.push({
        cls: {
          category: catName,
          members: memberNames,
          statement: overviewStatement,
          overviewStatement,
          types: [],
          sourceFingerprints: [],
          sectionHeading: heading,
          pageNumber: firstPage,
          salience: secUnits.reduce((s, x) => s + x.score, 0) / secUnits.length,
        },
        seedOrder: secUnits[0].orderIndex - 1,
      });
    }
  }

  // 3. Attach separate explanations, characteristics, examples, and comparisons per type across the FULL document
  for (const { cls, seedOrder } of unitClassSeeds) {
    const scopeUnits = units.filter((u) => u.orderIndex !== seedOrder);

    const types: ExtractedClassificationType[] = [];

    for (const member of cls.members) {
      const memberLower = member.toLowerCase();
      const parenAcronymMatch = member.match(/\(([A-Za-z0-9-]{2,12})\)/);
      const parenAcronym = parenAcronymMatch ? parenAcronymMatch[1].toLowerCase() : null;
      const memberNoParen = memberLower.replace(/\([^)]*\)/g, '').trim();
      const memberNorm = (memberNoParen || memberLower).replace(/^(?:the|a|an)\s+/i, '').trim();
      const memberCoreWords = memberNorm
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !ACADEMIC_STOP_WORDS.has(w));
      const shortAlias =
        memberNorm.endsWith('s') && memberNorm.length > 4 ? memberNorm.slice(0, -1) : memberNorm;

      const normalizedOtherMembers = cls.members
        .filter((other) => other !== member)
        .map((other) =>
          other
            .toLowerCase()
            .replace(/\([^)]*\)/g, '')
            .replace(/^(?:the|a|an)\s+/i, '')
            .trim()
        )
        .filter(Boolean);

      const matchesMember = (u: AnalyzedUnit): boolean => {
        const txtLower = u.formattedText.toLowerCase();
        const startsWithOther = normalizedOtherMembers.some((om) =>
          new RegExp(`^(?:the\\s+)?${escapeRegExp(om)}\\b`, 'i').test(txtLower)
        );
        if (startsWithOther) return false;

        // Only treat multi-type comparison sentence as non-primary unless this member is explicitly its opening subject
        const isPureMultiContrast =
          /\b(whereas|differs from|difference between|compared (?:to|with)|versus|\bvs\.?\b)\b/i.test(
            u.formattedText
          ) &&
          !(memberNorm.length >= 2 && new RegExp(`^(?:the\\s+)?${escapeRegExp(memberNorm)}\\b`, 'i').test(txtLower));
        if (isPureMultiContrast) {
          return false;
        }

        const subLower = (u.subheading || '').toLowerCase();
        if (subLower) {
          const subRegex = new RegExp(`\\b${escapeRegExp(memberNorm)}\\b`, 'i');
          if (subRegex.test(subLower) || (parenAcronym && new RegExp(`\\b${escapeRegExp(parenAcronym)}\\b`, 'i').test(subLower))) {
            return true;
          }
          if (
            normalizedOtherMembers.some((om) => new RegExp(`\\b${escapeRegExp(om)}\\b`, 'i').test(subLower))
          ) {
            return false;
          }
        }

        // Guard against leaking unrelated chapters/topics via generic member substrings
        const sameSection =
          !cls.sectionHeading ||
          !u.sectionHeading ||
          u.sectionHeading.toLowerCase() === cls.sectionHeading.toLowerCase();
        const isExplicitColonOrSubjectLead =
          new RegExp(`^${escapeRegExp(member)}\\s*(?::|—|–)\\s*.{12,}$`, 'i').test(u.formattedText) ||
          (memberNorm.length >= 3 &&
            new RegExp(`^(?:the\\s+|an?\\s+)?${escapeRegExp(memberNorm)}\\s+(?:is|are|was|were|refers|means|consists|stores|uses|provides|represents)\\b`, 'i').test(txtLower));

        if (!sameSection && !isExplicitColonOrSubjectLead) {
          return false;
        }

        if (memberNorm.length >= 2 && new RegExp(`\\b${escapeRegExp(memberNorm)}\\b`, 'i').test(txtLower)) {
          return true;
        }
        if (parenAcronym && new RegExp(`\\b${escapeRegExp(parenAcronym)}\\b`, 'i').test(txtLower)) {
          return true;
        }
        if (shortAlias.length >= 5 && new RegExp(`\\b${escapeRegExp(shortAlias)}\\b`, 'i').test(txtLower)) {
          return true;
        }
        if (memberCoreWords.length >= 2) {
          return memberCoreWords.every((w) => new RegExp(`\\b${escapeRegExp(w)}\\b`, 'i').test(txtLower));
        }
        return false;
      };

      const colonPattern = new RegExp(`^${escapeRegExp(member)}\\s*(?::|—|–)\\s*(.{12,})$`, 'i');
      const subjectLeadPattern = new RegExp(`^(?:the\\s+|an?\\s+)?${escapeRegExp(memberNorm)}\\b`, 'i');
      const matchingUnits = scopeUnits
        .filter((u) => !cls.sourceFingerprints.includes(u.fingerprint) && matchesMember(u))
        .sort((a, b) => {
          const rank = (u: AnalyzedUnit) => {
            if (colonPattern.test(u.formattedText)) return 0;
            if (u.subheading && new RegExp(`\\b${escapeRegExp(memberNorm)}\\b`, 'i').test(u.subheading)) return 1;
            if (subjectLeadPattern.test(u.formattedText)) return 2;
            if (cls.sectionHeading && u.sectionHeading === cls.sectionHeading) return 3;
            return 4;
          };
          const ra = rank(a);
          const rb = rank(b);
          if (ra !== rb) return ra - rb;
          return a.orderIndex - b.orderIndex;
        });

      // Separate characteristics & examples vs primary explanation sentences (keep full rich details)
      const explSentences: string[] = [];
      const charList: string[] = [];
      const exList: string[] = [];
      let typePage: number | null = null;

      for (const mu of matchingUnits) {
        if (typePage === null && mu.pageNumber !== null) typePage = mu.pageNumber;
        cls.sourceFingerprints.push(mu.fingerprint);
        const colonBodyMatch = mu.formattedText.match(colonPattern);
        const bodyText = colonBodyMatch ? colonBodyMatch[1].trim() : stripBoilerplatePrefix(mu.formattedText);
        const cleanSent = attachPageCitation(bodyText, mu.pageNumber);

        if (colonBodyMatch) {
          if (explSentences.length < 6) explSentences.push(cleanSent);
        } else if (/\b(for example|for instance|e\.g\.|such as|illustrated by|to illustrate)\b/i.test(mu.formattedText)) {
          if (exList.length < 3) exList.push(cleanSent);
          else if (explSentences.length < 6) explSentences.push(cleanSent);
        } else if (isCharacteristicUnit(mu)) {
          if (charList.length < 4) charList.push(cleanSent);
        } else {
          if (explSentences.length < 6) explSentences.push(cleanSent);
          else if (charList.length < 4) charList.push(cleanSent);
        }
      }

      const explanation =
        explSentences.length > 0
          ? explSentences.join(' ')
          : charList.length > 0
            ? charList.shift()!
            : 'Named in the source document without a separate detailed explanation.';

      types.push({
        name: member,
        explanation,
        characteristics: charList,
        examples: exList,
        pageNumber: typePage ?? cls.pageNumber,
      });
    }

    // Check for grounded source comparison covering >= 2 types in this classification
    let comparisonNote: string | undefined;
    for (const dist of distinctions) {
      const distLower = dist.comparison.toLowerCase();
      const matchedCount = cls.members.filter((m) =>
        distLower.includes(m.toLowerCase().replace(/\([^)]*\)/g, '').replace(/^(?:the|a|an)\s+/i, '').trim())
      ).length;
      if (matchedCount >= 2 || (cls.sectionHeading && dist.sectionHeading === cls.sectionHeading)) {
        comparisonNote = dist.comparison;
        cls.sourceFingerprints.push(normalizedFingerprint(dist.sourceText));
        break;
      }
    }

    classifications.push({
      ...cls,
      types,
      ...(comparisonNote ? { comparisonNote } : {}),
    });
  }

  return classifications;
}

function extractStructureFunctionFromUnit(
  unit: AnalyzedUnit
): ExtractedStructureFunction | null {
  const text = stripBoilerplatePrefix(resolveTextWithAntecedent(unit));
  if (text.length < 25 || text.length > 290) return null;
  if (/^[→⇌]|=\s*\S/.test(text)) return null;

  const m = text.match(
    /^(?:In\s+[^,]{3,38},\s+)?(?:the\s+)?([A-Z][A-Za-z0-9₀-₉()'/-]*(?:\s+[A-Za-z0-9₀-₉()'/-]+){0,4})\s+(produces?|synthesizes?|catalyzes?|converts?|breaks?\s+down|translates?|captures?|absorbs?|stores?|regulates?|transports?|pumps?|lowers?|degrades?|modif(?:ies|y)|acts?\s+as|releases?|generates?|carr(?:ies|y)|protects?|oxidizes?|reduces?|phosphorylates?|splits?|attaches?|enforces?|maintains?|coordinates?)\s+(.{10,185}?)[.?!]?$/i
  );
  if (!m) return null;

  const rawEntity = m[1].trim().replace(/^(?:the|an?)\s+/i, '');
  if (
    rawEntity.length < 2 ||
    rawEntity.length > 48 ||
    /^(?:it|this|that|they|these|those|which|what|first|next|then|finally|however|unlike)$/i.test(
      rawEntity
    )
  ) {
    return null;
  }

  const verb = m[2].trim();
  const rest = m[3].trim();
  const roleOrFunction = `${verb.charAt(0).toUpperCase() + verb.slice(1)} ${rest}`;

  return {
    entity: rawEntity,
    verb,
    roleOrFunction,
    statement: text,
    sectionHeading: unit.sectionHeading,
    pageNumber: unit.pageNumber,
    salience: unit.score,
  };
}

function extractExampleFromUnit(unit: AnalyzedUnit): ExtractedExample | null {
  const text = resolveTextWithAntecedent(unit);
  if (text.length < 25) return null;

  const hasExampleCue =
    /\b(for example|for instance|e\.g\.|such as|applied in|application of|used in|real-world example|demonstrated by|exemplified by|to illustrate|an illustration of|in practice,?|clinically,?|a classic case|evaluates?\s+to|yields?\s+\d)\b/i.test(
      text
    ) || /^(?:Consider|Example\s*:?)\s+[A-Za-z0-9]/i.test(text);
  if (!hasExampleCue) return null;

  let title = unit.subheading || unit.sectionHeading || 'Application & Example';
  const subjectMatch = text.match(
    /^([A-Z][A-Za-z0-9\s'-]{2,36}?)\s+(?:such as|are used in|is used in|is applied in|demonstrates|illustrates)/i
  );
  if (subjectMatch && subjectMatch[1].split(/\s+/).length <= 5) {
    title = subjectMatch[1].trim();
  }

  return {
    title: formatScientificText(title),
    example: attachPageCitation(stripBoilerplatePrefix(text), unit.pageNumber),
    origin: 'source',
    sectionHeading: unit.sectionHeading,
    pageNumber: unit.pageNumber,
    salience: unit.score,
  };
}

function extractProgrammingConceptFromUnit(unit: AnalyzedUnit): ExtractedProgrammingConcept | null {
  const text = stripBoilerplatePrefix(resolveTextWithAntecedent(unit));
  if (text.length < 18) return null;

  const hasOperatorCue =
    /(?:\/\/|\*\*|==|!=|<=|>=|%\s*(?:operator|modulo|returns|remainder)|\b(?:floor\s+division|modulo|exponentiation|comparison\s+operator|arithmetic\s+operator|logical\s+operator|relational\s+operator|assignment\s+operator|boolean\s+operator)\b)/i.test(
      text
    );
  const hasPseudocodeOrControlCue =
    /\b(?:pseudocode|flowchart|decision\s+table|decision\s+tree|if[- ]else|elif|while\s+loop|for\s+loop|conditional\s+branching|iteration|looping\s+construct)\b/i.test(
      text
    );
  const hasBinaryDataCue =
    /\b(?:binary\s+(?:number|representation|system|digit|conversion|literal)|base-?2|hexadecimal|octal|convert\s+\d+\s+to\s+binary)\b/i.test(
      text
    ) || /\b[01]{4,}\b/.test(text);
  const hasPythonSyntaxCue =
    /\b(?:python|print\s*\(|input\s*\(|len\s*\(|range\s*\(|int\s*\(|float\s*\(|str\s*\()\b/i.test(text);

  if (!hasOperatorCue && !hasPseudocodeOrControlCue && !hasBinaryDataCue && !hasPythonSyntaxCue) {
    return null;
  }

  let kind: ExtractedProgrammingConcept['kind'] = 'syntax_example';
  if (hasOperatorCue) kind = 'operator';
  else if (hasPseudocodeOrControlCue) kind = /\bpseudocode\b/i.test(text) ? 'pseudocode' : 'control_flow';
  else if (hasBinaryDataCue) kind = 'data_representation';

  const colonLead = text.match(/^([A-Za-z0-9\s/*%=!<>&|^()_+-]{2,46}?)\s*(?::|—|–)\s+(.{10,})$/);
  let concept = colonLead ? colonLead[1].trim() : '';

  if (!concept) {
    if (/\bfloor\s+division\b/i.test(text) || text.includes('//')) {
      concept = 'Floor Division Operator (//)';
    } else if (/\bmodulo\b/i.test(text) && /\bexponentiation\b/i.test(text)) {
      concept = 'Modulo (%) and Exponentiation (**) Operators';
    } else if (/\bmodulo\b/i.test(text)) {
      concept = 'Modulo Operator (%)';
    } else if (/\bexponentiation\b/i.test(text) || text.includes('**')) {
      concept = 'Exponentiation Operator (**)';
    } else if (/\b(?:relational|comparison)\s+operators?\b/i.test(text) || /(?:==|!=|<=|>=)/.test(text)) {
      concept = 'Relational Comparison Operators (==, !=, <=, >=)';
    } else if (/\bwhile\s+loop\b/i.test(text) && /\bfor\s+loop\b/i.test(text)) {
      concept = 'Loop Control Flow (while and for Loops)';
    } else if (/\bwhile\s+loop\b/i.test(text)) {
      concept = 'While Loop Control Flow';
    } else if (/\bfor\s+loop\b/i.test(text)) {
      concept = 'For Loop Iteration';
    } else if (/\bflowchart\b/i.test(text)) {
      concept = 'Flowchart Design Representation';
    } else if (/\bpseudocode\b/i.test(text)) {
      concept = 'Pseudocode Design Notation';
    } else if (/\bdecision\s+table\b/i.test(text) || /\bdecision\s+tree\b/i.test(text)) {
      concept = 'Decision Tables and Decision Trees';
    } else if (hasBinaryDataCue) {
      concept = 'Binary Number Representation';
    } else {
      concept = unit.subheading || unit.sectionHeading || 'Programming Construct';
    }
  }

  const exprMatch = text.match(
    /(?:`([^`]{2,48})`|(\b[A-Za-z_0-9]+\s*(?:\/\/|\*\*|[%+\-*/=!<>&|]+)\s*[A-Za-z_0-9]+\b)|(\b(?:if|elif|else|for|while|print|input|def)\b[^.;]{2,48})|(\b[01]{4,}\b(?:\s+converts\s+to\s+(?:decimal\s+)?\d+)?))/i
  );
  const codeOrExpression = exprMatch
    ? (exprMatch[1] || exprMatch[2] || exprMatch[3] || exprMatch[4] || '').trim()
    : null;

  return {
    concept: formatScientificText(concept),
    kind,
    explanation: attachPageCitation(text, unit.pageNumber),
    codeOrExpression: codeOrExpression || null,
    sectionHeading: unit.sectionHeading,
    pageNumber: unit.pageNumber,
    salience: unit.score,
  };
}

function cleanAdvantageTopicName(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/^(?:using|the|a|an|designing\s+with|writing)\s+/i, '')
    .replace(/\s+(?:diagrams?|notations?|methods?|approaches?|techniques?)$/i, '')
    .replace(/[:.,;!?]+$/g, '')
    .trim();
  if (!cleaned || cleaned.length < 3 || cleaned.length > 52) return fallback;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function extractAdvantagesDisadvantagesFromUnit(unit: AnalyzedUnit): ExtractedAdvantageDisadvantage[] {
  const text = stripBoilerplatePrefix(resolveTextWithAntecedent(unit));
  if (text.length < 22) return [];

  const results: ExtractedAdvantageDisadvantage[] = [];
  const headingContext = unit.subheading || unit.sectionHeading || 'Design Concept';
  const advCueRx = /\b(?:advantages?|benefits?|strengths?|merits?|pros?)\b/i;
  const disCueRx = /\b(?:disadvantages?|limitations?|drawbacks?|weaknesses?|cons?|shortcomings?)\b/i;

  // Handle contrast clauses in a single sentence: "Advantages of X include ..., whereas/however disadvantages ..."
  const splitParts = text.split(/\b(?:whereas|while|however,?|on the other hand,?|conversely,?)\b/i);
  if (splitParts.length >= 2 && advCueRx.test(splitParts[0]) && disCueRx.test(splitParts.slice(1).join(' '))) {
    const advPart = splitParts[0].replace(/[,;:\s]+$/, '').trim();
    const disPart = splitParts.slice(1).join(' ').replace(/^[,;:\s]+/, '').trim();
    const advTopicM = advPart.match(/\b(?:advantages?|benefits?|strengths?)\s+of\s+([A-Za-z0-9\s'-]{3,48}?)(?=\s+(?:include|are|is|:|that)|[,.;]|$)/i);
    const topic = cleanAdvantageTopicName(advTopicM?.[1] || headingContext, headingContext);
    if (advPart.length >= 18) {
      results.push({
        topic: formatScientificText(topic),
        kind: 'advantage',
        statement: attachPageCitation(advPart.endsWith('.') ? advPart : `${advPart}.`, unit.pageNumber),
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score * 1.08,
        sourceText: unit.formattedText,
      });
    }
    if (disPart.length >= 18) {
      const disTopicM = disPart.match(/\b(?:disadvantages?|limitations?|drawbacks?|weaknesses?)\s+of\s+([A-Za-z0-9\s'-]{3,48}?)(?=\s+(?:include|are|is|:|that)|[,.;]|$)/i);
      const disTopic = disTopicM?.[1]
        ? cleanAdvantageTopicName(disTopicM[1], topic)
        : topic;
      results.push({
        topic: formatScientificText(disTopic),
        kind: 'disadvantage',
        statement: attachPageCitation(disPart.charAt(0).toUpperCase() + disPart.slice(1), unit.pageNumber),
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score * 1.08,
        sourceText: unit.formattedText,
      });
    }
    if (results.length > 0) return results;
  }

  const subHeadingLower = (unit.subheading || '').toLowerCase();
  const hasSubAdv = advCueRx.test(subHeadingLower) && !disCueRx.test(subHeadingLower);
  const hasSubDis = disCueRx.test(subHeadingLower);

  const isDis =
    disCueRx.test(text) ||
    (hasSubDis && !advCueRx.test(text));
  const isAdv =
    (advCueRx.test(text) && !/\bdisadvantages?\b/i.test(text)) ||
    (hasSubAdv && !isDis);

  if (!isAdv && !isDis) return [];

  // Infer exact topic from statement ("Advantages of Flowcharts include..." / "A major disadvantage of pseudocode is...")
  let topic = headingContext;
  const ofTopicM = text.match(
    /\b(?:advantages?|disadvantages?|limitations?|drawbacks?|benefits?|strengths?|weaknesses?)\s+of\s+(?:using\s+)?([A-Za-z0-9\s'-]{3,48}?)(?=\s+(?:include|are|is|lie|arise|stem|can|may|:|that)|[,.;]|$)/i
  );
  const subTopicM = headingContext.match(
    /(?:advantages?|disadvantages?|limitations?|pros\s+and\s+cons)\s+of\s+([A-Za-z0-9\s'-]{3,48})$/i
  );
  if (ofTopicM?.[1]) {
    topic = cleanAdvantageTopicName(ofTopicM[1], headingContext);
  } else if (subTopicM?.[1]) {
    topic = cleanAdvantageTopicName(subTopicM[1], headingContext);
  } else if (unit.antecedentSubject) {
    topic = cleanAdvantageTopicName(unit.antecedentSubject, headingContext);
  }

  results.push({
    topic: formatScientificText(topic),
    kind: isDis ? 'disadvantage' : 'advantage',
    statement: attachPageCitation(text, unit.pageNumber),
    sectionHeading: unit.sectionHeading,
    pageNumber: unit.pageNumber,
    salience: unit.score * 1.06,
    sourceText: unit.formattedText,
  });

  return results;
}

function cleanStepText(text: string): string {
  return text.replace(/^(?:step\s*\d+\s*[:.)-]?\s*|\d+[.)]\s+)/i, '').trim();
}

function buildClusterHeading(units: AnalyzedUnit[], fallbackIdx: number): string {
  const combined = units.map((u) => u.formattedText).join(' ');
  const yakeTop = extractYakeKeyphrases(combined, 4);
  if (yakeTop.length >= 2 && yakeTop[0].length <= 32 && yakeTop[1].length <= 32) {
    return `${yakeTop[0]} & ${yakeTop[1]}`;
  }
  if (yakeTop.length >= 1 && yakeTop[0].length <= 44) {
    return yakeTop[0];
  }
  const kws = extractKeywords(combined, 4).filter((k) => !ACADEMIC_STOP_WORDS.has(k));
  if (kws.length >= 2) {
    const fmt = (w: string) =>
      w.length <= 4 && /^(atp|dna|rna|nadh|ph|gdp|api)$/i.test(w)
        ? w.toUpperCase()
        : w.charAt(0).toUpperCase() + w.slice(1);
    return `${fmt(kws[0])} & ${fmt(kws[1])}`;
  }
  if (kws.length === 1) {
    const w = kws[0];
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  return `Core Concept ${fallbackIdx + 1}`;
}

function extractKeyPhrases(normalizedText: string, maxPhrases = 12): string[] {
  // RAKE-inspired delimiter splitting + TF-IDF scoring for multi-word academic phrases
  const wordFreq = new Map<string, number>();
  const wordDegree = new Map<string, number>();
  const candidateCounts = new Map<string, number>();
  const candidateTokensMap = new Map<string, string[]>();

  const DANGLING_MODIFIER_TAILS = new Set([
    'specialized', 'presynaptic', 'postsynaptic', 'molecular', 'ionotropic',
    'voltage-gated', 'excitatory', 'inhibitory', 'structural', 'functional',
    'chemical', 'electrical', 'cellular', 'synaptic', 'biological', 'physical',
    'economic', 'financial', 'clinical', 'anatomical', 'physiological',
  ]);
  const acronymsInText = new Set<string>();
  for (const m of normalizedText.match(/\b[A-Z][A-Z0-9-]{1,9}\b/g) || []) {
    if (!/^(?:I|II|III|IV|V|VI|VII|VIII|IX|X)$/i.test(m)) {
      acronymsInText.add(m.toLowerCase());
    }
  }

  const chunks = normalizedText.split(/[.,;:!?()\n[\]—–/"]+/);
  for (const seg of chunks) {
    const rawTokens = seg.trim().split(/\s+/);
    let currentPhrase: string[] = [];

    const flushPhrase = () => {
      if (currentPhrase.length >= 2 && currentPhrase.length <= 3) {
        const cleanToks = currentPhrase.map((t) => t.replace(/^'+|'+$/g, ''));
        const lowerToks = cleanToks.map((t) => t.toLowerCase());
        const lowerKey = lowerToks.join(' ');
        const hasVerbClauseNoise =
          /\b(?:allow|allows|achieve|achieves|occur|occurs|occurred|reconcile|reconciles|guarantees|guarantee|waiting|wait|rely|relies|serve|serves|become|becomes|prevent|prevents|enable|enables|require|requires|contains|contain|increase|increases|decrease|decreases|step|designed|manages|approves|validate|trigger|triggers|triggered|recover|request|divides|converge|persists|coexisting|prioritizes|acknowledging|apply|divided|consumes|unpredictably|automatically|passively|directly|widely|predominantly|obey|binds|bind|signals|transmit|transmits|transmitted|open|opens|opened|close|closes|closed|unblock|unblocks|unblocked|underlie|underlies|produce|produces|activate|activates|inhibits|inhibiting|stimulates|stimulating|pumps|absorbs|excite|split|fix|assemble|form|preserve|proceeds|saturate|resembles|accelerate|altering|reducing|generating|releasing|loading|oxidize|synthesizes|synthesized|buffer|links|linking|helps|assists|drives|drive|secreting|activate|promotes|suppressing|regulates|transporting|triggers|triggering|counteracts|states|establishes|establish|weigh|cannot|simultaneously|govern|governing|mirrors|mirror|diverges)\b/i.test(
            lowerKey
          );
        const endsWithDanglingAdj = DANGLING_MODIFIER_TAILS.has(lowerToks[lowerToks.length - 1]);
        const hasRoman = lowerToks.some((t) => /^(?:i|ii|iii|iv|v|vi|vii|viii|ix|x)$/i.test(t));
        if (
          lowerKey.length >= 5 &&
          !/^\d[\d\s]*$/.test(lowerKey) &&
          !hasVerbClauseNoise &&
          !endsWithDanglingAdj &&
          !hasRoman
        ) {
          candidateCounts.set(lowerKey, (candidateCounts.get(lowerKey) || 0) + 1);
          if (!candidateTokensMap.has(lowerKey)) {
            candidateTokensMap.set(lowerKey, cleanToks);
          }
          const deg = cleanToks.length - 1;
          for (const tok of cleanToks) {
            const lk = tok.toLowerCase();
            wordFreq.set(lk, (wordFreq.get(lk) || 0) + 1);
            wordDegree.set(lk, (wordDegree.get(lk) || 0) + deg);
          }
        }
      }
      currentPhrase = [];
    };

    for (const raw of rawTokens) {
      const clean = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9'-]+$/g, '');
      const lower = clean.toLowerCase();
      if (!clean || clean.length < 3 || ACADEMIC_STOP_WORDS.has(lower) || /^\d+$/.test(clean)) {
        flushPhrase();
      } else {
        currentPhrase.push(clean);
      }
    }
    flushPhrase();
  }

  const scored = Array.from(candidateCounts.entries()).map(([key, count]) => {
    const toks = candidateTokensMap.get(key) || key.split(' ');
    let rakeScore = 0;
    for (const t of toks) {
      const lk = t.toLowerCase();
      const freq = wordFreq.get(lk) || 1;
      const deg = (wordDegree.get(lk) || 0) + freq;
      rakeScore += deg / freq;
    }
    // Weight by frequency and multi-word academic specificity
    const totalScore = rakeScore * (1 + Math.log1p(count));
    return { key, totalScore };
  });

  scored.sort((a, b) => b.totalScore - a.totalScore);

  const selected: string[] = [];
  const seenKeys = new Set<string>();
  for (const item of scored) {
    if (selected.length >= maxPhrases) break;
    if (seenKeys.has(item.key)) continue;
    seenKeys.add(item.key);
    const origToks = candidateTokensMap.get(item.key) || item.key.split(' ');
    const formatted = origToks
      .map((orig) => {
        const w = orig.toLowerCase();
        if (
          (/^[A-Z0-9-]{2,10}$/.test(orig) && /[A-Z]{2}/.test(orig)) ||
          acronymsInText.has(w) ||
          /^(atp|adp|dna|rna|mrna|trna|nadh|nadph|ph|pka|co2|h2o|o2|gdp|api|http|nmda|ampa|snare|gaba)$/i.test(w)
        ) {
          return formatScientificText(orig.toUpperCase());
        }
        return w
          .split('-')
          .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : part))
          .join('-');
      })
      .join(' ');
    selected.push(formatted);
  }
  return selected;
}

/**
 * Graph-based TextRank centrality over AnalyzedUnits using sparse inverted token indexing
 * (O(N * avgTokens) so even multi-hundred-page textbooks complete in milliseconds).
 */
function applyTextRankScoring(units: AnalyzedUnit[]): void {
  const n = Math.min(units.length, 2500); // Sparse O(N) inverted index safely scales across full textbooks
  if (n < 3) return;

  const sampleUnits = units.slice(0, n);
  const inverted = new Map<string, number[]>();
  const df = new Map<string, number>();

  for (let i = 0; i < n; i++) {
    for (const tok of sampleUnits[i].tokens) {
      let arr = inverted.get(tok);
      if (!arr) {
        arr = [];
        inverted.set(tok, arr);
      }
      arr.push(i);
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }

  // Precompute sparse weighted adjacency neighbors
  const neighbors: Array<Array<{ j: number; weight: number }>> = Array.from({ length: n }, () => []);
  const outSum = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const overlapCounts = new Map<number, number>();
    const uToks = sampleUnits[i].tokens;
    for (const tok of uToks) {
      const postings = inverted.get(tok);
      if (!postings || postings.length > Math.max(45, n * 0.55)) continue; // skip ultra-common words
      const idf = Math.log(1 + n / (df.get(tok) || 1));
      for (const j of postings) {
        if (j === i) continue;
        overlapCounts.set(j, (overlapCounts.get(j) || 0) + idf);
      }
    }

    const denomI = Math.sqrt(Math.max(1, uToks.size));
    const vecI = sampleUnits[i].topicVector || [];
    const candidateNeighborIndices = new Set<number>(overlapCounts.keys());

    // Add semantically topically-close neighbors via NMF topic vector even when exact surface tokens differ
    if (vecI.length > 0 && n <= 400) {
      for (let j = 0; j < n; j++) {
        if (j === i || candidateNeighborIndices.has(j)) continue;
        const vecJ = sampleUnits[j].topicVector || [];
        if (vecJ.length > 0 && cosineVectorSimilarity(vecI, vecJ) >= 0.72) {
          candidateNeighborIndices.add(j);
        }
      }
    }

    const entries: Array<{ j: number; weight: number }> = [];
    for (const j of candidateNeighborIndices) {
      const rawOverlap = overlapCounts.get(j) || 0;
      const denomJ = Math.sqrt(Math.max(1, sampleUnits[j].tokens.size));
      const lexWeight = rawOverlap / (denomI * denomJ);
      const vecJ = sampleUnits[j].topicVector || [];
      const topicWeight =
        vecI.length > 0 && vecJ.length > 0 ? cosineVectorSimilarity(vecI, vecJ) : lexWeight;
      const blended = 0.65 * lexWeight + 0.35 * topicWeight;
      if (blended > 0.14) {
        entries.push({ j, weight: blended });
      }
    }
    // Keep top 16 neighbors per node for crisp centrality convergence
    entries.sort((a, b) => b.weight - a.weight);
    const trimmed = entries.slice(0, 16);
    neighbors[i] = trimmed;
    for (const e of trimmed) {
      outSum[i] += e.weight;
    }
  }

  let ranks = new Float64Array(n).fill(1 / n);
  const nextRanks = new Float64Array(n);
  const damping = 0.85;

  for (let iter = 0; iter < 14; iter++) {
    nextRanks.fill((1 - damping) / n);
    for (let i = 0; i < n; i++) {
      if (outSum[i] <= 0) continue;
      const contrib = (damping * ranks[i]) / outSum[i];
      for (const edge of neighbors[i]) {
        nextRanks[edge.j] += contrib * edge.weight;
      }
    }
    ranks.set(nextRanks);
  }

  let maxRank = 0;
  for (let i = 0; i < n; i++) {
    if (ranks[i] > maxRank) maxRank = ranks[i];
  }
  if (maxRank <= 0) return;

  for (let i = 0; i < n; i++) {
    const centralityFactor = 0.8 + 0.5 * (ranks[i] / maxRank);
    sampleUnits[i].score = Number((sampleUnits[i].score * centralityFactor).toFixed(4));
  }
}

/**
 * Deterministic academic plain-language simplification for dense or complex statements
 * without altering source meaning, inventing facts, or emitting robotic filler.
 */
export function buildStudentFriendlyClarification(
  text: string,
  definitions: ExtractedDefinition[]
): string {
  const clean = stripBoilerplatePrefix(text)
    .replace(
      /^(?:it is (?:widely|generally|broadly|commonly|universally) (?:acknowledged|recognized|accepted|understood|observed|known)(?:\s+(?:in|across|within|among)\s+[^,]{3,48})?\s+that|it (?:should|must) be (?:noted|emphasized|remembered|highlighted|understood) that)\s*/gi,
      ''
    )
    .replace(/\((?:see\s|fig\.?|figure\s|table\s|sec\.?|as (?:shown|discussed|noted|earlier)\b)[^()]{0,80}\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!clean) return '';

  // Clarify overly dense formal connectors and academic phrasing into student-friendly prose
  let simplified = clean
    .replace(/\bdue to the fact that\b/gi, 'because')
    .replace(/\bin order to\b/gi, 'to')
    .replace(/\bprior to\b/gi, 'before')
    .replace(/\bplays? a (?:key|crucial|vital|major|important|central) role in\b/gi, 'drives')
    .replace(/\bconsequently,\s*/gi, 'As a result, ')
    .replace(/\bnevertheless,\s*/gi, 'Even so, ')
    .replace(/\bnonetheless,\s*/gi, 'Even so, ')
    .replace(/\bsubsequently,\s*/gi, 'Next, ')
    .replace(/\bpredominantly\b/gi, 'mainly')
    .replace(/\basynchronously\b/gi, 'independently over time')
    .replace(/\bpersists?\b/gi, (m) => (m.toLowerCase().endsWith('s') ? 'saves' : 'save'))
    .replace(/\bdurable storage\b/gi, 'permanent disk storage')
    .replace(/\backnowledging completion\b/gi, 'confirming success')
    .replace(/\bquorum acknowledgment\b/gi, 'majority node approval')
    .replace(/\bthereby\s+([a-z]+ing)\b/gi, 'which $1')
    .replace(/\butilize(?:s|d)?\b/gi, (m) => (m.endsWith('s') ? 'uses' : m.endsWith('d') ? 'used' : 'use'))
    .replace(/\bfacilitates?\b/gi, (m) => (m.endsWith('s') ? 'helps enable' : 'help enable'))
    .replace(/\bdemonstrates?\b/gi, (m) => (m.endsWith('s') ? 'shows' : 'show'))
    .replace(/\bnecessitates?\b/gi, (m) => (m.endsWith('s') ? 'requires' : 'require'))
    .replace(/\bdiminishes?\b/gi, (m) => (m.endsWith('s') ? 'reduces' : 'reduce'))
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Split dense contrast/cause clauses into crisp two-step student reading flow
  const whereasSplit = simplified.match(/^(.{15,120}?),\s+whereas\s+(.{15,120}?)[.?!]?$/i);
  if (whereasSplit) {
    simplified = `${whereasSplit[1].trim()}. By contrast, ${whereasSplit[2].trim()}.`;
  }

  // Pair specialized terms with their document definition when genuinely informative
  for (const def of definitions.slice(0, 12)) {
    const termLower = def.term.toLowerCase();
    if (
      termLower.length >= 4 &&
      simplified.toLowerCase().includes(termLower) &&
      !simplified.toLowerCase().includes(def.rawDefinition.slice(0, 22).toLowerCase())
    ) {
      const shortMeaning = def.rawDefinition.split(/[.;]/)[0].trim();
      if (shortMeaning.length >= 14 && shortMeaning.length <= 105) {
        const baseOut = simplified !== clean ? `${simplified} ` : '';
        const keepLeadingCap = /^(?:[A-Z]{2,}|[A-Z][a-z]*\d)/.test(shortMeaning);
        const formattedMean = keepLeadingCap
          ? shortMeaning
          : shortMeaning.charAt(0).toLowerCase() + shortMeaning.slice(1);
        return `${baseOut}Here, ${def.term} refers to ${formattedMean}.`.trim();
      }
    }
  }

  return simplified !== clean ? simplified : '';
}

function detectSectionRelationships(
  sections: DocumentSectionCluster[],
  globalTermFreq?: Map<string, number>
): ExtractedSectionRelationship[] {
  if (sections.length < 2) return [];
  const candidates: Array<ExtractedSectionRelationship & { weight: number }> = [];

  const sectionTerms = sections.map((sec) => {
    const freq = new Map<string, { display: string; count: number }>();
    const addTok = (tok: string, boost: number) => {
      if (tok.length < 4) return;
      const canonical = lightStem(tok);
      const prev = freq.get(canonical);
      if (prev) {
        prev.count += boost;
        if (tok.length < prev.display.length) prev.display = tok;
      } else {
        freq.set(canonical, { display: tok, count: boost });
      }
    };
    for (const u of sec.units) {
      for (const tok of u.tokens) {
        addTok(tok, 1);
      }
    }
    if (sec.heading) {
      for (const hTok of contentTokens(sec.heading)) {
        addTok(hTok, 2);
      }
    }
    const top = Array.from(freq.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 26);
    return new Map(top.map(([canon, info]) => [canon, info.display]));
  });

  for (let i = 0; i < sections.length; i++) {
    for (let j = i + 1; j < sections.length; j++) {
      if (sections[i].heading === sections[j].heading) continue;
      if (/^Page \d+$/i.test(sections[i].heading) && /^Page \d+$/i.test(sections[j].heading)) {
        continue;
      }

      const shared: Array<{ term: string; weight: number }> = [];
      for (const [canon, displayA] of sectionTerms[i].entries()) {
        const displayB = sectionTerms[j].get(canon);
        if (displayB) {
          const displayTerm = displayA.length <= displayB.length ? displayA : displayB;
          const docFreq = globalTermFreq?.get(displayTerm) || globalTermFreq?.get(canon) || 2;
          // Higher weight to substantive domain terms (longer & selective)
          const termWeight = (displayTerm.length >= 6 ? 1.3 : 1.0) / Math.log(2 + docFreq * 0.25);
          shared.push({
            term: displayTerm.charAt(0).toUpperCase() + displayTerm.slice(1),
            weight: termWeight,
          });
        }
      }

      if (shared.length >= 2) {
        shared.sort((a, b) => b.weight - a.weight);
        const totalWeight = shared.reduce((s, item) => s + item.weight, 0);
        if (shared.length >= 2 || totalWeight >= 1.05) {
          const topShared = shared.slice(0, 3).map((s) => s.term);
          const isNonAdjacent = j - i >= 2;
          const secBHasProcessOrApp = sections[j].units.some(
            (u) =>
              u.isStep ||
              /\b(?:for example|applied|application|regulat|recover|homeostasis|balance|equilibrium)\b/i.test(
                u.formattedText
              )
          );
          const secAHasFoundation = sections[i].units.some((u) =>
            /\b(?:is defined as|refers to|consists of|law|principle|equation|mechanism)\b/i.test(
              u.formattedText
            )
          );
          const connectionNote =
            secAHasFoundation && secBHasProcessOrApp
              ? `${sections[i].heading} → ${sections[j].heading}: ${topShared.join(', ')} foundations drive applied mechanisms.`
              : `${sections[i].heading} ↔ ${sections[j].heading}: connected via ${topShared.join(', ')}.`;

          candidates.push({
            fromSection: sections[i].heading,
            toSection: sections[j].heading,
            sharedConcepts: topShared,
            connectionNote,
            weight: isNonAdjacent ? (totalWeight + 0.8) * 1.65 : totalWeight,
          });
        }
      }
    }
  }

  candidates.sort((a, b) => b.weight - a.weight);
  const picked: ExtractedSectionRelationship[] = [];
  const usedPairs = new Set<string>();
  for (const c of candidates) {
    if (picked.length >= 8) break;
    const key = `${c.fromSection}|${c.toSection}`;
    if (usedPairs.has(key)) continue;
    usedPairs.add(key);
    picked.push({
      fromSection: c.fromSection,
      toSection: c.toSection,
      sharedConcepts: c.sharedConcepts,
      connectionNote: c.connectionNote,
    });
  }
  return picked;
}

function buildCrossSectionConceptClusters(
  units: AnalyzedUnit[],
  definitions: ExtractedDefinition[],
  keyPhrases: string[]
): CrossSectionConceptCluster[] {
  if (units.length < 3) return [];

  const candidateConcepts: Array<{ label: string; tokens: string[] }> = [];
  const seenLabels = new Set<string>();

  for (const d of definitions.slice(0, 14)) {
    const label = d.term.trim();
    const key = label.toLowerCase();
    if (label.length >= 4 && !seenLabels.has(key)) {
      seenLabels.add(key);
      candidateConcepts.push({
        label,
        tokens: Array.from(contentTokens(label)),
      });
    }
  }

  for (const kp of keyPhrases.slice(0, 12)) {
    const key = kp.toLowerCase();
    if (kp.length >= 5 && !seenLabels.has(key)) {
      seenLabels.add(key);
      candidateConcepts.push({
        label: kp,
        tokens: Array.from(contentTokens(kp)),
      });
    }
  }

  const clusters: CrossSectionConceptCluster[] = [];
  for (const cand of candidateConcepts) {
    if (cand.tokens.length === 0) continue;
    const matchedUnits = units.filter((u) => {
      const lower = u.formattedText.toLowerCase();
      if (lower.includes(cand.label.toLowerCase())) return true;
      return cand.tokens.length >= 2 && cand.tokens.every((t) => u.tokens.has(t));
    });

    if (matchedUnits.length < 2) continue;

    const sectionHeadings = Array.from(
      new Set(
        matchedUnits
          .map((u) => u.sectionHeading)
          .filter((h): h is string => Boolean(h))
      )
    );
    const pageNumbers = Array.from(
      new Set(
        matchedUnits
          .map((u) => u.pageNumber)
          .filter((p): p is number => p !== null)
      )
    ).sort((a, b) => a - b);

    const avgSalience =
      matchedUnits.reduce((sum, u) => sum + u.score, 0) / matchedUnits.length;

    clusters.push({
      conceptLabel: cand.label,
      coreTokens: cand.tokens,
      sectionHeadings,
      pageNumbers,
      unitIndices: matchedUnits.map((u) => u.orderIndex),
      salience: Number((avgSalience * (1 + Math.min(0.6, (sectionHeadings.length - 1) * 0.25))).toFixed(4)),
    });
  }

  return clusters.sort((a, b) => b.salience - a.salience).slice(0, 18);
}

function inferCentralThesis(
  units: AnalyzedUnit[],
  sections: DocumentSectionCluster[],
  title: string
): string {
  if (units.length === 0) return '';
  const titleToks = contentTokens(title);
  const scored = [...units]
    .filter(
      (u) =>
        !/^\s*[A-Za-zΔ]+\s*[=∝]/.test(u.formattedText) &&
        !u.isStep &&
        u.formattedText.length >= 28 &&
        u.formattedText.length <= 260
    )
    .map((u) => {
      let titleBoost = 1.0;
      for (const t of u.tokens) {
        if (titleToks.has(t)) titleBoost += 0.22;
      }
      const posBoost = u.orderIndex <= 3 ? 1.25 : u.orderIndex >= units.length - 3 ? 1.08 : 1.0;
      const defBoost = /\b(is defined as|is a|refers to|describes|explains|governs|determines|converts|obey)\b/i.test(
        u.formattedText
      )
        ? 1.18
        : 1.0;
      const metaFillerPenalty = /\b(?:experimental studies|studies (?:show|emphasize|indicate)|researchers note|remain essential for)\b/i.test(
        u.formattedText
      )
        ? 0.4
        : 1.0;
      return {
        unit: u,
        thesisScore: u.score * Math.min(1.8, titleBoost) * posBoost * defBoost * metaFillerPenalty,
      };
    })
    .sort((a, b) => b.thesisScore - a.thesisScore);

  const best = scored[0]?.unit || units[0];
  if (best) return best.formattedText;
  return sections[0]?.units[0]?.formattedText || '';
}

function extractDifficultConcepts(
  units: AnalyzedUnit[],
  definitions: ExtractedDefinition[],
  formulas: ExtractedFormula[]
): ExtractedDifficultConcept[] {
  const results: ExtractedDifficultConcept[] = [];
  const seenConcepts = new Set<string>();

  for (const f of formulas.slice(0, 4)) {
    const key = f.name.toLowerCase();
    if (seenConcepts.has(key) || f.variables.length === 0) continue;
    seenConcepts.add(key);
    results.push({
      concept: f.name,
      sourceContext: `${f.expressionOrStructure} — ${f.rawUsage}`,
      plainExplanation: `Variables: ${f.variables.map((v) => `${v.symbol} denotes ${v.meaning}`).join('; ')}.`,
      pageNumber: f.pageNumber,
    });
  }

  const denseCandidates = [...units]
    .filter((u) => u.formattedText.length >= 75 && u.formattedText.length <= 290)
    .map((u) => {
      const longWords = (u.formattedText.match(/\b[A-Za-z]{9,}\b/g) || []).length;
      const hasNuance = /\b(?:whereas|however|inverse|proportional|equilibrium|cascade|threshold|gradient|exponential|differential|enzyme|catalyzed)\b/i.test(
        u.formattedText
      );
      return { unit: u, density: longWords + (hasNuance ? 2 : 0) };
    })
    .filter((item) => item.density >= 3)
    .sort((a, b) => b.density * b.unit.score - a.density * a.unit.score);

  for (const { unit } of denseCandidates.slice(0, 6)) {
    const clarified = buildStudentFriendlyClarification(unit.formattedText, definitions);
    if (!clarified) continue;
    const leadConcept =
      unit.subheading ||
      unit.sectionHeading ||
      Array.from(unit.tokens)
        .filter((t) => t.length >= 6)
        .slice(0, 2)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' & ');
    if (!leadConcept || seenConcepts.has(leadConcept.toLowerCase())) continue;
    seenConcepts.add(leadConcept.toLowerCase());

    results.push({
      concept: leadConcept,
      sourceContext: attachPageCitation(stripBoilerplatePrefix(unit.formattedText), unit.pageNumber),
      plainExplanation: clarified,
      pageNumber: unit.pageNumber,
    });
  }

  return results.slice(0, 5);
}

// ============================================================================
// MAIN DOCUMENT INTELLIGENCE ANALYZER (SHARED + CONTENT-HASH CACHED)
// ============================================================================

/**
 * Parses and structures any academic document into a unified DocumentIntelligenceProfile:
 * sections, cross-section relationships, difficult concept clarifications, definitions,
 * formulas/reactions + variable meanings, ordered processes, distinctions, cause-and-effect
 * pairs, classifications, structure-function links, examples, RAKE keyphrases, and TextRank +
 * BM25/TF-IDF salience scores.
 *
 * Results are cached by content hash so Summarizer, Quiz Maker, Exam Maker, and RAG
 * reuse identical structural analysis without redundant CPU work. Zero generative AI calls.
 */
function endsWithCompleteSentence(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (/[,;:\-–—(]$/.test(trimmed)) return false;
  if (
    /(?:\b(?:e\.g|i\.e|i\.a|etc|vs|cf|fig|eq|dr|prof|mr|mrs|ms|no|vol|sec|ch|approx|ca|et\s+al|inc|ltd|corp|u\.s|u\.k))\.$/i.test(
      trimmed
    )
  ) {
    return false;
  }
  return /(?:[.!?]|[.!?]["”’)\]])$/.test(trimmed);
}

function joinParagraphLines(lines: string[]): string {
  let out = '';
  for (const raw of lines) {
    const part = raw.trim();
    if (!part) continue;
    if (!out) {
      out = part;
      continue;
    }
    if (/[A-Za-z]{2,}-$/.test(out) && /^[a-z]{2,}/.test(part)) {
      out = `${out.slice(0, -1)}${part}`;
    } else {
      out = `${out} ${part}`;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function resolveDocumentTitle(rawRequestedTitle: string | undefined, pages: ParsedPageSegment[]): string {
  const requested = (rawRequestedTitle || '').trim();
  const cleanedFile = requested
    .replace(/\.(?:pdf|txt|md|docx?|pptx?)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // A title is generic if it lacks meaningful domain words or is just an ID/code
  const isTrulyGeneric =
    !cleanedFile ||
    /^(?:study document|uploaded study material|uploaded material|untitled(?:\s+(?:document|doc|file|notes|material))?|document|doc|file|notes|scan|scanned(?:\s+document)?|download|presentation|new(?:\s+(?:doc|document|file))?)$/i.test(cleanedFile) ||
    /^[0-9a-f]{8,}(?:-[0-9a-f]{4,})*$/i.test(cleanedFile) ||
    /^\d+$/.test(cleanedFile) ||
    /^[a-z0-9]{1,4}[_-]?\d{1,4}$/i.test(cleanedFile) || // e.g. doc1, f_02
    /^[A-Z]{2,6}[-_\s]?\d{2,4}$/i.test(cleanedFile); // e.g. COS102, CIT 102 (course code only)

  const firstLines = (pages[0]?.text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 8);

  // If explicit metadata or single-hash title is declared in document, check it
  for (const fl of firstLines) {
    const explicitMeta = fl.match(/^(?:title|topic|course\s+title|module\s+title)\s*:\s*(.{4,95})$/i);
    if (explicitMeta) {
      return formatScientificText(explicitMeta[1].trim());
    }
    const mdBanner = fl.match(/^#\s+(.{4,95})$/);
    if (mdBanner && isTrulyGeneric) {
      const candidate = mdBanner[1].replace(/[:.]+$/, '').trim();
      if (!/^(?:table of contents|contents|page\s+\d+)$/i.test(candidate)) {
        return formatScientificText(candidate);
      }
    }
  }

  // If requested title was generic, check for an opening standalone title line before the first body paragraph
  if (isTrulyGeneric && firstLines.length >= 2) {
    const top = firstLines[0].replace(/^#+\s*/, '').trim();
    const second = firstLines[1];
    if (
      top.length >= 6 &&
      top.length <= 85 &&
      top.split(/\s+/).length >= 2 &&
      top.split(/\s+/).length <= 12 &&
      !/[.!?;]$/.test(top) &&
      !/^(?:table|figure|page|slide|author|date|instructor|lecturer)\b/i.test(top) &&
      (second.length > top.length || /^(?:##|chapter|unit|1\.|introduction|overview)/i.test(second))
    ) {
      return formatScientificText(top);
    }
  }

  if (cleanedFile.length >= 3) {
    return cleanedFile;
  }

  return 'Study Document';
}

export function analyzeDocumentIntelligence(
  extractedText: string,
  options?: { title?: string; subjectArea?: string }
): DocumentIntelligenceProfile {
  const preNormalized = normalizeTextPreservingColumns(extractedText);
  const requestedRawTitle = (options?.title || '').trim();
  const requestedSubject = (options?.subjectArea || '').trim();

  // Extract structured pipe/TSV/space-aligned tables BEFORE whitespace normalization collapses columns
  const { tables: extractedTables, proseSafeText: rawProseSafeText } =
    extractStructuredTablesAndCleanText(preNormalized, detectHeadingLine);
  const normalized = normalizeText(preNormalized);
  const proseSafeText = normalizeText(rawProseSafeText);

  const rawPages = stripRepeatingPageChrome(splitPagesPreservingMarkers(proseSafeText));
  const title = resolveDocumentTitle(requestedRawTitle, rawPages);

  const contentHash = crypto
    .createHash('sha256')
    .update(`${normalized}|${requestedRawTitle || title}|${requestedSubject}`)
    .digest('hex')
    .slice(0, 24);

  const cached = intelligenceProfileCache.get(contentHash);
  if (cached) {
    return cached;
  }

  const alphaWordCount = (normalized.match(/[a-zA-Z]{2,}/g) || []).length;
  const words = normalized ? normalized.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const resolvedSubject = inferSubjectArea(title, normalized, requestedSubject);

  const chunks = normalized
    ? chunkDocumentText(`doc-${contentHash.slice(0, 8)}`, 'intel-engine', normalized, 1200, 200)
    : [];

  const globalTermFreq = new Map<string, number>();

  for (const w of normalized.toLowerCase().match(/\b[a-z0-9][a-z0-9'-]{2,}\b/g) || []) {
    if (!ACADEMIC_STOP_WORDS.has(w) && !/^\d+$/.test(w)) {
      globalTermFreq.set(w, (globalTermFreq.get(w) || 0) + 1);
    }
  }

  // Paragraph-level document frequency (IDF) for true TF-IDF sentence scoring
  const rawParagraphsForIdf = segmentParagraphs(normalized);
  const totalIdfParagraphs = Math.max(1, rawParagraphsForIdf.length);
  const paragraphDf = new Map<string, number>();
  for (const para of rawParagraphsForIdf.slice(0, 1200)) {
    const paraToks = contentTokens(para);
    for (const t of paraToks) {
      paragraphDf.set(t, (paragraphDf.get(t) || 0) + 1);
    }
  }

  // Document-level structural grammar pre-pass:
  // 1) Identify contiguous numbered lists ("1. A", "2. B") so list items are never misread as Depth-1 chapters
  // 2) Detect whether document uses strong explicit main headings (#/##, chapter, caps, spaced numbered sections)
  //    so unnumbered TitleCase subheadings do not overwrite active Depth-1 topics.
  const prePassLines: Array<{ pageIdx: number; lineIdx: number; line: string }> = [];
  for (let pi = 0; pi < rawPages.length; pi++) {
    const pLines = rawPages[pi].text.split('\n');
    for (let li = 0; li < pLines.length; li++) {
      prePassLines.push({ pageIdx: pi, lineIdx: li, line: pLines[li].trim() });
    }
  }

  const suppressedNumericListKeys = new Set<string>();
  let strongExplicitMainHeadingCount = 0;
  let hasMdHeadings = false;

  // Identify contiguous numbered step/list sequences ("1. ...", "2. ...", "3. ...") even when steps
  // include 1–4 brief explanatory prose lines underneath, while keeping true structural chapter outlines ("1. ...\n1.1 ...")
  interface NumberedEntry {
    idx: number;
    num: number;
    key: string;
    title: string;
  }
  const topNumberedEntries: NumberedEntry[] = [];
  for (let idx = 0; idx < prePassLines.length; idx++) {
    const cur = prePassLines[idx];
    if (!cur.line) continue;
    const nxt = prePassLines
      .slice(idx + 1, idx + 4)
      .find((entry) => entry.line.length > 0)?.line;
    const hInfo = detectHeadingInfo(cur.line, nxt);
    if (hInfo && hInfo.kind === 'numeric' && hInfo.depth === 1) {
      const m = cur.line.match(/^(\d+)[.)]\s+(.+)$/);
      if (m) {
        topNumberedEntries.push({
          idx,
          num: parseInt(m[1], 10),
          key: `${cur.pageIdx}:${cur.lineIdx}`,
          title: m[2].trim(),
        });
      }
    }
  }

  let runStart = 0;
  while (runStart < topNumberedEntries.length) {
    let runEnd = runStart;
    while (runEnd + 1 < topNumberedEntries.length) {
      const a = topNumberedEntries[runEnd];
      const b = topNumberedEntries[runEnd + 1];
      if (b.num !== a.num + 1) break;
      let proseBetween = 0;
      let hasSubHeadingBetween = false;
      for (let k = a.idx + 1; k < b.idx; k++) {
        const probe = prePassLines[k].line;
        if (!probe) continue;
        if (/^\d+\.\d+/.test(probe) || /^#{2,4}\s+/.test(probe)) {
          hasSubHeadingBetween = true;
          break;
        }
        proseBetween++;
      }
      if (hasSubHeadingBetween || proseBetween > 4) break;
      runEnd++;
    }

    const runLen = runEnd - runStart + 1;
    if (runLen >= 2) {
      const slice = topNumberedEntries.slice(runStart, runEnd + 1);
      let maxProseBetween = 0;
      for (let r = 0; r < slice.length - 1; r++) {
        let count = 0;
        for (let k = slice[r].idx + 1; k < slice[r + 1].idx; k++) {
          if (prePassLines[k].line) count++;
        }
        maxProseBetween = Math.max(maxProseBetween, count);
      }
      const hasActionOrListCue = slice.some((item) =>
        /^(?:understand|identify|define|formulate|devise|carry|test|implement|verify|analyze|evaluate|design|break|divide|use|choose|start|check|debug|document|maintain|explore|gather|select|monitor|review|plan|execute|reflect)\b/i.test(
          item.title
        )
      );
      if (maxProseBetween === 0 || runLen >= 3 || (hasActionOrListCue && maxProseBetween <= 2)) {
        for (const item of slice) {
          suppressedNumericListKeys.add(item.key);
        }
      }
    }
    runStart = runEnd + 1;
  }

  for (let idx = 0; idx < prePassLines.length; idx++) {
    const cur = prePassLines[idx];
    if (!cur.line) continue;
    const nxt = prePassLines
      .slice(idx + 1, idx + 4)
      .find((entry) => entry.line.length > 0)?.line;
    const hInfo = detectHeadingInfo(cur.line, nxt);
    if (!hInfo) continue;

    if (hInfo.kind === 'md') {
      hasMdHeadings = true;
      strongExplicitMainHeadingCount++;
    } else if (hInfo.kind === 'chapter' || hInfo.kind === 'caps') {
      strongExplicitMainHeadingCount++;
    } else if (hInfo.kind === 'numeric' && hInfo.depth === 1) {
      if (!suppressedNumericListKeys.has(`${cur.pageIdx}:${cur.lineIdx}`)) {
        strongExplicitMainHeadingCount++;
      }
    }
  }
  const hasStrongMainGrammar = hasMdHeadings || strongExplicitMainHeadingCount >= 2;

  const units: AnalyzedUnit[] = [];
  const seenExactFp = new Set<string>();
  let orderCounter = 0;
  let detectedHeadingCount = 0;
  const titleTokens = contentTokens(title);

  const scoreSentenceTfIdf = (
    formattedText: string,
    tokens: Set<string>,
    ordIdx: number,
    secHeading: string | null
  ) => {
    let tfidfSum = 0;
    for (const t of tokens) {
      const tf = Math.min(8, globalTermFreq.get(t) || 1);
      const dfVal = paragraphDf.get(t) || 1;
      const idf = Math.log(1 + totalIdfParagraphs / (dfVal + 0.5));
      tfidfSum += tf * idf;
    }
    let score = tokens.size > 0 ? tfidfSum / Math.sqrt(tokens.size + 1.2) : 1;

    // BM25-like relevance boost for sentences grounded in the document title or active section heading
    const secTokens = secHeading ? contentTokens(secHeading) : new Set<string>();
    let headingOverlap = 0;
    for (const t of tokens) {
      if (titleTokens.has(t) || secTokens.has(t)) headingOverlap++;
    }
    if (headingOverlap > 0) {
      score *= 1 + Math.min(0.45, headingOverlap * 0.14);
    }

    if (/\d/.test(formattedText)) score *= 1.1;
    if (/[=→⇌]/.test(formattedText)) score *= 1.2;
    if (
      /\b(is defined as|refers to|means|denotes|causes|leads to|produces|converts|whereas|unlike|therefore|concludes|types of|classified into)\b/i.test(
        formattedText
      )
    ) {
      score *= 1.22;
    }
    if (ordIdx < 5) score *= 1.1;
    return Number(score.toFixed(4));
  };

  // Maintain multi-level heading stack (depth 1 -> depth 2 -> depth 3), anaphora antecedents, & PDF page carry-over
  let currentHeading: string | null = null;
  let currentSubheading: string | null = null;
  let currentSubSubheading: string | null = null;
  let baseMdDepth: number | null = null;
  let mdRebasedFromTitle = false;
  let unitsSinceTopMdHeading = 0;
  let topMdBannerPending = false;
  let paragraphBuf: string[] = [];
  let paragraphPageNumber: number | null = null;
  let lastSectionSubject: string | null = null;

  const currentHeadingPath = (): string[] =>
    [currentHeading, currentSubheading, currentSubSubheading].filter((h): h is string =>
      Boolean(h)
    );

  const extractLeadingSubjectEntity = (sent: string): string | null => {
    const clean = stripBoilerplatePrefix(sent).trim();
    const m = clean.match(
      /^(?:The\s+)?([A-Z][A-Za-z0-9₀-₉()'/-]*(?:\s+[A-Za-z0-9₀-₉()'/-]+){0,3})\s+(?:is|are|was|were|has|have|converts?|produces?|synthesizes?|catalyzes?|reduces?|increases?|causes?|drives?|occurs?|uses?|requires?|operates?|regulates?|measures?|represents?|contains?|stores?|transfers?|carries?|absorbs?|lowers?|breaks?\s+down|consists?|enforces?|maintains?|divides?)\b/
    );
    if (!m) return null;
    const candidate = m[1].trim();
    if (
      candidate.length < 3 ||
      /^(?:It|This|That|These|Those|They|There|Here|Such|First|Next|Then|Finally|However|Unlike|Step)$/i.test(
        candidate
      )
    ) {
      return null;
    }
    return candidate;
  };

  const flushParagraph = (activePageNumber: number | null) => {
    if (paragraphBuf.length === 0) return;
    const paraText = joinParagraphLines(paragraphBuf);
    const attrPage = paragraphPageNumber ?? activePageNumber;
    paragraphBuf = [];
    paragraphPageNumber = null;
    if (paraText.length < 12 || isCodeOrSyntaxLine(paraText)) return;

    const splitSentences = smartSentenceSplit(paraText);
    const candidates = splitSentences.length > 0 ? splitSentences : [paraText];
    let paraSubject: string | null = lastSectionSubject;

    for (const rawSent of candidates) {
      const cleaned = rawSent.replace(/\s+/g, ' ').trim();
      if (isCodeOrSyntaxLine(cleaned)) continue;
      const isFormulaLine =
        /[→⇌]|(?:^|\s)[A-Za-zΔαβγλμθπρσωΩ][A-Za-z0-9_₀-₉⁰-⁹']*\s*[=≈∝]\s*\S/.test(cleaned);
      if (cleaned.length < (isFormulaLine ? 5 : 14) || isMetaFillerSentence(cleaned)) continue;

      const fp = normalizedFingerprint(cleaned);
      if (!fp || seenExactFp.has(fp)) continue;
      seenExactFp.add(fp);

      const formattedText = formatScientificText(cleaned);
      const tokens = contentTokens(formattedText);
      if (tokens.size < 2 && !isFormulaLine && !/[=→⇌]/.test(formattedText)) continue;

      const startsWithPronoun =
        !isDummyExpletiveIt(formattedText) &&
        /^(?:It|They|This(?:\s+(?:process|mechanism|pathway|method|system|principle|reaction|effect|technique|phenomenon|structure|approach|concept|stage|phase))?|These)\b/i.test(
          formattedText
        );
      const antecedentSubject = startsWithPronoun ? paraSubject : null;

      const detectedSubject = extractLeadingSubjectEntity(formattedText);
      if (detectedSubject) {
        paraSubject = detectedSubject;
        lastSectionSubject = detectedSubject;
      }

      const score = scoreSentenceTfIdf(formattedText, tokens, orderCounter, currentHeading);
      if (topMdBannerPending) unitsSinceTopMdHeading++;

      units.push({
        text: cleaned,
        formattedText,
        pageNumber: attrPage,
        sectionHeading: currentHeading,
        subheading: currentSubheading,
        subSubheading: currentSubSubheading,
        headingPath: currentHeadingPath(),
        antecedentSubject,
        orderIndex: orderCounter++,
        isBullet: false,
        isStep: /^step\s*\d+/i.test(cleaned),
        score,
        tokens,
        quantitiesUnits: extractQuantitiesAndUnits(formattedText),
        fingerprint: fp,
      });
    }
  };

  for (let pageIdx = 0; pageIdx < rawPages.length; pageIdx++) {
    const page = rawPages[pageIdx];
    const lines = page.text.split('\n');
    const nonEmptyLines = lines.map((l) => l.trim()).filter(Boolean);
    const firstNonEmptyLine = nonEmptyLines[0] || '';
    const secondNonEmptyLine = nonEmptyLines[1];

    // Carry mid-sentence continuation across PDF page boundaries unless next page starts with clear heading/bullet/table
    if (paragraphBuf.length > 0) {
      const joinedSoFar = joinParagraphLines(paragraphBuf);
      const endedSentence = endsWithCompleteSentence(joinedSoFar);
      const firstH = detectHeadingInfo(firstNonEmptyLine, secondNonEmptyLine);
      const nextIsStrongHeading = Boolean(
        firstH &&
          (firstH.kind === 'md' ||
            firstH.kind === 'chapter' ||
            firstH.kind === 'caps' ||
            firstH.kind === 'numeric' ||
            (firstH.kind === 'titlecase' && !hasStrongMainGrammar))
      );
      const nextLooksLikeHeadingOrList =
        nextIsStrongHeading ||
        /^(?:[-*•▪◦]|\d+[.)]|Step\s+\d+[:.)]?)\s+/i.test(firstNonEmptyLine) ||
        /^\|.+\|/.test(firstNonEmptyLine);

      if (endedSentence || nextLooksLikeHeadingOrList) {
        flushParagraph(page.pageNumber);
      }
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) {
        flushParagraph(page.pageNumber);
        continue;
      }

      if (isCodeOrSyntaxLine(line)) {
        flushParagraph(page.pageNumber);
        continue;
      }

      const rawHeadingInfo = suppressedNumericListKeys.has(`${pageIdx}:${i}`)
        ? null
        : detectHeadingInfo(line, lines[i + 1]);
      if (rawHeadingInfo) {
        flushParagraph(page.pageNumber);
        const formattedHeading = formatScientificText(rawHeadingInfo.title);
        let resolvedDepth = rawHeadingInfo.depth;

        if (rawHeadingInfo.kind === 'md' && typeof rawHeadingInfo.mdDepth === 'number') {
          if (baseMdDepth === null) {
            baseMdDepth = rawHeadingInfo.mdDepth;
            resolvedDepth = 1;
            topMdBannerPending = rawHeadingInfo.mdDepth === 1 && units.length === 0;
            unitsSinceTopMdHeading = 0;
          } else if (
            topMdBannerPending &&
            !mdRebasedFromTitle &&
            unitsSinceTopMdHeading === 0 &&
            rawHeadingInfo.mdDepth === baseMdDepth + 1
          ) {
            // Rebase single top-level '# Document Title' banner so '## Main Topic' stays Depth 1,
            // '### Subtopic' becomes Depth 2, and '#### Nested' becomes Depth 3
            baseMdDepth = rawHeadingInfo.mdDepth;
            resolvedDepth = 1;
            mdRebasedFromTitle = true;
            topMdBannerPending = false;
          } else {
            topMdBannerPending = false;
            if (rawHeadingInfo.mdDepth < baseMdDepth) {
              baseMdDepth = rawHeadingInfo.mdDepth;
              resolvedDepth = 1;
            } else {
              resolvedDepth = Math.min(4, Math.max(1, rawHeadingInfo.mdDepth - baseMdDepth + 1));
            }
          }
        } else {
          // If Page 1 opened with '# Document Title' banner and 0 units before 'CHAPTER 1' / '1. Main Topic', rebase cleanly
          if (
            topMdBannerPending &&
            unitsSinceTopMdHeading === 0 &&
            (rawHeadingInfo.kind === 'chapter' || rawHeadingInfo.kind === 'caps' || rawHeadingInfo.kind === 'numeric')
          ) {
            resolvedDepth = 1;
            mdRebasedFromTitle = true;
          } else if (
            currentHeading &&
            hasStrongMainGrammar &&
            rawHeadingInfo.kind === 'titlecase'
          ) {
            // Never let unnumbered TitleCase subheadings break an active Depth-1 parent chapter/topic
            resolvedDepth = 2;
          }
          topMdBannerPending = false;
        }

        if (resolvedDepth <= 1 || !currentHeading) {
          currentHeading = formattedHeading;
          currentSubheading = null;
          currentSubSubheading = null;
        } else if (resolvedDepth === 2 || !currentSubheading) {
          currentSubheading = formattedHeading;
          currentSubSubheading = null;
        } else {
          currentSubSubheading = formattedHeading;
        }
        detectedHeadingCount++;
        continue;
      }

      const bulletMatch = line.match(/^(?:[-*•▪◦]|\d+[.)]|Step\s+\d+[:.)]?)\s+(.+)$/i);
      if (bulletMatch) {
        flushParagraph(page.pageNumber);
        const stepLines = [bulletMatch[1].trim()];
        const isStep = /^(?:\d+[.)]|Step\s+\d+)/i.test(line);

        // Preserve complete multi-line bullets and numbered steps rather than splitting wrapped lines mid-thought
        while (i + 1 < lines.length) {
          const nextRaw = lines[i + 1].trim();
          if (!nextRaw) break;
          if (/^(?:[-*•▪◦]|\d+[.)]|Step\s+\d+[:.)]?)\s+/i.test(nextRaw)) break;
          if (/^\|.+\|/.test(nextRaw) || isCodeOrSyntaxLine(nextRaw)) break;
          if (suppressedNumericListKeys.has(`${pageIdx}:${i + 1}`) === false) {
            const nextH = detectHeadingInfo(nextRaw, lines[i + 2]);
            if (
              nextH &&
              (nextH.kind === 'md' ||
                nextH.kind === 'chapter' ||
                nextH.kind === 'caps' ||
                nextH.kind === 'numeric')
            ) {
              break;
            }
          }
          const joinedSoFar = joinParagraphLines(stepLines);
          const startsLowerOrParens = /^[a-z(,;)]/.test(nextRaw);
          if (!endsWithCompleteSentence(joinedSoFar) || startsLowerOrParens) {
            stepLines.push(nextRaw);
            i++;
          } else {
            break;
          }
        }

        const itemBody = joinParagraphLines(stepLines);
        if (itemBody.length >= 10 && !isMetaFillerSentence(itemBody) && !isCodeOrSyntaxLine(itemBody)) {
          const fp = normalizedFingerprint(itemBody);
          if (fp && !seenExactFp.has(fp)) {
            seenExactFp.add(fp);
            const formattedText = formatScientificText(itemBody);
            const tokens = contentTokens(formattedText);
            const score = Number(
              (scoreSentenceTfIdf(formattedText, tokens, orderCounter, currentHeading) * 1.08).toFixed(4)
            );
            if (topMdBannerPending) unitsSinceTopMdHeading++;
            units.push({
              text: itemBody,
              formattedText,
              pageNumber: page.pageNumber,
              sectionHeading: currentHeading,
              subheading: currentSubheading,
              subSubheading: currentSubSubheading,
              headingPath: currentHeadingPath(),
              orderIndex: orderCounter++,
              isBullet: true,
              isStep,
              score,
              tokens,
              quantitiesUnits: extractQuantitiesAndUnits(formattedText),
              fingerprint: fp,
            });
          }
        }
        continue;
      }

      const looksLikeStandaloneEquation =
        line.length <= 130 &&
        !/[.!?]$/.test(line) &&
        (/(?:->|<=>|<->|→|⇌)/.test(line) ||
          /^(?:[A-Z][A-Za-z0-9\s'-]{1,36}:\s*)?[A-Za-zΔαβγλμθπρσωΩ][A-Za-z0-9_₀-₉¹²³⁰-⁹'()*]*\s*[=≈∝]\s*\S+/.test(
            line
          ));
      if (looksLikeStandaloneEquation) {
        flushParagraph(page.pageNumber);
        paragraphPageNumber = page.pageNumber;
        paragraphBuf.push(line);
        flushParagraph(page.pageNumber);
        continue;
      }

      if (paragraphBuf.length === 0) {
        paragraphPageNumber = page.pageNumber;
      }
      paragraphBuf.push(line);
    }
  }

  flushParagraph(rawPages[rawPages.length - 1]?.pageNumber ?? null);

  // Fast sliding-window + token-indexed deduplication + repeating meta-template boilerplate filtering
  // Preserves distinct sections, subheadings, opposite polarities (advantages vs disadvantages), and distinct operators
  const templateSkeletonCounts = new Map<string, number>();
  const unitTemplateSkeletons = units.map((u) => {
    const words = u.formattedText.toLowerCase().replace(/[^a-z\s]/g, ' ').trim().split(/\s+/);
    if (words.length < 12) return '';
    // Mask topic nouns right after "in/of/on" and hash a 6-word tail+lead signature to catch cross-chapter boilerplate padding
    const isMetaFraming =
      /\b(?:experimental studies|studies (?:show|emphasize|indicate|demonstrate|suggest)|researchers (?:note|observe|emphasize)|remain(?:s)? essential for|crucial for understanding|in modern (?:study|research))\b/i.test(
        u.formattedText
      );
    if (!isMetaFraming) return '';
    const sig = `${words.slice(0, 4).join('_')}|${words.slice(-6).join('_')}`;
    templateSkeletonCounts.set(sig, (templateSkeletonCounts.get(sig) || 0) + 1);
    return sig;
  });

  const classifyUnitPolarity = (txt: string): 'adv' | 'dis' | 'neutral' => {
    const hasDis = /\b(?:disadvantages?|limitations?|drawbacks?|weaknesses?)\b/i.test(txt);
    const hasAdv = /\b(?:advantages?|benefits?|strengths?|merits?)\b/i.test(txt) && !/\bdisadvantages?\b/i.test(txt);
    if (hasDis && !hasAdv) return 'dis';
    if (hasAdv && !hasDis) return 'adv';
    return 'neutral';
  };

  const dedupedUnits: AnalyzedUnit[] = [];
  const earlyPool: Array<{
    fp: string;
    tokens: Set<string>;
    sectionHeading: string | null;
    subheading: string | null;
    polarity: 'adv' | 'dis' | 'neutral';
  }> = [];
  for (let ui = 0; ui < units.length; ui++) {
    const unit = units[ui];
    const skel = unitTemplateSkeletons[ui];
    if (skel && (templateSkeletonCounts.get(skel) || 0) >= 3) {
      continue; // Skip templated boilerplate filler repeated across chapters
    }
    const unitPolarity = classifyUnitPolarity(unit.formattedText);
    const sameContextPool = earlyPool
      .filter((item) => {
        if (unitPolarity !== 'neutral' && item.polarity !== 'neutral' && item.polarity !== unitPolarity) {
          return false;
        }
        const sameSection = (item.sectionHeading || '') === (unit.sectionHeading || '');
        const sameSub = (item.subheading || '') === (unit.subheading || '');
        if (sameSection && sameSub) return true;
        // Outside exact same section/subheading, only collapse literal verbatim clones
        return item.fp === unit.fingerprint;
      })
      .slice(-120);

    if (
      sameContextPool.length > 0 &&
      isRedundantAgainstPool(unit.formattedText, unit.tokens, sameContextPool, 0.88, 0.94, 2)
    ) {
      continue;
    }
    dedupedUnits.push(unit);
    earlyPool.push({
      fp: unit.fingerprint,
      tokens: unit.tokens,
      sectionHeading: unit.sectionHeading,
      subheading: unit.subheading,
      polarity: unitPolarity,
    });
  }

  // Build deterministic NMF Latent Topic Model across units, attach topic vectors, and run hybrid TextRank
  const topicModel = buildLatentTopicModel(dedupedUnits);
  for (let ti = 0; ti < dedupedUnits.length; ti++) {
    if (topicModel.unitVectors[ti]) {
      dedupedUnits[ti].topicVector = topicModel.unitVectors[ti];
    }
  }
  applyTextRankScoring(dedupedUnits);

  // Extract typed structured knowledge artifacts
  const formulas: ExtractedFormula[] = [];
  const seenFormulaExpr = new Set<string>();
  for (let fi = 0; fi < dedupedUnits.length; fi++) {
    const f = extractFormulaFromUnit(dedupedUnits[fi], dedupedUnits[fi + 1]);
    if (!f) continue;
    const exprKey = f.expressionOrStructure.toLowerCase().replace(/\s+/g, '');
    if (seenFormulaExpr.has(exprKey)) continue;
    seenFormulaExpr.add(exprKey);
    formulas.push(f);
  }

  const definitions: ExtractedDefinition[] = [];
  const seenDefTerms = new Set<string>();
  for (const unit of [...dedupedUnits].sort((a, b) => b.score - a.score)) {
    const d = extractDefinitionFromUnit(unit);
    if (!d) continue;
    const termKey = d.term.toLowerCase();
    if (seenDefTerms.has(termKey)) continue;
    seenDefTerms.add(termKey);
    definitions.push(d);
  }

  const distinctions: ExtractedDistinction[] = [];
  for (const unit of dedupedUnits) {
    const dist = extractDistinctionFromUnit(unit);
    if (dist) distinctions.push(dist);
  }

  const processUnits = dedupedUnits.filter((u) => isProcessOrMechanismUnit(u));
  const processes: ExtractedProcess[] = [];
  if (processUnits.length >= 2) {
    const subheadingStepCounts = new Map<string, number>();
    for (const u of processUnits) {
      if (u.subheading && u.isStep) {
        const subKey = `${u.sectionHeading || ''}::${u.subheading}`;
        subheadingStepCounts.set(subKey, (subheadingStepCounts.get(subKey) || 0) + 1);
      }
    }
    const groupedByHeading = new Map<string, AnalyzedUnit[]>();
    for (const u of processUnits) {
      const subKey = u.subheading ? `${u.sectionHeading || ''}::${u.subheading}` : '';
      const useSubHeading = Boolean(u.subheading && (subheadingStepCounts.get(subKey) || 0) >= 2);
      const h = useSubHeading
        ? u.subheading!
        : u.sectionHeading || `${title.replace(/\s+Study Guide$/i, '')} Pathway`;
      const list = groupedByHeading.get(h) || [];
      list.push(u);
      groupedByHeading.set(h, list);
    }
    for (const [heading, group] of groupedByHeading.entries()) {
      const explicitSteps = group.filter((u) => u.isStep);
      const ordinalSteps = group.filter((u) =>
        /^(?:first|initially|second|third|fourth|next|then|subsequently|finally)\b/i.test(u.formattedText)
      );
      const chosenGroup =
        explicitSteps.length >= 2
          ? explicitSteps
          : ordinalSteps.length >= 3
            ? ordinalSteps
            : group;
      if (chosenGroup.length >= 2 || chosenGroup[0]?.isStep) {
        processes.push({
          heading,
          sectionHeading: chosenGroup[0]?.sectionHeading || null,
          steps: chosenGroup.map((u, idx) => {
            const raw = cleanStepText(stripBoilerplatePrefix(resolveTextWithAntecedent(u)));
            return {
              stepNumber: idx + 1,
              text: attachPageCitation(raw, u.pageNumber),
              rawText: raw,
              pageNumber: u.pageNumber,
            };
          }),
        });
      }
    }
  }

  const causeEffects: ExtractedCauseEffect[] = [];
  for (const unit of dedupedUnits) {
    const ce = extractCauseEffectFromUnit(unit);
    if (ce) causeEffects.push(ce);
  }

  const classifications = buildDetailedClassifications(dedupedUnits, distinctions);

  const characteristics: ExtractedCharacteristic[] = [];
  for (const unit of dedupedUnits) {
    if (isCharacteristicUnit(unit)) {
      characteristics.push({
        topic: unit.subheading || unit.sectionHeading || 'Key Characteristics',
        statement: attachPageCitation(
          stripBoilerplatePrefix(resolveTextWithAntecedent(unit)),
          unit.pageNumber
        ),
        sectionHeading: unit.sectionHeading,
        pageNumber: unit.pageNumber,
        salience: unit.score,
        sourceText: unit.formattedText,
      });
    }
  }

  const structureFunctions: ExtractedStructureFunction[] = [];
  const seenSfEntities = new Set<string>();
  for (const unit of dedupedUnits) {
    const sf = extractStructureFunctionFromUnit(unit);
    if (!sf) continue;
    const key = `${sf.entity.toLowerCase()}:${sf.verb.toLowerCase()}`;
    if (seenSfEntities.has(key)) continue;
    seenSfEntities.add(key);
    structureFunctions.push(sf);
  }

  const examples: ExtractedExample[] = [];
  for (const unit of dedupedUnits) {
    const ex = extractExampleFromUnit(unit);
    if (ex) examples.push(ex);
  }

  const programmingConcepts: ExtractedProgrammingConcept[] = [];
  const seenProgKeys = new Set<string>();
  for (const unit of dedupedUnits) {
    const pc = extractProgrammingConceptFromUnit(unit);
    if (!pc) continue;
    const key = `${pc.concept.toLowerCase()}::${pc.explanation.slice(0, 48).toLowerCase()}`;
    if (seenProgKeys.has(key)) continue;
    seenProgKeys.add(key);
    programmingConcepts.push(pc);
  }

  const advantagesDisadvantages: ExtractedAdvantageDisadvantage[] = [];
  const seenAdvDisKeys = new Set<string>();
  for (const unit of dedupedUnits) {
    const items = extractAdvantagesDisadvantagesFromUnit(unit);
    for (const item of items) {
      const key = `${item.topic.toLowerCase()}::${item.kind}::${normalizedFingerprint(item.statement).slice(0, 56)}`;
      if (seenAdvDisKeys.has(key)) continue;
      seenAdvDisKeys.add(key);
      advantagesDisadvantages.push(item);
    }
  }

  // Group units into coherent document sections (using lexical-cohesion TextTiling segmentation for unheaded docs)
  let sections: DocumentSectionCluster[] = [];
  if (detectedHeadingCount > 0) {
    const sectionsMap = new Map<string, AnalyzedUnit[]>();
    for (const u of dedupedUnits) {
      const key =
        u.sectionHeading ||
        (u.pageNumber !== null ? `Page ${u.pageNumber}` : 'Core Content');
      const list = sectionsMap.get(key) || [];
      list.push(u);
      sectionsMap.set(key, list);
    }

    sections = Array.from(sectionsMap.entries()).map(([heading, secUnits]) => ({
      heading:
        heading === 'Core Content' && secUnits.length > 0
          ? buildClusterHeading(secUnits, 0)
          : heading,
      pageNumbers: Array.from(
        new Set(secUnits.map((u) => u.pageNumber).filter((p): p is number => p !== null))
      ).sort((a, b) => a - b),
      units: secUnits,
      salience: secUnits.reduce((acc, u) => acc + u.score, 0) / Math.max(1, secUnits.length),
    }));
  } else if (dedupedUnits.length > 0) {
    // Unheaded document: NMF + lexical-cohesion TextTiling depth-score segmentation
    const segments = segmentUnitsByTopicDepth(dedupedUnits, topicModel);

    const usedHeadings = new Set<string>();
    sections = segments.map((secUnits, idx) => {
      let heading = buildClusterHeading(secUnits, idx);
      if (usedHeadings.has(heading.toLowerCase())) {
        heading = `${heading} (${idx + 1})`;
      }
      usedHeadings.add(heading.toLowerCase());
      for (const u of secUnits) {
        if (!u.sectionHeading) u.sectionHeading = heading;
      }
      return {
        heading,
        pageNumbers: Array.from(
          new Set(secUnits.map((u) => u.pageNumber).filter((p): p is number => p !== null))
        ).sort((a, b) => a - b),
        units: secUnits,
        salience: secUnits.reduce((acc, u) => acc + u.score, 0) / Math.max(1, secUnits.length),
      };
    });
  }

  const sectionRelationships = detectSectionRelationships(sections, globalTermFreq);
  const difficultConcepts = extractDifficultConcepts(dedupedUnits, definitions, formulas);

  // Key terminology & phrases computed strictly from non-code prose units (YAKE + RAKE fusion)
  const cleanProseForTerms = dedupedUnits.map((u) => u.formattedText).join(' ');
  const yakePhrases = extractYakeKeyphrases(cleanProseForTerms || proseSafeText, 16);
  const rakePhrases = extractKeyPhrases(cleanProseForTerms || proseSafeText, 12);
  const phraseMap = new Map<string, string>();
  for (const p of [...yakePhrases, ...rakePhrases]) {
    const k = p.toLowerCase();
    if (!phraseMap.has(k)) phraseMap.set(k, p);
  }
  const extractedKeyPhrases = Array.from(phraseMap.values()).slice(0, 18);
  const conceptClusters = buildCrossSectionConceptClusters(
    dedupedUnits,
    definitions,
    extractedKeyPhrases
  );
  const centralThesis = inferCentralThesis(dedupedUnits, sections, title);
  const termCandidates = new Set<string>();
  for (const d of definitions) {
    if (d.term.length >= 2 && d.term.length <= 36) termCandidates.add(d.term);
  }
  for (const cls of classifications) {
    for (const m of cls.members) {
      if (m.length >= 2 && m.length <= 36) termCandidates.add(m);
    }
  }
  for (const sf of structureFunctions) {
    if (sf.entity.length >= 2 && sf.entity.length <= 36) termCandidates.add(sf.entity);
  }
  for (const phrase of extractedKeyPhrases.slice(0, 10)) {
    const alreadyCovered = Array.from(termCandidates).some(
      (existing) => existing.toLowerCase() === phrase.toLowerCase()
    );
    if (!alreadyCovered) {
      termCandidates.add(phrase);
    }
  }
  const techAcronyms =
    cleanProseForTerms.match(/\b(?:[A-Z]{2,6}2?|[A-Z][a-z]+[A-Z][A-Za-z]+|pH|pKa)\b/g) || [];
  for (const ac of techAcronyms) {
    if (
      !/^(?:PDF|PAGE|UNIT|STEP|NOTE|I|II|III|IV|V|VI|VII|VIII|IX|X)$/i.test(ac)
    ) {
      termCandidates.add(formatScientificText(ac));
    }
  }
  const genericFillerWords = new Set([
    'solving', 'finding', 'current', 'initial', 'desired', 'main', 'types',
    'lack', 'clear', 'single', 'various', 'several', 'common', 'general',
    'based', 'given', 'shown', 'using', 'require', 'include', 'provides',
    'open', 'opens', 'close', 'closes', 'bind', 'binds', 'trigger', 'triggers',
    'drive', 'drives', 'transmit', 'transmits', 'unblock', 'unblocks',
  ]);
  const docKeywords = extractKeywords(cleanProseForTerms, 20);
  for (const kw of docKeywords) {
    if (ACADEMIC_STOP_WORDS.has(kw) || genericFillerWords.has(kw) || kw.length < 4) continue;
    const formattedKw = kw.charAt(0).toUpperCase() + kw.slice(1);
    const alreadyCovered = Array.from(termCandidates).some(
      (existing) => existing.toLowerCase().includes(kw.toLowerCase())
    );
    if (!alreadyCovered) {
      termCandidates.add(formatScientificText(formattedKw));
    }
  }

  const numberedPages = rawPages.filter((p) => p.pageNumber !== null).length;
  const alphaRatio = wordCount > 0 ? alphaWordCount / wordCount : 0;
  const isBrief = wordCount < 45 || dedupedUnits.length <= 2;
  const garbledTokens = (normalized.match(/[\uFFFD]|[^\x00-\x7F\u00B0-\u03FF\u2000-\u22FF]/g) || []).length;
  const lowClarity =
    wordCount >= 12 &&
    ((alphaRatio < 0.28 && dedupedUnits.length <= 3) ||
      alphaWordCount < 10 ||
      garbledTokens > Math.max(8, wordCount * 0.12));
  const clarityScore = Math.max(0, Math.min(1, Number((alphaRatio * 1.15).toFixed(2))));

  const fullReadableText = rawPages
    .map((p) => (p.pageNumber !== null ? `[Page ${p.pageNumber}]\n${p.text}` : p.text))
    .filter((block) => block.trim().length > 0)
    .join('\n\n')
    .trim() || normalized;

  const krSections: DocumentKnowledgeSection[] = sections.map((sec, idx) => {
    const subMap = new Map<string, { depth: number; units: AnalyzedUnit[]; nested: Map<string, AnalyzedUnit[]> }>();
    for (const u of sec.units) {
      if (!u.subheading) continue;
      let subEntry = subMap.get(u.subheading);
      if (!subEntry) {
        subEntry = { depth: 2, units: [], nested: new Map() };
        subMap.set(u.subheading, subEntry);
      }
      subEntry.units.push(u);
      if (u.subSubheading) {
        const nestList = subEntry.nested.get(u.subSubheading) || [];
        nestList.push(u);
        subEntry.nested.set(u.subSubheading, nestList);
      }
    }

    const subtopics: DocumentKnowledgeSubtopic[] = Array.from(subMap.entries()).map(([subHeading, entry]) => {
      const nestedSubtopics: DocumentKnowledgeSubtopic[] = Array.from(entry.nested.entries()).map(
        ([nestHeading, nestUnits]) => ({
          heading: nestHeading,
          depth: 3,
          pageNumbers: Array.from(
            new Set(nestUnits.map((u) => u.pageNumber).filter((p): p is number => p !== null))
          ).sort((a, b) => a - b),
          preservedText: nestUnits.map((u) => u.formattedText).join(' '),
          unitCount: nestUnits.length,
        })
      );
      return {
        heading: subHeading,
        depth: entry.depth,
        pageNumbers: Array.from(
          new Set(entry.units.map((u) => u.pageNumber).filter((p): p is number => p !== null))
        ).sort((a, b) => a - b),
        preservedText: entry.units.map((u) => u.formattedText).join(' '),
        unitCount: entry.units.length,
        ...(nestedSubtopics.length > 0 ? { nestedSubtopics } : {}),
      };
    });

    const secLower = sec.heading.toLowerCase();
    return {
      index: idx,
      heading: sec.heading,
      pageNumbers: sec.pageNumbers,
      preservedText: sec.units.map((u) => (u.isBullet ? `- ${u.formattedText}` : u.formattedText)).join('\n'),
      salience: sec.salience,
      subtopics,
      definitionCount: definitions.filter((d) => (d.sectionHeading || '').toLowerCase() === secLower).length,
      classificationCount: classifications.filter((c) => (c.sectionHeading || '').toLowerCase() === secLower).length,
      processCount: processes.filter((p) => (p.sectionHeading || '').toLowerCase() === secLower).length,
      tableCount: extractedTables.filter((t) => (t.sectionHeading || '').toLowerCase() === secLower).length,
      formulaCount: formulas.filter((f) => (f.sectionHeading || '').toLowerCase() === secLower).length,
      exampleCount: examples.filter((e) => (e.sectionHeading || '').toLowerCase() === secLower).length,
      programmingConceptCount: programmingConcepts.filter((pc) => (pc.sectionHeading || '').toLowerCase() === secLower).length,
      advantageDisadvantageCount: advantagesDisadvantages.filter((ad) => (ad.sectionHeading || '').toLowerCase() === secLower).length,
    };
  });

  const knowledgeRepresentation: DocumentKnowledgeRepresentation = {
    title,
    subjectArea: resolvedSubject,
    centralThesis,
    fullReadableText,
    pageSegments: rawPages.map((p) => ({ pageNumber: p.pageNumber, text: p.text })),
    sections: krSections,
    definitions,
    classifications,
    processes,
    tables: extractedTables,
    formulas,
    distinctions,
    causeEffects,
    examples,
    programmingConcepts,
    advantagesDisadvantages,
  };

  const profile: DocumentIntelligenceProfile = {
    contentHash,
    title,
    subjectArea: resolvedSubject,
    centralThesis,
    normalizedText: normalized,
    chunks,
    units: dedupedUnits,
    sections,
    sectionRelationships,
    conceptClusters,
    difficultConcepts,
    definitions,
    formulas,
    processes,
    distinctions,
    causeEffects,
    classifications,
    characteristics,
    structureFunctions,
    examples,
    programmingConcepts,
    advantagesDisadvantages,
    knowledgeRepresentation,
    keyTerminology: Array.from(termCandidates).slice(0, 28),
    keyPhrases: extractedKeyPhrases,
    tables: extractedTables,
    topicThemes: topicModel.topicTerms,
    quality: {
      wordCount,
      alphaWordCount,
      sentenceCount: dedupedUnits.length,
      pageCount: numberedPages > 0 ? numberedPages : rawPages.length,
      hasStructuredHeadings: detectedHeadingCount > 0,
      clarityScore,
      isBrief,
      lowClarity,
    },
    globalTermFreq,
  };

  setBoundedCacheEntry(intelligenceProfileCache, contentHash, profile, MAX_PROFILE_CACHE_ENTRIES);
  return profile;
}

/**
 * Extracts compact structured intelligence highlights (matching definitions, formulas,
 * or distinctions) for a RAG query from the retrieved documents so AI Chat / AI Tutor
 * receive high-density academic structure within strict token budgets.
 */
export function extractMatchingStructuredHighlights(
  docs: IndexedDocumentRecord[],
  query: string,
  maxItems = 3
): string[] {
  const qTokens = contentTokens(query);
  if (qTokens.size === 0 || docs.length === 0) return [];

  const scored: Array<{ score: number; line: string }> = [];

  for (const doc of docs) {
    const profile = analyzeDocumentIntelligence(doc.extractedText, { title: doc.title });

    for (const def of profile.definitions) {
      const overlap = tokenSimilarity(qTokens, contentTokens(`${def.term} ${def.rawDefinition}`));
      if (overlap.containment >= 0.25 || Array.from(qTokens).some((t) => def.term.toLowerCase().includes(t))) {
        scored.push({
          score: overlap.containment * 2 + 1,
          line: `Definition [${doc.title}${def.pageNumber ? `, Page ${def.pageNumber}` : ''}]: ${def.term} — ${def.rawDefinition}`,
        });
      }
    }

    for (const f of profile.formulas) {
      const overlap = tokenSimilarity(qTokens, contentTokens(`${f.name} ${f.rawUsage} ${f.expressionOrStructure}`));
      if (overlap.containment >= 0.22) {
        const varText =
          f.variables.length > 0
            ? ` (${f.variables.map((v) => `${v.symbol}: ${v.meaning}`).join('; ')})`
            : '';
        scored.push({
          score: overlap.containment * 2 + 1.1,
          line: `Formula [${doc.title}${f.pageNumber ? `, Page ${f.pageNumber}` : ''}]: ${f.name}: ${f.expressionOrStructure}${varText}`,
        });
      }
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxItems)
    .map((item) => item.line);
}

/**
 * Extracts query expansion terms strictly from an attached or matched document's structured
 * intelligence profile (classifications, definitions, section headings) ONLY when the query
 * overlaps that structural concept, improving recall across multi-page sections.
 */
export function extractDocumentQueryExpansionTerms(
  docs: IndexedDocumentRecord[],
  query: string,
  maxTerms = 10
): string[] {
  const qTokens = contentTokens(query);
  if (qTokens.size === 0 || docs.length === 0) return [];

  const expanded = new Set<string>();
  const addWords = (text: string) => {
    for (const kw of extractKeywords(text, 8)) {
      if (!qTokens.has(kw) && kw.length >= 3) {
        expanded.add(kw);
      }
    }
  };

  for (const doc of docs.slice(0, 3)) {
    const profile = analyzeDocumentIntelligence(doc.extractedText, { title: doc.title });

    for (const cls of profile.classifications) {
      const clsTokens = contentTokens(
        `${cls.category} ${cls.members.join(' ')} ${cls.statement} ${cls.sectionHeading || ''}`
      );
      const { containment } = tokenSimilarity(qTokens, clsTokens);
      if (containment >= 0.25) {
        addWords(cls.category);
        for (const m of cls.members) addWords(m);
      }
    }

    for (const def of profile.definitions) {
      const defTokens = contentTokens(`${def.term} ${def.sectionHeading || ''}`);
      const { containment } = tokenSimilarity(qTokens, defTokens);
      if (containment >= 0.35) {
        addWords(def.term);
        addWords(def.rawDefinition);
      }
    }

    for (const sec of profile.sections) {
      const secTokens = contentTokens(sec.heading);
      const { containment } = tokenSimilarity(qTokens, secTokens);
      if (containment >= 0.35) {
        addWords(sec.heading);
      }
    }
  }

  return Array.from(expanded).slice(0, maxTerms);
}

/**
 * Builds a high-density structured intelligence block (Document Outline, Classifications & Types,
 * Definitions, Characteristics, Distinctions, Processes, Examples, Section Relationships) for
 * matched documents so the Document Assistant accurately synthesizes multi-page concepts.
 */
export function buildStructuredRagIntelligence(
  docs: IndexedDocumentRecord[],
  query: string,
  maxChars = 1900
): { outlineBlock: string; structuredKnowledgeBlock: string } {
  if (docs.length === 0 || maxChars <= 0) {
    return { outlineBlock: '', structuredKnowledgeBlock: '' };
  }

  const qTokens = contentTokens(query);
  const queryLower = query.toLowerCase();
  const wantsAllOverview = /\b(overview|summarize|summary|all|types?|categories|structure|outline|topics|relate|relationship|connect)\b/i.test(
    queryLower
  );

  // 1. Compact Document Outline (subject + ordered section headings with page ranges)
  const outlineLines: string[] = [];
  const items: Array<{ score: number; text: string }> = [];

  for (const doc of docs.slice(0, 3)) {
    const profile = analyzeDocumentIntelligence(doc.extractedText, { title: doc.title });

    if (profile.sections.length > 0) {
      const secSummary = profile.sections
        .slice(0, 8)
        .map((s) => {
          const pages =
            s.pageNumbers.length === 1
              ? `p.${s.pageNumbers[0]}`
              : s.pageNumbers.length > 1
                ? `pp.${s.pageNumbers[0]}-${s.pageNumbers[s.pageNumbers.length - 1]}`
                : '';
          return pages ? `${s.heading} (${pages})` : s.heading;
        })
        .join('; ');
      outlineLines.push(
        `- "${doc.title}" (${profile.subjectArea}, ${profile.quality.pageCount} page${
          profile.quality.pageCount === 1 ? '' : 's'
        }): ${secSummary}`
      );
    }

    if (qTokens.size === 0 && !wantsAllOverview) continue;

    for (const def of profile.definitions) {
      const overlap = tokenSimilarity(qTokens, contentTokens(`${def.term} ${def.rawDefinition} ${def.sectionHeading || ''}`));
      if (overlap.containment >= 0.22 || Array.from(qTokens).some((t) => def.term.toLowerCase().includes(t))) {
        items.push({
          score: overlap.containment * 2.2 + 1.1,
          text: `Definition [${doc.title}${def.pageNumber ? `, Page ${def.pageNumber}` : ''}]: ${def.term} — ${def.rawDefinition}`,
        });
      }
    }

    for (const cls of profile.classifications) {
      const clsFull = `${cls.category} ${cls.members.join(' ')} ${cls.statement} ${cls.sectionHeading || ''}`;
      const overlap = tokenSimilarity(qTokens, contentTokens(clsFull));
      if (overlap.containment >= 0.2 || wantsAllOverview) {
        const typesSummary = cls.types
          .slice(0, 6)
          .map((t) => {
            const extras: string[] = [];
            if (t.characteristics.length > 0) extras.push(`Features: ${t.characteristics[0]}`);
            if (t.examples.length > 0) extras.push(`Ex: ${t.examples[0]}`);
            const pageTag = t.pageNumber ? ` (p.${t.pageNumber})` : '';
            return `${t.name}${pageTag}: ${t.explanation}${extras.length ? ` [${extras.join('; ')}]` : ''}`;
          })
          .join(' | ');
        items.push({
          score: overlap.containment * 2.5 + (/\b(type|categor|kind|class)/i.test(queryLower) ? 1.8 : 1.0),
          text: `Classification [${doc.title}${cls.pageNumber ? `, Page ${cls.pageNumber}` : ''}]: ${cls.category} — ${typesSummary}`,
        });
      }
    }

    for (const f of profile.formulas) {
      const overlap = tokenSimilarity(qTokens, contentTokens(`${f.name} ${f.rawUsage} ${f.expressionOrStructure}`));
      if (overlap.containment >= 0.22) {
        const varText =
          f.variables.length > 0
            ? ` (${f.variables.map((v) => `${v.symbol}: ${v.meaning}`).join('; ')})`
            : '';
        items.push({
          score: overlap.containment * 2 + 1.1,
          text: `Formula [${doc.title}${f.pageNumber ? `, Page ${f.pageNumber}` : ''}]: ${f.name}: ${f.expressionOrStructure}${varText}`,
        });
      }
    }

    for (const dist of profile.distinctions) {
      const overlap = tokenSimilarity(qTokens, contentTokens(`${dist.pairTitle} ${dist.rawComparison}`));
      if (overlap.containment >= 0.22) {
        items.push({
          score: overlap.containment * 2.1 + 1.0,
          text: `Distinction [${doc.title}${dist.pageNumber ? `, Page ${dist.pageNumber}` : ''}]: ${dist.pairTitle} — ${dist.rawComparison}`,
        });
      }
    }

    for (const proc of profile.processes) {
      const procText = `${proc.heading} ${proc.steps.map((s) => s.rawText).join(' ')}`;
      const overlap = tokenSimilarity(qTokens, contentTokens(procText));
      if (overlap.containment >= 0.22) {
        const stepsStr = proc.steps
          .slice(0, 5)
          .map((s) => `${s.stepNumber}. ${s.rawText}${s.pageNumber ? ` (p.${s.pageNumber})` : ''}`)
          .join(' ');
        items.push({
          score: overlap.containment * 2 + 0.95,
          text: `Process [${doc.title} — ${proc.heading}]: ${stepsStr}`,
        });
      }
    }

    for (const ex of profile.examples) {
      const overlap = tokenSimilarity(qTokens, contentTokens(`${ex.title} ${ex.example} ${ex.sectionHeading || ''}`));
      if (overlap.containment >= 0.24) {
        items.push({
          score: overlap.containment * 1.9 + 0.85,
          text: `Example [${doc.title}${ex.pageNumber ? `, Page ${ex.pageNumber}` : ''}]: ${ex.example}`,
        });
      }
    }

    for (const rel of profile.sectionRelationships) {
      const overlap = tokenSimilarity(
        qTokens,
        contentTokens(`${rel.fromSection} ${rel.toSection} ${rel.sharedConcepts.join(' ')}`)
      );
      if (overlap.containment >= 0.2 || wantsAllOverview) {
        items.push({
          score: overlap.containment * 1.6 + 0.7,
          text: `Section Connection [${doc.title}]: "${rel.fromSection}" connects to "${rel.toSection}" via ${rel.sharedConcepts.slice(0, 4).join(', ')}`,
        });
      }
    }
  }

  const outlineBlock =
    outlineLines.length > 0
      ? `\n\nDOCUMENT STRUCTURE OUTLINE:\n${outlineLines.join('\n')}`
      : '';

  const sorted = items.sort((a, b) => b.score - a.score);
  const picked: string[] = [];
  let charBudget = Math.max(200, maxChars - outlineBlock.length);

  for (const it of sorted) {
    if (picked.length >= 6) break;
    if (picked.includes(it.text)) continue;
    if (it.text.length + 4 > charBudget && picked.length > 0) break;
    picked.push(it.text);
    charBudget -= it.text.length + 3;
  }

  const structuredKnowledgeBlock =
    picked.length > 0
      ? `\n\nEXTRACTED DOCUMENT CONCEPTS, CLASSIFICATIONS & FORMULAS:\n${picked.map((l) => `- ${l}`).join('\n')}`
      : '';

  return { outlineBlock, structuredKnowledgeBlock };
}

export function buildSectionClusterHeading(units: AnalyzedUnit[], fallbackIdx: number): string {
  return buildClusterHeading(units, fallbackIdx);
}

/**
 * Extracts ordered, user-selectable document sections cleanly from any extracted
 * document text so users can choose exact chapters, headings, or topical segments
 * inside the Document Summarizer modal before generating a summary.
 */
export function buildExtractedDocumentSections(
  extractedText: string,
  options?: { title?: string; subjectArea?: string }
): {
  contentHash: string;
  detectedSubject: string;
  sections: ExtractedDocumentSection[];
} {
  const profile = analyzeDocumentIntelligence(extractedText, options);

  interface RawSectionGroup {
    heading: string;
    pageNumbers: number[];
    units: AnalyzedUnit[];
  }

  const groups: RawSectionGroup[] = [];

  if (profile.sections.length >= 2 || (profile.sections.length === 1 && profile.units.length <= 8)) {
    for (let i = 0; i < profile.sections.length; i++) {
      const sec = profile.sections[i];
      if (sec.units.length === 0) continue;
      // Split unusually huge single-heading/page sections (> 18 units) into clean parts
      if (sec.units.length > 18 && profile.sections.length <= 2) {
        const chunkSize = 7;
        for (let start = 0; start < sec.units.length; start += chunkSize) {
          const slice = sec.units.slice(start, start + chunkSize);
          const partHeading =
            profile.quality.hasStructuredHeadings
              ? `${sec.heading}${sec.units.length > chunkSize ? ` (Part ${Math.floor(start / chunkSize) + 1})` : ''}`
              : buildClusterHeading(slice, groups.length);
          groups.push({
            heading: partHeading,
            pageNumbers: Array.from(
              new Set(slice.map((u) => u.pageNumber).filter((p): p is number => p !== null))
            ).sort((a, b) => a - b),
            units: slice,
          });
        }
      } else {
        groups.push({
          heading: sec.heading,
          pageNumbers: sec.pageNumbers,
          units: sec.units,
        });
      }
    }
  } else if (profile.units.length > 0) {
    const chunkSize = Math.max(4, Math.ceil(profile.units.length / 4));
    for (let start = 0; start < profile.units.length; start += chunkSize) {
      const slice = profile.units.slice(start, start + chunkSize);
      groups.push({
        heading: buildClusterHeading(slice, groups.length),
        pageNumbers: Array.from(
          new Set(slice.map((u) => u.pageNumber).filter((p): p is number => p !== null))
        ).sort((a, b) => a - b),
        units: slice,
      });
    }
  }

  const sections: ExtractedDocumentSection[] = groups.map((g, idx) => {
    const orderedUnits = [...g.units].sort((a, b) => a.orderIndex - b.orderIndex);
    const bodyLines: string[] = [];
    let lastPage: number | null = null;
    let lastSubheading: string | null = null;

    for (const u of orderedUnits) {
      if (u.pageNumber !== null && u.pageNumber !== lastPage) {
        bodyLines.push(`[Page ${u.pageNumber}]`);
        lastPage = u.pageNumber;
      }
      if (u.subheading && u.subheading !== lastSubheading) {
        bodyLines.push(`### ${u.subheading}`);
        lastSubheading = u.subheading;
      }
      bodyLines.push(u.isBullet ? `- ${u.text}` : u.text);
    }

    const sectionText = `## ${g.heading}\n${bodyLines.join('\n')}`;
    const wordCount = sectionText.split(/\s+/).filter(Boolean).length;
    const rawPreview = (orderedUnits[0]?.formattedText || orderedUnits[0]?.text || '')
      .replace(/\(Pages?\s+\d+[^)]*\)/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const preview =
      rawPreview.length > 130 ? `${rawPreview.slice(0, 127).trimEnd()}…` : rawPreview;

    return {
      id: `sec-${profile.contentHash.slice(0, 8)}-${idx}`,
      index: idx,
      heading: g.heading,
      preview: preview || g.heading,
      wordCount,
      unitCount: orderedUnits.length,
      pageNumbers: g.pageNumbers,
      text: sectionText,
    };
  });

  if (sections.length === 0 && profile.normalizedText.trim().length > 0) {
    const fallbackWordCount = profile.normalizedText.split(/\s+/).filter(Boolean).length;
    const snippet = profile.normalizedText.replace(/\s+/g, ' ').trim();
    sections.push({
      id: `sec-${profile.contentHash.slice(0, 8)}-0`,
      index: 0,
      heading: options?.title?.trim() || 'Document Overview',
      preview: snippet.length > 130 ? `${snippet.slice(0, 127).trimEnd()}…` : snippet,
      wordCount: fallbackWordCount,
      unitCount: 1,
      pageNumbers: [],
      text: profile.normalizedText,
    });
  }

  return {
    contentHash: profile.contentHash,
    detectedSubject: profile.subjectArea,
    sections,
  };
}

