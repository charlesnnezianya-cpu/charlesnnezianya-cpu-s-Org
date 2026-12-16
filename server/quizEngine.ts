import crypto from 'crypto';
import {
  analyzeDocumentIntelligence,
  contentTokens,
  getSubjectPeerTerms,
  normalizedFingerprint,
  normalizeText,
  stripBoilerplatePrefix,
  SUBJECT_LEXICONS,
  tokenSimilarity,
  type DocumentIntelligenceProfile,
} from './documentEngine.ts';
import { reconstructKnowledgeHierarchy, type KnowledgeHierarchy } from './condensationEngine.ts';
import {
  stripSourceFilenameFromTitle,
  stripSummarySourceAndPageRefs,
} from '../src/lib/summarySanitizer.ts';
import { CURATED_EDUCATIONAL_VISUALS } from '../src/lib/visualLearningEngine.ts';
import { executeHybridAssessmentGeneration } from './hybridIntelligenceEngine.ts';
import type {
  AssessmentBlueprint,
  HybridArchitectureMeta,
  QuizCognitiveBand,
  QuizDifficulty,
  QuizFormat,
  QuizQuestion,
  QuizQuestionCategory,
  QuizSourceMode,
} from '../src/types/brainstine.ts';

export interface QuizGenerationOptions {
  assessmentMode?: 'practice' | 'exam';
  format?: QuizFormat;
  title?: string;
  subjectArea?: string;
  shuffle?: boolean;
  userId?: string;
  variationSeed?: string;
  excludeStemFingerprints?: Set<string>;
}

type OptionSemanticKind =
  | 'entity_term'
  | 'definition_clause'
  | 'function_clause'
  | 'step_clause'
  | 'causal_clause'
  | 'comparison_clause'
  | 'formula_expr'
  | 'quantity_value'
  | 'numeric_calculation'
  | 'proportionality_phrase'
  | 'table_cell'
  | 'example_clause';

interface MathVerificationMeta {
  lhsSymbol: string;
  rhsExpr: string;
  bindings: Record<string, number>;
  unitLabel: string;
  expectedNumeric: number;
  workedSteps: string;
}

interface TableVerificationMeta {
  tableTitle: string;
  mode: 'lookup' | 'max' | 'min';
  targetRowLabel?: string;
  columnIndex: number;
  expectedValue: string;
}

interface QuizCandidate {
  idKey: string;
  questionCategory: QuizQuestionCategory;
  cognitiveBand: QuizCognitiveBand;
  optionKind: OptionSemanticKind;
  topicTag: string;
  pageNumber: number | null;
  question: string;
  correctAnswer: string;
  distractors: string[];
  evidenceText: string;
  whyExplanation: string;
  contrastHint?: string;
  factTokens: Set<string>;
  salience: number;
  stemLeakGuard?: string;
  classificationMeta?: {
    category: string;
    isExcept: boolean;
  };
  mathVerification?: MathVerificationMeta;
  tableVerification?: TableVerificationMeta;
}

function deterministicHashInt(input: string): number {
  const hex = crypto.createHash('sha256').update(input).digest('hex').slice(0, 8);
  return parseInt(hex, 16);
}

export function isGrammaticallyCompleteOption(opt: string): boolean {
  const trimmed = opt.trim().replace(/[.]+$/, '');
  if (!trimmed || trimmed.length < 2) return false;

  const danglingEndings =
    /\b(?:a|an|the|and|or|but|nor|so|yet|because|which|that|while|whereas|although|since|of|to|in|for|on|with|as|by|at|from|into|through|between|under|against|without|upon|toward|towards|is|are|was|were|be|been|being|have|has|had|do|does|did|will|would|shall|should|can|could|may|might|must|two|three|several|different|new|special|various|certain|other|such|their|its|our|your|my|each|every|both|all|some|many|few|including|trying|using|combining|having|creating|making)\s*$/i;

  if (danglingEndings.test(trimmed)) {
    return false;
  }

  if (/[,;:\-—–(]$/.test(trimmed)) {
    return false;
  }

  const openParens = (trimmed.match(/\(/g) || []).length;
  const closeParens = (trimmed.match(/\)/g) || []).length;
  if (openParens !== closeParens) {
    return false;
  }

  if (!/[aeiouyAEIOUY0-9%/*=<>!]/.test(trimmed)) {
    return false;
  }

  return true;
}

function cleanAcademicProse(text: string, maxLen = 280): string {
  let sanitized = stripSummarySourceAndPageRefs(text || '')
    .replace(/(?:[-=]{2,})\s*(?:Pages?|Slide)\s+\d+\s*(?:[-=]{2,})/gi, ' ')
    .replace(/\[Page\s+\d+\]/gi, ' ')
    .replace(/\(Pages?\s+\d+(?:\s*[-–]\s*\d+)?\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const exampleMatch = sanitized.match(/^(.*?[.!?])\s*(?:Example|e\.g\.|For example)\b/i);
  if (exampleMatch && exampleMatch[1].trim().length >= 20) {
    sanitized = exampleMatch[1].trim();
  } else {
    const colonExampleMatch = sanitized.match(/^(.*?)(?:\.\s*|\s+)Example\s*:\s*.*$/i);
    if (colonExampleMatch && colonExampleMatch[1].trim().length >= 20) {
      sanitized = colonExampleMatch[1].trim();
    }
  }

  sanitized = sanitized.replace(/[.]+$/, '').trim();

  const effectiveMax = Math.max(maxLen, 240);
  if (sanitized.length <= effectiveMax) {
    return isGrammaticallyCompleteOption(sanitized) ? sanitized : '';
  }

  const sentences = sanitized.match(/(?:(?:\d+(?:\.\d+)*|[A-Za-z]\.(?:[A-Za-z]\.)?|e\.g\.|i\.e\.|vs\.|Fig\.|Eq\.|No\.)|[^.!?])+[.!?]+/g);
  if (sentences && sentences.length > 0) {
    const firstSent = sentences[0].trim().replace(/[.]+$/, '');
    if (firstSent.length >= 20 && firstSent.length <= effectiveMax && isGrammaticallyCompleteOption(firstSent)) {
      return firstSent;
    }
  }

  const clauseMatch = sanitized.match(/^([^;:—–]+)[;:—–]/);
  if (
    clauseMatch &&
    clauseMatch[1].trim().length >= 25 &&
    clauseMatch[1].trim().length <= effectiveMax &&
    isGrammaticallyCompleteOption(clauseMatch[1].trim())
  ) {
    return clauseMatch[1].trim();
  }

  const sliced = sanitized.slice(0, effectiveMax);
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace >= Math.floor(effectiveMax * 0.55)) {
    const candidate = sliced.slice(0, lastSpace).trim().replace(/[,;:]+$/, '');
    if (isGrammaticallyCompleteOption(candidate)) {
      return candidate;
    }
    const prevSpace = candidate.lastIndexOf(' ');
    if (prevSpace >= Math.floor(effectiveMax * 0.45)) {
      const prevCandidate = candidate.slice(0, prevSpace).trim().replace(/[,;:]+$/, '');
      if (isGrammaticallyCompleteOption(prevCandidate)) {
        return prevCandidate;
      }
    }
  }

  return '';
}

function cleanDisplaySectionTitle(rawTitle: string): string {
  return stripSummarySourceAndPageRefs(rawTitle || '')
    .replace(/^\s*(?:section|chapter|unit|module)\s+\d+(?:\.\d+)*[:.)\s-]+/i, '')
    .replace(/^\s*\d+(?:\.\d+)*[.)]\s+(?=[A-Za-z])/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isBoilerplateExplanationText(text: string): boolean {
  return /without a separate detailed explanation|named in the (?:source )?(?:document|material)|core subject principles|primary process|secondary mechanism/i.test(
    text || ''
  );
}

function cleanTopicLabel(rawTopic: string | null | undefined, fallbackSubject: string): string {
  const base = cleanDisplaySectionTitle(rawTopic || '').trim();
  if (
    !base ||
    /^(?:page\s*\d+|p\.\s*\d+|study material|core content|document summary)$/i.test(base) ||
    /^(?:#|\/\/|\/\*|--)?\s*(?:display|print|compute|calculate|input|read|write|assign|return|declare|initialize|increment|decrement|store|prompt|set)\s+(?:the\s+)?(?:result|output|value|sum|variable|data|input|number|message|screen|console|string|total|values|numbers)\b/i.test(
      base
    )
  ) {
    return fallbackSubject || 'Core Concepts';
  }
  return stripSourceFilenameFromTitle(base) || fallbackSubject || 'Core Concepts';
}

function lcFirstPreserveAcronyms(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;
  if (
    /^[A-Z]{2,}/.test(trimmed) ||
    /^[A-Z][a-z]?(?:[₀-₉⁰-⁹]+|\d+)[+-]?(?:\b|\s|$)/.test(trimmed) ||
    /^(?:pH|pKa|mRNA|tRNA|rRNA|cDNA|ATP|ADP|DNA|RNA|NADH|NADPH|RuBisCO|CO₂|H₂O)/.test(trimmed)
  ) {
    return trimmed;
  }
  return trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
}

function ucFirst(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function normalizeOptionSurface(opt: string): string {
  return cleanAcademicProse(opt, 280)
    .replace(/^[-*•]\s+/, '')
    .replace(/[,;:\s]+$/, '')
    .trim();
}

function singularizeVerbPhrase(role: string): string {
  const trimmed = role.trim();
  const match = trimmed.match(/^([A-Za-z]+)(\s+[\s\S]+)$/);
  if (!match) return lcFirstPreserveAcronyms(trimmed);
  const first = match[1].toLowerCase();
  const rest = match[2];
  const singularMap: Record<string, string> = {
    produce: 'produces',
    synthesize: 'synthesizes',
    catalyze: 'catalyzes',
    convert: 'converts',
    break: 'breaks',
    translate: 'translates',
    capture: 'captures',
    absorb: 'absorbs',
    store: 'stores',
    regulate: 'regulates',
    transport: 'transports',
    pump: 'pumps',
    lower: 'lowers',
    degrade: 'degrades',
    modify: 'modifies',
    act: 'acts',
    release: 'releases',
    generate: 'generates',
    carry: 'carries',
    protect: 'protects',
    oxidize: 'oxidizes',
    reduce: 'reduces',
    phosphorylate: 'phosphorylates',
    split: 'splits',
    attach: 'attaches',
    inhibit: 'inhibits',
    activate: 'activates',
    encode: 'encodes',
    mediate: 'mediates',
  };
  const verbOut = singularMap[first] || first;
  return `${verbOut}${rest}`;
}

function isCleanQuizOptionSurface(cleanOpt: string): boolean {
  const trimmed = cleanOpt.trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  if (isBoilerplateExplanationText(trimmed)) return false;
  if (/^(?:I|II|III|IV|V|VI|VII|VIII|IX|X)$/i.test(trimmed)) return false;
  const openBrackets = (trimmed.match(/\[/g) || []).length;
  const closeBrackets = (trimmed.match(/\]/g) || []).length;
  if (openBrackets !== closeBrackets) return false;
  // Reject dangling discourse starters / relative fragment headers masquerading as concepts
  if (/^(?:And|Or|But|Nor|Which|That|Where|When|Because|However|Moreover|Furthermore|Therefore|Thus|For example|E\.g\.|I\.e\.)\b/i.test(trimmed)) {
    return false;
  }
  // Reject isolated generic verbs/adjectives/participles that never stand alone as academic answer choices
  if (
    words.length === 1 &&
    /^(?:efficient|simple|fast|complex|basic|general|common|various|several|requires|allows|provides|occurs|used|following|using|based|given|known|called|solving|finding|current|initial|desired|main|types|forms|steps|ways|available|multiple|divided|total|primary|secondary|oxidative|dynamic|natural|average|features|elements|sequence|combined|reduced|increased|decreased|higher|lower|different|major|minor|similar|distinct|additional|essential|associated|producing|oxidizing|converting|dividing|multiplying|analyzing|describing|explaining|greater|smaller|larger|direct|indirect|active|passive|present|absent|normal|abnormal|positive|negative|formed|produced|released|generated|converted|broken|maintained|controlled|regulated|important|necessary|specific|particular|related)$/i.test(
      words[0]
    )
  ) {
    return false;
  }
  // Reject awkward adjective-terminated fragments extracted by statistical phrase splitters
  if (
    words.length >= 2 &&
    words.length <= 4 &&
    /^(?:specialized|molecular|presynaptic|postsynaptic|ionotropic|excitatory|inhibitory|voltage-gated|structural|functional)$/i.test(
      words[words.length - 1]
    )
  ) {
    return false;
  }
  if (
    words.length <= 2 &&
    /^(?:open|opens|opened|close|closes|bind|binds|trigger|triggers|transmit|transmits|unblock|unblocks|drive|drives)$/i.test(
      words[0]
    )
  ) {
    return false;
  }
  return true;
}

function isOptionCompatible(
  candidateOption: string,
  correctAnswer: string,
  existingOptions: string[],
  forbiddenEntity = '',
  docEvidenceLower = '',
  skipEvidenceContainmentCheck = false
): boolean {
  const cleanOpt = normalizeOptionSurface(candidateOption);
  if (cleanOpt.length < 1 || cleanOpt.length > 280) return false;
  if (!isCleanQuizOptionSurface(cleanOpt)) return false;
  if (!isGrammaticallyCompleteOption(cleanOpt)) return false;

  const optLower = cleanOpt.toLowerCase();
  const ansLower = normalizeOptionSurface(correctAnswer).toLowerCase();
  if (!ansLower || optLower === ansLower) return false;
  if (
    (optLower.length >= 4 && ansLower.length >= 4) &&
    (optLower.includes(ansLower) || ansLower.includes(optLower))
  ) {
    return false;
  }

  // Enforce strict word-count & length parity so correct answer isn't visibly longer/shorter
  const ansWords = ansLower.split(/\s+/).filter(Boolean).length;
  const optWords = optLower.split(/\s+/).filter(Boolean).length;
  if (ansWords <= 3 && optWords > 7) return false;
  if (ansWords >= 7 && optWords <= 2) return false;
  if (Math.max(ansWords, optWords) > Math.max(4, Math.min(ansWords, optWords) * 2.8)) {
    return false;
  }
  if (
    Math.min(cleanOpt.length, correctAnswer.length) >= 12 &&
    Math.max(cleanOpt.length, correctAnswer.length) >
      Math.min(cleanOpt.length, correctAnswer.length) * 2.8
  ) {
    return false;
  }

  // Semantic & Grammatical parity:
  // 1) Verb-led action/function clauses must pair with verb-led or parallel clauses, not bare noun definitions
  const verbLeadRx =
    /^(?:synthesizes?|produces?|catalyzes?|converts?|breaks?|pumps?|regulates?|transports?|absorbs?|causes?|leads?|increases?|decreases?|enables?|inhibits?|activates?|maintains?|evaluates?|returns?|checks?|compares?|raises?|divides?|performs?|follows?|requires?|stores?|executes?|solves?|represents?)\b/i;
  const ansStartsWithVerb = verbLeadRx.test(ansLower);
  const optStartsWithVerb = verbLeadRx.test(optLower);
  const optStartsWithNounDef = /^(?:the|a|an)\s+[a-z]+\s+(?:that|which|of)\b/i.test(optLower);
  if (ansWords >= 5 && ansStartsWithVerb && optStartsWithNounDef) return false;
  if (ansWords <= 3 && !ansStartsWithVerb && /^(?:it|they|this|that)\s+|\b(?:is|are|was|were)\b/.test(optLower)) {
    return false;
  }
  if (ansStartsWithVerb && optWords <= 2 && !optStartsWithVerb) return false;

  // 2) Operator/code symbols keep to operator/code family (never mix raw code with long prose clauses)
  const isOperatorSymbol = (s: string) =>
    /^(?:\/\/|\*\*|%|==|!=|<=|>=|and|or|not|[+\-*/<>])$/i.test(s.trim());
  if (isOperatorSymbol(cleanOpt) !== isOperatorSymbol(correctAnswer)) {
    return false;
  }

  for (const prev of existingOptions) {
    const prevLower = normalizeOptionSurface(prev).toLowerCase();
    if (prevLower === optLower) return false;
    if (
      (prevLower.length >= 4 && optLower.length >= 4) &&
      (prevLower.includes(optLower) || optLower.includes(prevLower))
    ) {
      return false;
    }
  }

  if (forbiddenEntity) {
    const forbLower = forbiddenEntity.toLowerCase().trim();
    if (forbLower.length >= 4 && optLower.includes(forbLower)) {
      return false;
    }
  }

  // Reject distractors that actually appear verbatim inside the question's supporting evidence
  if (!skipEvidenceContainmentCheck && docEvidenceLower && cleanOpt.length >= 5) {
    const escaped = cleanOpt.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(docEvidenceLower)) {
      return false;
    }
  }

  const optTokens = contentTokens(cleanOpt);
  const ansTokens = contentTokens(correctAnswer);
  if (optTokens.size > 0 && ansTokens.size > 0) {
    const { jaccard, containment } = tokenSimilarity(optTokens, ansTokens);
    if (jaccard >= 0.54 || containment >= 0.76) return false;
  }

  return true;
}

function pickDistractorsFromPools(
  correctAnswer: string,
  pools: string[][],
  count = 3,
  forbiddenEntity = '',
  excludedEvidenceText = '',
  skipEvidenceContainmentCheck = false,
  contextHint = ''
): string[] {
  const docEvidenceLower = excludedEvidenceText.toLowerCase();
  const ansNorm = ucFirst(normalizeOptionSurface(correctAnswer));
  const ansWords = ansNorm.toLowerCase().split(/\s+/).filter(Boolean).length;
  const ctxTokens = contentTokens(`${contextHint} ${forbiddenEntity}`);

  const candidateMap = new Map<string, { text: string; score: number }>();

  pools.forEach((pool, poolIdx) => {
    const tierWeight = Math.max(4, 42 - poolIdx * 12);
    for (const raw of pool) {
      const cleaned = ucFirst(normalizeOptionSurface(raw));
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (candidateMap.has(key)) continue;

      if (
        !isOptionCompatible(
          cleaned,
          correctAnswer,
          [],
          forbiddenEntity,
          docEvidenceLower,
          skipEvidenceContainmentCheck
        )
      ) {
        continue;
      }

      const optWords = key.split(/\s+/).filter(Boolean).length;
      const wordPenalty = Math.abs(optWords - ansWords) * 4.5;
      const charPenalty = Math.abs(cleaned.length - ansNorm.length) * 0.14;
      const optTokens = contentTokens(cleaned);
      let domainMatches = 0;
      for (const tok of optTokens) {
        if (ctxTokens.has(tok)) domainMatches += 1;
      }
      const domainBonus = Math.min(24, domainMatches * 8);
      const score = tierWeight + domainBonus - wordPenalty - charPenalty;

      candidateMap.set(key, { text: cleaned, score });
    }
  });

  const ranked = Array.from(candidateMap.values()).sort((a, b) => b.score - a.score);
  const chosen: string[] = [];
  for (const item of ranked) {
    if (chosen.length >= count) break;
    if (
      isOptionCompatible(
        item.text,
        correctAnswer,
        chosen,
        forbiddenEntity,
        docEvidenceLower,
        skipEvidenceContainmentCheck
      )
    ) {
      chosen.push(item.text);
    }
  }

  return chosen;
}

// ===========================================================================
// SAFE ZERO-EVAL MATHEMATICAL FORMULA PARSER, EVALUATOR & NUMERIC SYNTHESIZER
// ===========================================================================

type MathToken =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { type: 'lparen' }
  | { type: 'rparen' };

const KNOWN_MATH_FUNCTIONS = new Set(['sqrt', 'abs', 'log10', 'log', 'ln']);
const KNOWN_MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  π: Math.PI,
  e: Math.E,
};

function normalizeFormulaCharacters(raw: string): string {
  const subMap: Record<string, string> = {
    '₀': '0',
    '₁': '1',
    '₂': '2',
    '₃': '3',
    '₄': '4',
    '₅': '5',
    '₆': '6',
    '₇': '7',
    '₈': '8',
    '₉': '9',
  };
  return raw
    .replace(/[₀-₉]/g, (c) => subMap[c] || c)
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/[−–—]/g, '-')
    .replace(/[×·•]/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitCompositeIdentifier(
  ident: string,
  knownVars: Set<string>
): string[] {
  if (
    knownVars.has(ident) ||
    KNOWN_MATH_FUNCTIONS.has(ident.toLowerCase()) ||
    ident.toLowerCase() in KNOWN_MATH_CONSTANTS ||
    ident === 'π' ||
    ident.length <= 1
  ) {
    return [ident];
  }

  // Greedy segmentation using known variable symbols first, then single chars
  const sortedKnown = Array.from(knownVars).sort((a, b) => b.length - a.length);
  const parts: string[] = [];
  let i = 0;
  while (i < ident.length) {
    let matched = '';
    for (const sym of sortedKnown) {
      if (sym.length > 0 && ident.slice(i).startsWith(sym)) {
        matched = sym;
        break;
      }
    }
    if (matched) {
      parts.push(matched);
      i += matched.length;
    } else if (/^[A-Za-zπ]$/.test(ident[i])) {
      parts.push(ident[i]);
      i += 1;
    } else {
      return [ident];
    }
  }
  return parts.length > 0 ? parts : [ident];
}

function tokenizeMathExpr(
  rawExpr: string,
  knownVarNames: Set<string> = new Set()
): MathToken[] | null {
  const norm = normalizeFormulaCharacters(rawExpr);
  if (!norm || norm.length > 120) return null;
  const rawTokens: MathToken[] = [];
  let i = 0;

  while (i < norm.length) {
    const ch = norm[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && i + 1 < norm.length && /\d/.test(norm[i + 1]))) {
      let numStr = '';
      while (i < norm.length && /[\d.]/.test(norm[i])) {
        numStr += norm[i++];
      }
      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) return null;
      rawTokens.push({ type: 'num', value: parsed });
      continue;
    }
    if (/[A-Za-zπΔ_]/.test(ch)) {
      let ident = '';
      while (i < norm.length && /[A-Za-z0-9πΔ_]/.test(norm[i])) {
        ident += norm[i++];
      }
      const segments = splitCompositeIdentifier(ident, knownVarNames);
      for (let k = 0; k < segments.length; k++) {
        if (k > 0) rawTokens.push({ type: 'op', value: '*' });
        rawTokens.push({ type: 'ident', value: segments[k] });
      }
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      rawTokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      rawTokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      rawTokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    return null;
  }

  // Insert explicit '*' for implicit multiplication (e.g., 2*(x), x*(y), (a)(b), 2π)
  const out: MathToken[] = [];
  for (let idx = 0; idx < rawTokens.length; idx++) {
    const tok = rawTokens[idx];
    if (idx > 0) {
      const prev = rawTokens[idx - 1];
      const prevIsValue = prev.type === 'num' || prev.type === 'ident' || prev.type === 'rparen';
      const curIsStartValue = tok.type === 'num' || tok.type === 'ident' || tok.type === 'lparen';
      const prevIsFnCall =
        prev.type === 'ident' &&
        KNOWN_MATH_FUNCTIONS.has(prev.value.toLowerCase()) &&
        tok.type === 'lparen';
      if (prevIsValue && curIsStartValue && !prevIsFnCall) {
        out.push({ type: 'op', value: '*' });
      }
    }
    out.push(tok);
  }
  return out;
}

export function evaluateMathFormula(
  rawExpr: string,
  bindings: Record<string, number>
): number | null {
  const knownVarSet = new Set(Object.keys(bindings));
  const tokens = tokenizeMathExpr(rawExpr, knownVarSet);
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: 'op'; value: '+' | '-' }).value;
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return Number.isFinite(left) ? left : null;
  };

  const parseTerm = (): number | null => {
    let left = parsePower();
    if (left === null) return null;
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[*/]$/)) {
      const op = (consume() as { type: 'op'; value: '*' | '/' }).value;
      const right = parsePower();
      if (right === null) return null;
      if (op === '/') {
        if (Math.abs(right) < 1e-12) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return Number.isFinite(left) ? left : null;
  };

  const parsePower = (): number | null => {
    const base = parseUnary();
    if (base === null) return null;
    if (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '^') {
      consume();
      const exp = parsePower();
      if (exp === null) return null;
      const val = Math.pow(base, exp);
      return Number.isFinite(val) ? val : null;
    }
    return base;
  };

  const parseUnary = (): number | null => {
    const tok = peek();
    if (tok?.type === 'op' && (tok.value === '-' || tok.value === '+')) {
      consume();
      const val = parseUnary();
      if (val === null) return null;
      return tok.value === '-' ? -val : val;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number | null => {
    const tok = peek();
    if (!tok) return null;

    if (tok.type === 'num') {
      consume();
      return tok.value;
    }

    if (tok.type === 'lparen') {
      consume();
      const inner = parseExpr();
      if (inner === null || peek()?.type !== 'rparen') return null;
      consume();
      return inner;
    }

    if (tok.type === 'ident') {
      consume();
      const fnName = tok.value.toLowerCase();
      if (KNOWN_MATH_FUNCTIONS.has(fnName) && peek()?.type === 'lparen') {
        consume();
        const arg = parseExpr();
        if (arg === null || peek()?.type !== 'rparen') return null;
        consume();
        if (fnName === 'sqrt') return arg >= 0 ? Math.sqrt(arg) : null;
        if (fnName === 'abs') return Math.abs(arg);
        if (fnName === 'log10' || fnName === 'log') return arg > 0 ? Math.log10(arg) : null;
        if (fnName === 'ln') return arg > 0 ? Math.log(arg) : null;
      }
      if (Object.prototype.hasOwnProperty.call(bindings, tok.value)) {
        return bindings[tok.value];
      }
      if (tok.value === 'π' || fnName === 'pi') return Math.PI;
      if (tok.value === 'e') return Math.E;
      return null;
    }

    return null;
  };

  const result = parseExpr();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  return result;
}

function formatComputedNumber(val: number): string {
  if (Math.abs(val) < 1e-10) return '0';
  const roundedInt = Math.round(val);
  if (Math.abs(val - roundedInt) < 1e-6) {
    return String(roundedInt);
  }
  const fixed2 = Number(val.toFixed(2));
  if (Math.abs(val - fixed2) < 1e-4) {
    return String(fixed2);
  }
  return String(Number(val.toFixed(3)));
}

function inferUnitFromVarDescription(meaning: string): string {
  const m = meaning.trim();
  const explicitMatch = m.match(
    /\bin\s+(kg|g|mg|m\/s²|m\/s\^2|m\/s|km\/h|m|cm|mm|km|s|ms|min|h|N|J|kJ|W|kW|V|mV|A|mA|Ω|ohm|C|K|°C|mol|L|mL|M|Pa|kPa|Hz)\b/i
  );
  if (explicitMatch) {
    return explicitMatch[1].replace('ohm', 'Ω').replace('^2', '²');
  }
  const parenMatch = m.match(/\((kg|g|m\/s²|m\/s|m|s|N|J|W|V|A|Ω|C|K|mol|L|M|Pa|Hz|%)\)/i);
  return parenMatch ? parenMatch[1] : '';
}

function inferFormulaResultUnit(
  formulaName: string,
  lhsSymbol: string,
  varUnits: Record<string, string>
): string {
  const joinedUnits = Object.values(varUnits).join(' ').toLowerCase();
  const nameLower = `${formulaName} ${lhsSymbol}`.toLowerCase();

  if (/\b(?:kinetic energy|potential energy|energy|work)\b/.test(nameLower) || /^(?:ke|pe|w)$/i.test(lhsSymbol)) {
    if (joinedUnits.includes('kg') || joinedUnits.includes('n') || joinedUnits.includes('m/s')) {
      return 'J';
    }
  }
  if (/\bforce\b/.test(nameLower) || lhsSymbol === 'F') {
    if (joinedUnits.includes('kg') && joinedUnits.includes('m/s')) return 'N';
  }
  if (/\bpower\b/.test(nameLower) || lhsSymbol === 'P') {
    if ((joinedUnits.includes('v') && joinedUnits.includes('a')) || joinedUnits.includes('j')) return 'W';
  }
  if (/\bvoltage\b|\bpotential difference\b/.test(nameLower) || lhsSymbol === 'V') {
    if (joinedUnits.includes('a') && joinedUnits.includes('Ω'.toLowerCase())) return 'V';
  }
  if (/\bmomentum\b/.test(nameLower) || lhsSymbol === 'p') {
    if (joinedUnits.includes('kg') && joinedUnits.includes('m/s')) return 'kg·m/s';
  }
  if (/\bvelocity\b|\bspeed\b/.test(nameLower) || lhsSymbol === 'v') {
    if (joinedUnits.includes('m') && joinedUnits.includes('s')) return 'm/s';
  }
  if (/\bacceleration\b/.test(nameLower) || lhsSymbol === 'a') {
    if (joinedUnits.includes('m/s') || joinedUnits.includes('kg')) return 'm/s²';
  }
  return '';
}

function parseNumericAndUnit(label: string): { num: number; unit: string } | null {
  const m = label.trim().match(/^(-?\d+(?:\.\d+)?)\s*(.*)$/);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return null;
  return { num, unit: m[2].trim() };
}

function buildFormulaCalculationCandidate(
  formula: DocumentIntelligenceProfile['formulas'][number],
  topicTag: string
): QuizCandidate | null {
  if (formula.isChemicalReaction) return null;
  const eqParts = normalizeFormulaCharacters(formula.expressionOrStructure).split('=');
  if (eqParts.length !== 2) return null;

  const lhs = eqParts[0].trim();
  const rhs = eqParts[1].trim();
  if (!lhs || !rhs || lhs.length > 18 || rhs.length > 60) return null;
  if (/[→⇌<>≤≥∫∑]|d[A-Za-z]\/d[A-Za-z]/.test(rhs)) return null;

  // Collect free variables in RHS
  const declaredSymbols = new Set(formula.variables.map((v) => v.symbol.trim()).filter(Boolean));
  const preliminaryTokens = tokenizeMathExpr(rhs, declaredSymbols);
  if (!preliminaryTokens) return null;

  const rhsVars: string[] = [];
  for (const tok of preliminaryTokens) {
    if (tok.type !== 'ident') continue;
    const lower = tok.value.toLowerCase();
    if (KNOWN_MATH_FUNCTIONS.has(lower) || lower in KNOWN_MATH_CONSTANTS || tok.value === 'π') {
      continue;
    }
    if (tok.value === lhs) continue; // skip self-referential expressions
    if (!rhsVars.includes(tok.value)) rhsVars.push(tok.value);
  }

  if (rhsVars.length < 1 || rhsVars.length > 4) return null;

  // Choose clean deterministic non-degenerate integer inputs (avoid 0, 1, and avoid 2 on squared variables where x^2 == 2x)
  const valuePool = [3, 4, 5, 6, 8, 10, 12];
  const bindings: Record<string, number> = {};
  const varUnits: Record<string, string> = {};
  const varLabels: Record<string, string> = {};

  rhsVars.forEach((sym, idx) => {
    const h = deterministicHashInt(`${formula.expressionOrStructure}:${sym}:${idx}`);
    let picked = valuePool[(h + idx) % valuePool.length];
    // Prevent repeated identical values across variables so mis-assigned operations are distinguishable
    while (Object.values(bindings).includes(picked)) {
      picked += 1;
    }
    bindings[sym] = picked;
    const vMeta = formula.variables.find((v) => v.symbol.trim() === sym);
    const unit = vMeta ? inferUnitFromVarDescription(vMeta.meaning) : '';
    varUnits[sym] = unit;
    varLabels[sym] = vMeta ? cleanAcademicProse(vMeta.meaning.replace(/\bin\s+[\w/²]+$/i, ''), 42) : sym;
  });

  const exactVal = evaluateMathFormula(rhs, bindings);
  if (exactVal === null || !Number.isFinite(exactVal) || Math.abs(exactVal) > 1e6) return null;

  const formattedVal = formatComputedNumber(exactVal);
  const parsedFormatted = Number(formattedVal);
  if (!Number.isFinite(parsedFormatted) || Math.abs(parsedFormatted - exactVal) > 1e-4) {
    return null;
  }

  const outUnit = inferFormulaResultUnit(formula.name, lhs, varUnits);
  const unitSuffix = outUnit ? ` ${outUnit}` : '';
  const correctAnswer = `${formattedVal}${unitSuffix}`;

  // Construct plausible mathematical error-mode distractors (forgot exponent, wrong operator, scale mistake)
  const rawErrorValues: number[] = [];
  const normRhs = normalizeFormulaCharacters(rhs);

  if (/\^2/.test(normRhs)) {
    const noExpVal = evaluateMathFormula(normRhs.replace(/\^2/g, ''), bindings);
    if (noExpVal !== null) rawErrorValues.push(noExpVal);
    const cubeVal = evaluateMathFormula(normRhs.replace(/\^2/g, '^3'), bindings);
    if (cubeVal !== null) rawErrorValues.push(cubeVal);
  }
  if (/^0\.5\b/.test(normRhs)) {
    const noHalf = evaluateMathFormula(normRhs.replace(/^0\.5\s*\*?\s*/, ''), bindings);
    if (noHalf !== null) rawErrorValues.push(noHalf);
    const doubled = evaluateMathFormula(normRhs.replace(/^0\.5/, '2'), bindings);
    if (doubled !== null) rawErrorValues.push(doubled);
  }
  if (normRhs.includes('/')) {
    const mulSwap = evaluateMathFormula(normRhs.replace('/', '*'), bindings);
    if (mulSwap !== null) rawErrorValues.push(mulSwap);
  } else if (normRhs.includes('*')) {
    const divSwap = evaluateMathFormula(normRhs.replace('*', '/'), bindings);
    if (divSwap !== null) rawErrorValues.push(divSwap);
    const addSwap = evaluateMathFormula(normRhs.replace(/\*/g, '+'), bindings);
    if (addSwap !== null) rawErrorValues.push(addSwap);
  }

  // Deterministic proportional fallbacks if fewer than 3 unique error-mode results were generated
  rawErrorValues.push(exactVal * 2, exactVal / 2, exactVal + (exactVal >= 10 ? 4 : 2), exactVal * 4);

  const distractors: string[] = [];
  for (const candNum of rawErrorValues) {
    if (distractors.length >= 3) break;
    if (!Number.isFinite(candNum)) continue;
    if (exactVal > 0 && candNum <= 0) continue;
    if (Math.abs(candNum - exactVal) < 1e-4) continue;
    const fStr = formatComputedNumber(candNum);
    if (Number(fStr) === Number(formattedVal)) continue;
    const label = `${fStr}${unitSuffix}`;
    if (!distractors.includes(label) && label !== correctAnswer) {
      distractors.push(label);
    }
  }
  if (distractors.length < 3) return null;

  const givenList = rhsVars.map((sym) => {
    const u = varUnits[sym] ? ` ${varUnits[sym]}` : '';
    const desc = varLabels[sym] && varLabels[sym] !== sym ? `${varLabels[sym]} (${sym})` : sym;
    return `${desc} = ${bindings[sym]}${u}`;
  });

  const substitutedStr = rhsVars.reduce((exprAcc, sym) => {
    const esc = sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return exprAcc.replace(new RegExp(`\\b${esc}\\b`, 'g'), String(bindings[sym]));
  }, normRhs);

  const workedSteps = `Using ${formula.expressionOrStructure}, substitute ${rhsVars
    .map((s) => `${s} = ${bindings[s]}`)
    .join(' and ')}: ${lhs} = ${substitutedStr} = ${correctAnswer}`;

  return {
    idKey: `formula-calc:${formula.name.toLowerCase()}:${lhs.toLowerCase()}`,
    questionCategory: 'problem_solving',
    cognitiveBand: 'application',
    optionKind: 'numeric_calculation',
    topicTag,
    pageNumber: formula.pageNumber,
    question: `Using ${formula.name} (${formula.expressionOrStructure}), calculate the value of ${lhs} when ${givenList.join(' and ')}?`,
    correctAnswer,
    distractors,
    evidenceText: formula.sourceText,
    whyExplanation: workedSteps,
    contrastHint: 'Alternative values reflect common mistakes such as omitting an exponent, dropping a leading factor, or reversing multiplication/division.',
    factTokens: contentTokens(`${formula.name} calculate ${lhs} ${rhsVars.join(' ')}`),
    salience: formula.salience * 1.38,
    mathVerification: {
      lhsSymbol: lhs,
      rhsExpr: rhs,
      bindings,
      unitLabel: outUnit,
      expectedNumeric: exactVal,
      workedSteps,
    },
  };
}

function generateEquationDistractors(expr: string, allFormulas: string[]): string[] {
  const candidates: string[] = [];

  for (const other of allFormulas) {
    if (other !== expr) candidates.push(other);
  }

  if (expr.includes(' + ')) candidates.push(expr.replace(' + ', ' - '));
  if (expr.includes(' - ')) candidates.push(expr.replace(' - ', ' + '));
  if (/²/.test(expr)) {
    candidates.push(expr.replace(/²/g, ''));
    candidates.push(expr.replace(/²/g, '³'));
  }
  if (/0\.5/.test(expr)) {
    candidates.push(expr.replace(/0\.5/g, '2'));
    candidates.push(expr.replace(/0\.5/g, '1.5'));
  }
  if (/\bma\b/.test(expr)) {
    candidates.push(expr.replace(/\bma\b/, 'm / a'));
    candidates.push(expr.replace(/\bma\b/, 'm + a'));
  }
  if (/^[A-Za-zΔ_]+\s*=\s*[A-Za-z0-9Δ_]+\s*\*\s*[A-Za-z0-9Δ_]+/.test(expr)) {
    candidates.push(expr.replace('*', '/'));
  }
  if (/→/.test(expr)) {
    const parts = expr.split('→').map((p) => p.trim());
    if (parts.length === 2) {
      candidates.push(`${parts[1]} → ${parts[0]}`);
      candidates.push(`${parts[0]} → 2 ${parts[1]}`);
    }
  }
  if (/\b2([A-Z])/.test(expr)) candidates.push(expr.replace(/\b2([A-Z])/, '3$1'));
  if (/= -log/.test(expr)) {
    candidates.push(expr.replace('= -log', '= log'));
    candidates.push(expr.replace('= -log', '= 1 / log'));
  }
  if (/=\s*([A-Za-z]{2,3})$/.test(expr)) {
    const rhs = expr.split('=')[1].trim();
    const lhs = expr.split('=')[0].trim();
    if (rhs.length >= 2) {
      candidates.push(`${lhs} = ${rhs[0]} / ${rhs.slice(1)}`);
      candidates.push(`${lhs} = ${rhs}²`);
    }
  }

  const out: string[] = [];
  for (const c of candidates) {
    const clean = c.trim();
    if (
      clean &&
      clean.toLowerCase() !== expr.toLowerCase() &&
      !out.some((o) => o.toLowerCase() === clean.toLowerCase())
    ) {
      out.push(clean);
    }
    if (out.length >= 3) break;
  }
  return out;
}

function generateQuantityDistractors(qty: string, otherQuantities: string[]): string[] {
  const results: string[] = [];
  const sameUnitMatch = qty.match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
  const targetUnit = sameUnitMatch ? sameUnitMatch[2].trim().toLowerCase() : '';

  for (const o of otherQuantities) {
    if (o.toLowerCase() === qty.toLowerCase()) continue;
    if (!targetUnit || o.toLowerCase().endsWith(targetUnit)) {
      results.push(o);
    }
    if (results.length >= 3) return results;
  }

  if (sameUnitMatch) {
    const num = parseFloat(sameUnitMatch[1]);
    const suffix = sameUnitMatch[2] ? ` ${sameUnitMatch[2].trim()}` : '';
    const hasDecimal = sameUnitMatch[1].includes('.');
    const isPercent = suffix.trim() === '%';
    const fmt = (n: number) =>
      hasDecimal ? n.toFixed(2).replace(/\.00$/, '') : String(Math.round(n));

    if (!Number.isNaN(num) && num > 0) {
      const rawVariants = [num * 2, Math.max(1, num / 2), num + (num >= 10 ? 5 : 2)];
      for (const rv of rawVariants) {
        if (isPercent && rv > 100) continue;
        const label = `${fmt(rv)}${suffix}`;
        if (label !== qty && !results.includes(label)) {
          results.push(label);
        }
      }
      if (isPercent && results.length < 3) {
        for (const fallbackPct of [
          Math.max(1, num - 15),
          Math.min(99, num + 15),
          Math.max(1, num - 25),
        ]) {
          const label = `${fmt(fallbackPct)}${suffix}`;
          if (label !== qty && !results.includes(label)) results.push(label);
        }
      }
    }
  }

  return results.slice(0, 3);
}

// ===========================================================================
// INDEPENDENT ANSWER SOLVER & MULTI-PASS VERIFICATION GATE
// ===========================================================================

function independentlyVerifyCandidate(
  cand: QuizCandidate,
  profile: DocumentIntelligenceProfile
): QuizCandidate | null {
  const cleanQ = cleanAcademicProse(cand.question, 290);
  if (cleanQ.length < 22 || !/[?]$/.test(cleanQ)) return null;

  // Reject dangling fragments, mechanical fill-in-the-blank prompts, PDF markers, or file references
  const isClozeCandidate = cand.idKey.startsWith('quant:');
  if (
    /accurately completes the principle/i.test(cleanQ) ||
    /(?:\.\.\.|…|\[Page|Page \d+|\.(?:pdf|docx?|txt)\b)/i.test(cleanQ) ||
    (!isClozeCandidate && /__/.test(cleanQ))
  ) {
    return null;
  }

  const normalizedCorrect = ucFirst(normalizeOptionSurface(cand.correctAnswer));
  if (normalizedCorrect.length < 1 || normalizedCorrect.length > 280) return null;
  if (!isCleanQuizOptionSurface(normalizedCorrect)) return null;
  if (!isGrammaticallyCompleteOption(normalizedCorrect)) return null;

  // Stem leak guard: prevent verbatim giving away the exact answer inside question stem
  if (cand.stemLeakGuard && cand.stemLeakGuard.length >= 5) {
    const escaped = cand.stemLeakGuard.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(cleanQ)) {
      return null;
    }
  }

  const cleanDistractors: string[] = [];
  for (const d of cand.distractors) {
    const normD = ucFirst(normalizeOptionSurface(d));
    if (!normD) continue;
    if (normD.length > 280) continue;
    if (!isGrammaticallyCompleteOption(normD)) continue;
    if (normD.toLowerCase() === normalizedCorrect.toLowerCase()) continue;
    if (cleanDistractors.some((x) => x.toLowerCase() === normD.toLowerCase())) continue;
    cleanDistractors.push(normD);
  }
  if (cleanDistractors.length < 3) return null;

  const allFour = [normalizedCorrect, ...cleanDistractors.slice(0, 3)];

  // Pass 1: Pairwise dissimilarity & length-parity gate across all 4 options
  const wordCounts = allFour.map((o) => o.split(/\s+/).filter(Boolean).length);
  const minW = Math.min(...wordCounts);
  const maxW = Math.max(...wordCounts);
  if (maxW > Math.max(5, minW * 3.1)) return null;

  const isNumericKind =
    cand.optionKind === 'numeric_calculation' || cand.optionKind === 'quantity_value';

  for (let i = 0; i < allFour.length; i++) {
    for (let j = i + 1; j < allFour.length; j++) {
      const a = allFour[i].toLowerCase();
      const b = allFour[j].toLowerCase();
      if (a === b) return null;
      if (!isNumericKind) {
        if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) return null;
        const sim = tokenSimilarity(contentTokens(a), contentTokens(b));
        if (sim.jaccard >= 0.58 || sim.containment >= 0.8) return null;
      }
    }
  }

  // Pass 2: Independent Mathematical Re-Solve Verification
  if (cand.mathVerification) {
    const mv = cand.mathVerification;
    const recomputed = evaluateMathFormula(mv.rhsExpr, mv.bindings);
    if (recomputed === null || !Number.isFinite(recomputed)) return null;

    const parsedAnswer = parseNumericAndUnit(normalizedCorrect);
    if (!parsedAnswer) return null;
    if (Math.abs(parsedAnswer.num - recomputed) > 1e-2) return null;
    if (mv.unitLabel && parsedAnswer.unit.toLowerCase() !== mv.unitLabel.toLowerCase()) {
      return null;
    }

    // Confirm all input variable values are explicitly stated inside the question stem
    for (const [sym, val] of Object.entries(mv.bindings)) {
      if (!cleanQ.includes(`${sym} = ${val}`) && !cleanQ.includes(`(${sym}) = ${val}`)) {
        return null;
      }
    }

    // Confirm every distractor parses cleanly and NONE equal the true solution
    for (const dist of cleanDistractors.slice(0, 3)) {
      const parsedDist = parseNumericAndUnit(dist);
      if (!parsedDist) return null;
      if (Math.abs(parsedDist.num - recomputed) <= 1e-4) return null;
    }
  }

  // Pass 3: Independent Table / Data Verification
  if (cand.tableVerification) {
    const tv = cand.tableVerification;
    const matchingTable = profile.tables.find((t) => t.title === tv.tableTitle);
    if (!matchingTable) return null;

    if (tv.mode === 'lookup') {
      const rowMatch = matchingTable.rows.filter(
        (r) => r[0]?.toLowerCase() === (tv.targetRowLabel || '').toLowerCase()
      );
      if (rowMatch.length !== 1) return null;
      const actualCell = ucFirst(normalizeOptionSurface(rowMatch[0][tv.columnIndex] || ''));
      if (actualCell.toLowerCase() !== normalizedCorrect.toLowerCase()) return null;
    } else {
      const numericRows: Array<{ label: string; val: number }> = [];
      for (const r of matchingTable.rows) {
        const parsed = parseNumericAndUnit(r[tv.columnIndex] || '');
        if (parsed) numericRows.push({ label: ucFirst(normalizeOptionSurface(r[0] || '')), val: parsed.num });
      }
      if (numericRows.length < 4) return null;
      const sorted = [...numericRows].sort((a, b) => (tv.mode === 'max' ? b.val - a.val : a.val - b.val));
      if (sorted[0].val === sorted[1].val) return null; // tie = ambiguous
      if (sorted[0].label.toLowerCase() !== normalizedCorrect.toLowerCase()) return null;
    }
  }

  // Pass 4: Independent Classification Mutual-Exclusivity Verification
  if (cand.classificationMeta) {
    const meta = cand.classificationMeta;
    const catLower = meta.category.toLowerCase();
    const categoryMembers = new Set(
      profile.classifications
        .filter((c) => c.category.toLowerCase() === catLower)
        .flatMap((c) => c.members.map((m) => m.toLowerCase()))
    );
    if (categoryMembers.size === 0) return null;

    if (meta.isExcept) {
      // Correct answer MUST NOT be a member; all 3 distractors MUST be verified members
      if (categoryMembers.has(normalizedCorrect.toLowerCase())) return null;
      for (const dist of cleanDistractors.slice(0, 3)) {
        if (!categoryMembers.has(dist.toLowerCase())) return null;
      }
    } else {
      // Correct answer MUST be a member; NO distractor may be a member
      if (!categoryMembers.has(normalizedCorrect.toLowerCase())) return null;
      for (const dist of cleanDistractors.slice(0, 3)) {
        if (categoryMembers.has(dist.toLowerCase())) return null;
      }
    }
  }

  const cleanEvidence = cleanAcademicProse(cand.evidenceText, 240);
  if (cleanEvidence.length < 18) return null;

  const cleanWhy = cleanAcademicProse(cand.whyExplanation, 260) || cleanEvidence;
  if (
    cleanWhy.length < 18 ||
    /^(?:Key property of|Alternatives such as)\b/i.test(cleanWhy)
  ) {
    return null;
  }

  return {
    ...cand,
    question: cleanQ,
    correctAnswer: normalizedCorrect,
    distractors: cleanDistractors.slice(0, 3),
    evidenceText: cleanEvidence,
    whyExplanation: cleanWhy,
  };
}

const PRINCIPLE_VERB_REGEX =
  /^([A-Z][A-Za-z0-9₀-₉()'/-]*(?:\s+[A-Za-z0-9₀-₉()'/-]+){0,5}?)\s+(enables|requires|maintains|depends on|regulates|controls|governs|determines|produces|equals?|includes?|causes?|leads?\s+to|results?\s+in|facilitates|prevents|reduces|increases|converts|transfers|stores|transmits|transmit|opens|open|closes|close|binds|bind|triggers|trigger|activates|activate|unblocks|unblock|drives|drive|underlies|underlie|generates|generate|mediates|mediate|releases|release|stimulates|stimulate|inhibits|inhibit|transports|transport|catalyzes|catalyze|synthesizes|synthesize|operates?|communicates?|occurs?|follows?|consists?|comprises?|involves?|exhibits?|demonstrates?|provides?|serves?|acts?|is driven by|is maintained by|is mediated by|is governed by|is characterized by|is caused by|is|are)\s+(.{18,145})$/i;

function synthesizePrincipleQuestionFromUnit(
  unitText: string,
  _subjectArea: string,
  allDescriptions: string[],
  _allEntityNames: string[],
  _subjectPeers: string[],
  topicTag: string,
  pageNumber: number | null,
  salience: number,
  fingerprint: string,
  tokens: Set<string>
): QuizCandidate | null {
  const clean = cleanAcademicProse(stripBoilerplatePrefix(unitText), 175);
  if (clean.length < 34 || /[=→⇌]/.test(clean)) return null;

  const subjVerbMatch = clean.match(PRINCIPLE_VERB_REGEX);
  if (subjVerbMatch) {
    const subj = subjVerbMatch[1].trim();
    const verb = subjVerbMatch[2].trim().toLowerCase();
    const predicate = cleanAcademicProse(subjVerbMatch[3], 130);
    if (
      subj.length >= 3 &&
      predicate.length >= 18 &&
      !/^(?:it|this|that|they|these|those|which|there|such|however|moreover|consequently|additionally)$/i.test(subj) &&
      !/\bto$/i.test(subj)
    ) {
      const isCopula = verb === 'is' || verb === 'are';
      const normalizedPredicate = isCopula
        ? predicate.replace(/^(?:a|an|the)\s+/i, (m) => m.toLowerCase())
        : lcFirstPreserveAcronyms(predicate);
      const answer = isCopula
        ? ucFirst(normalizedPredicate)
        : ucFirst(`${verb} ${normalizedPredicate}`);
      if (answer.length < 18) return null;

      const distractors = pickDistractorsFromPools(
        answer,
        [allDescriptions],
        3,
        subj,
        clean,
        false,
        `${topicTag} ${clean}`
      );
      if (distractors.length === 3) {
        return {
          idKey: `synth-sv:${fingerprint.slice(0, 32)}`,
          questionCategory: 'conceptual',
          cognitiveBand: 'comprehension',
          optionKind: 'function_clause',
          topicTag,
          pageNumber,
          question: isCopula
            ? `Within ${topicTag}, which description accurately characterizes ${subj}?`
            : `Within ${topicTag}, which mechanism or role accurately corresponds to ${subj}?`,
          correctAnswer: answer,
          distractors,
          evidenceText: clean,
          whyExplanation: `${subj} ${verb} ${lcFirstPreserveAcronyms(predicate)}.`,
          factTokens: tokens,
          salience: salience * 0.96,
          stemLeakGuard: predicate.length >= 12 ? predicate.slice(0, 18) : undefined,
        };
      }
    }
  }

  return null;
}

function buildCandidatesFromProfile(
  profile: DocumentIntelligenceProfile,
  hierarchy: KnowledgeHierarchy
): QuizCandidate[] {
  const candidates: QuizCandidate[] = [];
  const subjectPeers = getSubjectPeerTerms(profile.subjectArea);

  const GENERIC_NON_ENTITY_WORDS = new Set([
    'using', 'based', 'given', 'known', 'called', 'allows', 'makes', 'takes', 'gives',
    'follows', 'means', 'refers', 'between', 'through', 'within', 'several', 'various',
    'first', 'second', 'third', 'other', 'another', 'example', 'process', 'steps', 'types',
    'forms', 'solving', 'finding', 'current', 'initial', 'desired', 'main', 'lack', 'clear',
    'single', 'common', 'general', 'shown', 'require', 'include', 'provides', 'often',
    'typically', 'primarily', 'mainly', 'usually', 'always', 'never', 'simple', 'complex',
    'efficient', 'effective', 'basic', 'specific', 'certain', 'important', 'following',
    'available', 'multiple', 'divided', 'total', 'primary', 'secondary', 'oxidative',
    'dynamic', 'natural', 'average', 'features', 'elements', 'sequence', 'different',
    'higher', 'lower', 'greater', 'smaller', 'larger', 'final', 'direct', 'indirect',
    'active', 'passive', 'present', 'absent', 'normal', 'abnormal', 'positive', 'negative',
    'major', 'minor', 'similar', 'distinct', 'additional', 'essential', 'necessary',
    'related', 'associated', 'combined', 'formed', 'produced', 'released', 'generated',
    'converted', 'broken', 'reduced', 'increased', 'decreased', 'maintained', 'controlled',
    'regulated', 'producing', 'oxidizing', 'converting', 'dividing', 'analyzing', 'describing',
  ]);
  const frequentDocNouns = Array.from(profile.globalTermFreq.entries())
    .filter(([w]) => w.length >= 5 && /^[a-z][a-z-]+$/.test(w) && !GENERIC_NON_ENTITY_WORDS.has(w))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50)
    .map(([w]) => ucFirst(w));

  const allEntityNames = Array.from(
    new Set([
      ...profile.definitions.map((d) => d.term),
      ...profile.structureFunctions.map((sf) => sf.entity),
      ...profile.classifications.flatMap((c) => c.members),
      ...profile.keyTerminology.filter(
        (kt) => !GENERIC_NON_ENTITY_WORDS.has(kt.toLowerCase().trim()) && isCleanQuizOptionSurface(kt)
      ),
      ...profile.keyPhrases.filter((kp) => isCleanQuizOptionSurface(kp)),
      ...frequentDocNouns,
    ])
  ).filter((t) => t.length >= 3 && t.length <= 52 && isCleanQuizOptionSurface(t));

  const unitPredicateFallbacks: string[] = [];
  for (const u of profile.units.slice(0, 80)) {
    const cleanU = cleanAcademicProse(stripBoilerplatePrefix(u.formattedText), 160);
    const m = cleanU.match(PRINCIPLE_VERB_REGEX);
    if (m && !/\bto$/i.test(m[1].trim())) {
      const verb = m[2].toLowerCase();
      const pred = cleanAcademicProse(m[3], 130);
      if (pred.length >= 16) {
        unitPredicateFallbacks.push(
          verb === 'is' || verb === 'are'
            ? ucFirst(pred)
            : ucFirst(`${verb} ${lcFirstPreserveAcronyms(pred)}`)
        );
      }
    }
  }

  const allDefinitionClauses = Array.from(
    new Set([
      ...profile.definitions.map((d) => ucFirst(cleanAcademicProse(d.rawDefinition, 260))),
      ...profile.classifications.flatMap((c) =>
        c.types
          .filter((t) => !isBoilerplateExplanationText(t.explanation))
          .map((t) => ucFirst(cleanAcademicProse(t.explanation, 260)))
      ),
    ])
  ).filter((d) => d.length >= 16 && !isBoilerplateExplanationText(d));

  const allFunctionClauses = Array.from(
    new Set([
      ...profile.structureFunctions.map((sf) =>
        ucFirst(cleanAcademicProse(sf.roleOrFunction, 260))
      ),
      ...profile.characteristics.map((ch) => ucFirst(cleanAcademicProse(ch.statement, 260))),
      ...unitPredicateFallbacks,
    ])
  ).filter((d) => d.length >= 16);

  const allCausalClauses = Array.from(
    new Set(profile.causeEffects.map((ce) => ucFirst(cleanAcademicProse(ce.effect, 260))))
  ).filter((d) => d.length >= 14);

  const allDescriptions = Array.from(
    new Set([...allDefinitionClauses, ...allFunctionClauses, ...allCausalClauses])
  ).filter((d) => d.length >= 16);

  const allCauses = Array.from(
    new Set(profile.causeEffects.map((ce) => ucFirst(cleanAcademicProse(ce.cause, 260))))
  ).filter((c) => c.length >= 10);

  const allStepActions = profile.processes.flatMap((p) =>
    p.steps.map((s) => ucFirst(cleanAcademicProse(s.rawText, 260)))
  ).filter((s) => s.length >= 12);

  // =========================================================================
  // 1. DEFINITION & CONCEPT IDENTIFICATION (Knowledge & Comprehension)
  // =========================================================================
  profile.definitions.forEach((def, idx) => {
    const cleanDef = cleanAcademicProse(def.rawDefinition, 260);
    if (cleanDef.length < 18) return;
    const topicTag = cleanTopicLabel(def.sectionHeading, profile.subjectArea);

    const termDistractors = pickDistractorsFromPools(
      def.term,
      [
        profile.definitions.map((d) => d.term),
        profile.structureFunctions.map((sf) => sf.entity),
        profile.keyTerminology,
        subjectPeers,
        frequentDocNouns,
      ],
      3,
      def.term,
      def.sourceText,
      false,
      `${topicTag} ${cleanDef}`
    );

    if (termDistractors.length === 3) {
      const defStems = [
        `In ${topicTag}, which concept is defined as ${lcFirstPreserveAcronyms(cleanDef)}?`,
        `Which term accurately refers to ${lcFirstPreserveAcronyms(cleanDef)}?`,
        `An academic source describes "${lcFirstPreserveAcronyms(cleanDef)}." Which term does this define?`,
      ];
      candidates.push({
        idKey: `def-term:${def.term.toLowerCase()}`,
        questionCategory: 'definition',
        cognitiveBand: 'knowledge',
        optionKind: 'entity_term',
        topicTag,
        pageNumber: def.pageNumber,
        question: defStems[idx % defStems.length],
        correctAnswer: def.term,
        distractors: termDistractors,
        evidenceText: def.sourceText,
        whyExplanation: `${def.term} is defined as ${lcFirstPreserveAcronyms(cleanDef)}.`,
        factTokens: contentTokens(def.sourceText),
        salience: def.salience * 1.25,
        stemLeakGuard: def.term,
      });
    }

    const sameTopicDefs = profile.definitions
      .filter(
        (d) =>
          d.term.toLowerCase() !== def.term.toLowerCase() &&
          cleanTopicLabel(d.sectionHeading, profile.subjectArea) === topicTag
      )
      .map((d) => ucFirst(cleanAcademicProse(d.rawDefinition, 260)));
    const sameTopicChars = profile.characteristics
      .filter((c) => cleanTopicLabel(c.sectionHeading, profile.subjectArea) === topicTag)
      .map((c) => ucFirst(cleanAcademicProse(c.statement, 260)));
    const localDescriptions = Array.from(
      new Set([...sameTopicDefs, ...sameTopicChars])
    ).filter((d) => d.length >= 16);

    const defOption = ucFirst(cleanAcademicProse(def.rawDefinition, 260));
    if (defOption.length >= 18) {
      const descDistractors = pickDistractorsFromPools(
        defOption,
        [localDescriptions, allDefinitionClauses, allDescriptions],
        3,
        def.term,
        def.sourceText,
        false,
        `${topicTag} ${def.term}`
      );
      if (descDistractors.length === 3) {
        const conceptStems = [
          `Which statement best explains the underlying concept of ${def.term}?`,
          `What best characterizes ${def.term} within ${topicTag}?`,
        ];
        candidates.push({
          idKey: `term-def:${def.term.toLowerCase()}`,
          questionCategory: 'conceptual',
          cognitiveBand: 'comprehension',
          optionKind: 'definition_clause',
          topicTag,
          pageNumber: def.pageNumber,
          question: conceptStems[idx % conceptStems.length],
          correctAnswer: defOption,
          distractors: descDistractors,
          evidenceText: def.sourceText,
          whyExplanation: `By definition, ${def.term} refers to ${lcFirstPreserveAcronyms(defOption)}.`,
          factTokens: contentTokens(def.sourceText),
          salience: def.salience * 1.18,
        });
      }
    }
  });

  // =========================================================================
  // 2. STRUCTURE-FUNCTION & COUNTERFACTUAL DISRUPTION SCENARIOS
  // =========================================================================
  profile.structureFunctions.forEach((sf, idx) => {
    const cleanRole = ucFirst(cleanAcademicProse(sf.roleOrFunction, 145));
    if (cleanRole.length < 16) return;
    const topicTag = cleanTopicLabel(sf.sectionHeading, profile.subjectArea);

    const roleDistractors = pickDistractorsFromPools(
      cleanRole,
      [
        profile.structureFunctions.map((other) =>
          ucFirst(cleanAcademicProse(other.roleOrFunction, 145))
        ),
        allFunctionClauses,
        allDescriptions,
      ],
      3,
      sf.entity
    );

    if (roleDistractors.length === 3) {
      candidates.push({
        idKey: `sf-role:${sf.entity.toLowerCase()}`,
        questionCategory: 'conceptual',
        cognitiveBand: 'comprehension',
        optionKind: 'function_clause',
        topicTag,
        pageNumber: sf.pageNumber,
        question:
          idx % 2 === 0
            ? `What is the primary functional role of ${sf.entity} within ${topicTag}?`
            : `Which statement accurately describes the action performed by ${sf.entity}?`,
        correctAnswer: cleanRole,
        distractors: roleDistractors,
        evidenceText: sf.statement,
        whyExplanation: `${sf.entity} ${lcFirstPreserveAcronyms(cleanRole)}.`,
        factTokens: contentTokens(sf.statement),
        salience: sf.salience * 1.24,
      });

      const toInfinitivePhrase = (phrase: string): string => {
        const lowerLead = lcFirstPreserveAcronyms(phrase);
        const match = lowerLead.match(/^([a-z-]+)(\s+.*)$/);
        if (!match) return lowerLead;
        const [, rawVerb, rest] = match;
        let base = rawVerb;
        if (rawVerb === 'is' || rawVerb === 'are') base = 'be';
        else if (rawVerb === 'has') base = 'have';
        else if (rawVerb === 'does') base = 'do';
        else if (/[^aeiou]ies$/.test(rawVerb) && rawVerb.length > 4) {
          base = `${rawVerb.slice(0, -3)}y`;
        } else if (/(?:ches|shes|xes|zes|sses)$/.test(rawVerb)) {
          base = rawVerb.slice(0, -2);
        } else if (
          rawVerb.endsWith('s') &&
          !rawVerb.endsWith('ss') &&
          !rawVerb.endsWith('us') &&
          !rawVerb.endsWith('is') &&
          rawVerb.length > 3
        ) {
          base = rawVerb.slice(0, -1);
        }
        return `${base}${rest}`;
      };

      const impairedTarget = cleanAcademicProse(
        cleanRole.replace(
          /^(?:produces?|synthesizes?|catalyzes?|converts?|breaks?\s+down|regulates?|transports?|pumps?|generates?|captures?|absorbs?|phosphorylates?|oxidizes?|reduces?)\s+/i,
          ''
        ),
        120
      );
      const isNonBioAbstractEntity =
        /\b(?:Computer Science|Programming|Software Engineering|Mathematics|Statistics|History|Economics)\b/i.test(
          profile.subjectArea
        ) ||
        /^(?:Python|Java|C\+\+|JavaScript|HTML|CSS|SQL|Pseudocode|Algorithms?|Heuristics?|Divide and conquer|Dynamic programming|Greedy selection|Digital computers|Flowcharts?)\b/i.test(
          sf.entity
        );
      if (impairedTarget.length >= 10 && !isNonBioAbstractEntity) {
        const scenarioAnswer = `Impaired ability to ${toInfinitivePhrase(cleanRole)}`;
        const scenarioDistractors = roleDistractors.map(
          (r) => `Impaired ability to ${toInfinitivePhrase(r)}`
        );
        if (
          scenarioDistractors.length === 3 &&
          scenarioDistractors.every((d) => d.length <= 165)
        ) {
          candidates.push({
            idKey: `sf-disrupt:${sf.entity.toLowerCase()}`,
            questionCategory: 'scenario',
            cognitiveBand: 'analysis',
            optionKind: 'function_clause',
            topicTag,
            pageNumber: sf.pageNumber,
            question: `Suppose ${sf.entity} becomes non-functional or inhibited in ${topicTag}. Which consequence would most directly follow?`,
            correctAnswer: scenarioAnswer,
            distractors: scenarioDistractors,
            evidenceText: sf.statement,
            whyExplanation: `Because ${sf.entity} normally ${lcFirstPreserveAcronyms(cleanRole)}, inhibiting it directly disrupts this function.`,
            factTokens: contentTokens(`${sf.entity} disruption ${sf.statement}`),
            salience: sf.salience * 1.28,
          });
        }
      }
    }

    const entityDistractors = pickDistractorsFromPools(
      sf.entity,
      [
        profile.structureFunctions.map((other) => other.entity),
        allEntityNames,
        subjectPeers,
        frequentDocNouns,
      ],
      3,
      sf.entity,
      sf.statement
    );

    if (entityDistractors.length === 3) {
      candidates.push({
        idKey: `sf-entity:${sf.entity.toLowerCase()}:${sf.verb.toLowerCase()}`,
        questionCategory: 'definition',
        cognitiveBand: 'knowledge',
        optionKind: 'entity_term',
        topicTag,
        pageNumber: sf.pageNumber,
        question: `Which component or mechanism ${singularizeVerbPhrase(cleanAcademicProse(sf.roleOrFunction, 145))}?`,
        correctAnswer: sf.entity,
        distractors: entityDistractors,
        evidenceText: sf.statement,
        whyExplanation: `${sf.entity} is responsible for this action: ${cleanAcademicProse(sf.statement, 165)}.`,
        factTokens: contentTokens(sf.statement),
        salience: sf.salience * 1.18,
        stemLeakGuard: sf.entity,
      });
    }
  });

  // =========================================================================
  // 3. FORMULAS, DETERMINISTIC CALCULATIONS, VARIABLES & PROPORTIONALITY
  // =========================================================================
  const allFormulaStrings = profile.formulas.map((f) => f.expressionOrStructure);
  const allVariableMeanings = profile.formulas.flatMap((f) =>
    f.variables.map((v) => ucFirst(cleanAcademicProse(v.meaning, 120)))
  );

  for (const formula of profile.formulas) {
    const topicTag = cleanTopicLabel(formula.sectionHeading, profile.subjectArea);

    // 3A. Quantitative calculation with independent verification
    const calcCand = buildFormulaCalculationCandidate(formula, topicTag);
    if (calcCand) candidates.push(calcCand);

    // 3B. Formula expression / reaction equation matching
    const formulaDistractors = generateEquationDistractors(
      formula.expressionOrStructure,
      allFormulaStrings
    );

    if (formulaDistractors.length === 3) {
      candidates.push({
        idKey: `formula-expr:${formula.expressionOrStructure.toLowerCase()}`,
        questionCategory: 'problem_solving',
        cognitiveBand: 'application',
        optionKind: 'formula_expr',
        topicTag,
        pageNumber: formula.pageNumber,
        question: formula.isChemicalReaction
          ? `Which balanced reaction equation accurately represents ${formula.name}?`
          : `Which formal expression mathematically models ${formula.name}?`,
        correctAnswer: formula.expressionOrStructure,
        distractors: formulaDistractors,
        evidenceText: formula.sourceText,
        whyExplanation: `${formula.name} is formally expressed as ${formula.expressionOrStructure}.`,
        factTokens: contentTokens(formula.sourceText),
        salience: formula.salience * 1.3,
      });
    }

    // 3C. Variable interpretation
    for (const v of formula.variables) {
      const cleanMeaning = ucFirst(cleanAcademicProse(v.meaning, 130));
      const varDistractors = pickDistractorsFromPools(
        cleanMeaning,
        [allVariableMeanings, allEntityNames, subjectPeers],
        3,
        v.symbol
      );
      if (varDistractors.length === 3) {
        candidates.push({
          idKey: `formula-var:${formula.name}:${v.symbol}`,
          questionCategory: 'conceptual',
          cognitiveBand: 'comprehension',
          optionKind: 'entity_term',
          topicTag,
          pageNumber: formula.pageNumber,
          question: `In ${formula.name} (${formula.expressionOrStructure}), what physical or analytical quantity does "${v.symbol}" denote?`,
          correctAnswer: cleanMeaning,
          distractors: varDistractors,
          evidenceText: formula.sourceText,
          whyExplanation: `In ${formula.expressionOrStructure}, the variable "${v.symbol}" represents ${lcFirstPreserveAcronyms(cleanMeaning)}.`,
          factTokens: contentTokens(`${formula.name} ${v.symbol} ${v.meaning}`),
          salience: formula.salience * 1.24,
        });
      }
    }

    // 3D. Analytical Proportionality (Direct, Quadratic, Inverse, Inverse-Square)
    if (!formula.isChemicalReaction) {
      const expr = normalizeFormulaCharacters(formula.expressionOrStructure).replace(/\s+/g, '');
      const sqMatch = expr.match(/^([A-Za-zΔ_]+)=(?:0\.5\*?)?([A-Za-z])\*?([A-Za-z])\^2$/);
      const linMatch = expr.match(/^([A-Za-zΔ_]+)=([A-Za-z])\*?([A-Za-z])$/);
      const invSqMatch = expr.match(/^([A-Za-zΔ_]+)=([A-Za-z0-9.]+)\/([A-Za-z])\^2$/);
      const invMatch = expr.match(/^([A-Za-zΔ_]+)=([A-Za-z0-9.]+)\/([A-Za-z])$/);

      if (sqMatch) {
        const [, lhs, linVar, sqVar] = sqMatch;
        const sqVarInfo = formula.variables.find((v) => v.symbol === sqVar);
        const sqLabel = sqVarInfo ? `${sqVarInfo.meaning} (${sqVar})` : sqVar;
        candidates.push({
          idKey: `formula-prop-sq:${formula.name}:${sqVar}`,
          questionCategory: 'problem_solving',
          cognitiveBand: 'analysis',
          optionKind: 'proportionality_phrase',
          topicTag,
          pageNumber: formula.pageNumber,
          question: `Based on ${formula.name} (${formula.expressionOrStructure}), if ${sqLabel} doubles while ${linVar} remains constant, how does ${lhs} change?`,
          correctAnswer: 'Increases by a factor of four (quadruples)',
          distractors: [
            'Increases proportionally by a factor of two (doubles)',
            'Decreases by a factor of two (halves)',
            'Remains constant regardless of change',
          ],
          evidenceText: formula.sourceText,
          whyExplanation: `Because ${lhs} depends on ${sqVar}², doubling ${sqVar} scales ${lhs} by 2² = 4.`,
          factTokens: contentTokens(`${formula.name} proportionality squared ${sqVar}`),
          salience: formula.salience * 1.34,
        });
      } else if (invSqMatch) {
        const [, lhs, numSym, denomVar] = invSqMatch;
        const denomInfo = formula.variables.find((v) => v.symbol === denomVar);
        const denomLabel = denomInfo ? `${denomInfo.meaning} (${denomVar})` : denomVar;
        candidates.push({
          idKey: `formula-prop-invsq:${formula.name}:${denomVar}`,
          questionCategory: 'problem_solving',
          cognitiveBand: 'analysis',
          optionKind: 'proportionality_phrase',
          topicTag,
          pageNumber: formula.pageNumber,
          question: `In ${formula.name} (${formula.expressionOrStructure}), if ${denomLabel} doubles while ${numSym} remains constant, how does ${lhs} change?`,
          correctAnswer: 'Decreases to one-fourth of its initial value',
          distractors: [
            'Decreases to one-half of its initial value',
            'Increases by a factor of four',
            'Remains unchanged regardless of change',
          ],
          evidenceText: formula.sourceText,
          whyExplanation: `Because ${lhs} varies inversely with ${denomVar}², doubling ${denomVar} divides ${lhs} by 2² = 4.`,
          factTokens: contentTokens(`${formula.name} inverse square ${denomVar}`),
          salience: formula.salience * 1.34,
        });
      } else if (invMatch) {
        const [, lhs, numSym, denomVar] = invMatch;
        const denomInfo = formula.variables.find((v) => v.symbol === denomVar);
        const denomLabel = denomInfo ? `${denomInfo.meaning} (${denomVar})` : denomVar;
        candidates.push({
          idKey: `formula-prop-inv:${formula.name}:${denomVar}`,
          questionCategory: 'problem_solving',
          cognitiveBand: 'analysis',
          optionKind: 'proportionality_phrase',
          topicTag,
          pageNumber: formula.pageNumber,
          question: `Based on ${formula.name} (${formula.expressionOrStructure}), if ${denomLabel} doubles while ${numSym} stays constant, what happens to ${lhs}?`,
          correctAnswer: 'Decreases to one-half of its initial value',
          distractors: [
            'Increases proportionally by a factor of two',
            'Increases by a factor of four',
            'Remains constant regardless of change',
          ],
          evidenceText: formula.sourceText,
          whyExplanation: `Because ${lhs} is inversely proportional to ${denomVar} in ${formula.expressionOrStructure}, doubling ${denomVar} halves ${lhs}.`,
          factTokens: contentTokens(`${formula.name} inverse linear ${denomVar}`),
          salience: formula.salience * 1.31,
        });
      } else if (linMatch) {
        const [, lhs, varA, varB] = linMatch;
        const varAInfo = formula.variables.find((v) => v.symbol === varA);
        const labelA = varAInfo ? `${varAInfo.meaning} (${varA})` : varA;
        candidates.push({
          idKey: `formula-prop-lin:${formula.name}:${varA}`,
          questionCategory: 'problem_solving',
          cognitiveBand: 'analysis',
          optionKind: 'proportionality_phrase',
          topicTag,
          pageNumber: formula.pageNumber,
          question: `In ${formula.name} (${formula.expressionOrStructure}), if ${labelA} doubles while ${varB} stays constant, what happens to ${lhs}?`,
          correctAnswer: 'Increases proportionally by a factor of two (doubles)',
          distractors: [
            'Increases exponentially by a factor of four (quadruples)',
            'Decreases to one-half of its initial value',
            'Remains constant regardless of change',
          ],
          evidenceText: formula.sourceText,
          whyExplanation: `Since ${lhs} is directly proportional to ${varA} in ${formula.expressionOrStructure}, doubling ${varA} doubles ${lhs}.`,
          factTokens: contentTokens(`${formula.name} proportionality linear ${varA}`),
          salience: formula.salience * 1.3,
        });
      }
    }
  }

  // =========================================================================
  // 4. ORDERED PROCESSES, PREREQUISITES & UPSTREAM BLOCKADE ANALYSIS
  // =========================================================================
  for (const proc of profile.processes) {
    if (proc.steps.length < 2) continue;
    const topicTag = cleanTopicLabel(proc.sectionHeading || proc.heading, profile.subjectArea);

    const firstStep = ucFirst(cleanAcademicProse(proc.steps[0].rawText, 145));
    const stepDistractors = pickDistractorsFromPools(
      firstStep,
      [
        proc.steps.slice(1).map((s) => ucFirst(cleanAcademicProse(s.rawText, 145))),
        allStepActions,
        allDescriptions,
      ],
      3
    );
    if (stepDistractors.length === 3) {
      candidates.push({
        idKey: `proc-start:${proc.heading.toLowerCase()}`,
        questionCategory: 'process',
        cognitiveBand: 'comprehension',
        optionKind: 'step_clause',
        topicTag,
        pageNumber: proc.steps[0].pageNumber,
        question: `Which event initiates the sequence of ${proc.heading}?`,
        correctAnswer: firstStep,
        distractors: stepDistractors,
        evidenceText: proc.steps[0].rawText,
        whyExplanation: `${proc.heading} begins when ${lcFirstPreserveAcronyms(firstStep)}.`,
        factTokens: contentTokens(proc.steps[0].rawText),
        salience: 1.25,
      });
    }

    for (let i = 0; i < proc.steps.length - 1; i++) {
      const prevStep = cleanAcademicProse(proc.steps[i].rawText, 115);
      const nextStep = ucFirst(cleanAcademicProse(proc.steps[i + 1].rawText, 145));
      const nextDistractors = pickDistractorsFromPools(
        nextStep,
        [
          proc.steps
            .filter((_, idx) => idx !== i + 1)
            .map((s) => ucFirst(cleanAcademicProse(s.rawText, 145))),
          allStepActions,
          allDescriptions,
        ],
        3
      );
      if (nextDistractors.length === 3) {
        candidates.push({
          idKey: `proc-next:${proc.heading.toLowerCase()}:${i}`,
          questionCategory: 'process',
          cognitiveBand: 'application',
          optionKind: 'step_clause',
          topicTag,
          pageNumber: proc.steps[i + 1].pageNumber,
          question: `In ${proc.heading}, which stage proceeds immediately after ${lcFirstPreserveAcronyms(prevStep)}?`,
          correctAnswer: nextStep,
          distractors: nextDistractors,
          evidenceText: `${proc.steps[i].rawText} Followed directly by: ${proc.steps[i + 1].rawText}`,
          whyExplanation: `In the ordered pathway of ${proc.heading}, ${lcFirstPreserveAcronyms(nextStep)} follows immediately afterward.`,
          factTokens: contentTokens(proc.steps[i + 1].rawText),
          salience: 1.22,
        });

        if (i + 1 >= 1) {
          const blockDistractors = pickDistractorsFromPools(
            nextStep,
            [
              proc.steps
                .slice(0, i + 1)
                .map((s) => ucFirst(cleanAcademicProse(s.rawText, 145))),
              allStepActions,
              allDescriptions,
            ],
            3
          );
          if (blockDistractors.length === 3) {
            candidates.push({
              idKey: `proc-block:${proc.heading.toLowerCase()}:${i}`,
              questionCategory: 'analytical',
              cognitiveBand: 'analysis',
              optionKind: 'step_clause',
              topicTag,
              pageNumber: proc.steps[i + 1].pageNumber,
              question: `Suppose the step where ${lcFirstPreserveAcronyms(prevStep)} is blocked during ${proc.heading}. Which downstream event would be directly prevented from occurring next?`,
              correctAnswer: nextStep,
              distractors: blockDistractors,
              evidenceText: `${proc.steps[i].rawText} -> ${proc.steps[i + 1].rawText}`,
              whyExplanation: `Because stage ${i + 2} (${lcFirstPreserveAcronyms(nextStep)}) depends directly on completion of the preceding stage, blocking it halts this step next.`,
              factTokens: contentTokens(
                `blockade ${proc.heading} ${proc.steps[i].rawText} ${proc.steps[i + 1].rawText}`
              ),
              salience: 1.26,
            });
          }
        }
      }
    }
  }

  // =========================================================================
  // 5. COMPARISONS & CONTRASTING DISTINCTIONS
  // =========================================================================
  for (const dist of profile.distinctions) {
    const topicTag = cleanTopicLabel(dist.sectionHeading, profile.subjectArea);

    const unlikeMatch = dist.rawComparison.match(
      /^Unlike\s+([^,]{3,42}),\s+(?:the\s+)?([A-Za-z0-9\s'-]{2,40}?)\s+((?:is|are|has|have|uses|occurs|produces|transfers|takes|requires|does)\s+[^.]{10,130})/i
    );
    if (unlikeMatch) {
      const subB = unlikeMatch[1].trim();
      const subA = unlikeMatch[2].trim();
      const trait = cleanAcademicProse(unlikeMatch[3], 130);
      const distDistractors = pickDistractorsFromPools(
        subA,
        [[subB], allEntityNames, subjectPeers],
        3,
        subA,
        dist.sourceText
      );
      if (distDistractors.length === 3) {
        candidates.push({
          idKey: `dist-unlike:${subA.toLowerCase()}`,
          questionCategory: 'comparison',
          cognitiveBand: 'application',
          optionKind: 'entity_term',
          topicTag,
          pageNumber: dist.pageNumber,
          question: `Which of the following accurately fits the comparative condition: "${trait}"?`,
          correctAnswer: subA,
          distractors: distDistractors,
          evidenceText: dist.sourceText,
          whyExplanation: `Unlike ${subB}, ${subA} ${trait}.`,
          factTokens: contentTokens(dist.sourceText),
          salience: dist.salience * 1.25,
          stemLeakGuard: subA,
        });
      }
    } else if (dist.subjectA && dist.subjectB) {
      const cleanComp = ucFirst(cleanAcademicProse(dist.rawComparison, 145));
      const reversedFalseOption = `${dist.subjectB} exhibits every defining property of ${dist.subjectA} under identical conditions`;
      const compDistractors = pickDistractorsFromPools(
        cleanComp,
        [[reversedFalseOption], allDefinitionClauses, allFunctionClauses],
        3
      );
      if (compDistractors.length === 3) {
        candidates.push({
          idKey: `dist-pair:${dist.pairTitle.toLowerCase()}`,
          questionCategory: 'comparison',
          cognitiveBand: 'comprehension',
          optionKind: 'comparison_clause',
          topicTag,
          pageNumber: dist.pageNumber,
          question: `Which statement accurately distinguishes ${dist.subjectA} from ${dist.subjectB}?`,
          correctAnswer: cleanComp,
          distractors: compDistractors,
          evidenceText: dist.sourceText,
          whyExplanation: `Key distinction: ${cleanComp}.`,
          factTokens: contentTokens(dist.sourceText),
          salience: dist.salience * 1.24,
        });
      }
    }
  }

  // =========================================================================
  // 6. CAUSE <-> EFFECT, DIAGNOSTIC REASONING & MULTI-STEP CAUSAL CHAINS
  // =========================================================================
  for (const ce of profile.causeEffects) {
    const cleanCause = cleanAcademicProse(ce.cause, 120);
    const cleanEffect = ucFirst(cleanAcademicProse(ce.effect, 145));
    if (cleanCause.length < 10 || cleanEffect.length < 12) continue;
    const topicTag = cleanTopicLabel(ce.sectionHeading, profile.subjectArea);

    const ceDistractors = pickDistractorsFromPools(
      cleanEffect,
      [
        profile.causeEffects.map((other) => ucFirst(cleanAcademicProse(other.effect, 145))),
        allCausalClauses,
        allFunctionClauses,
        allDefinitionClauses,
      ],
      3,
      cleanCause
    );
    if (ceDistractors.length === 3) {
      candidates.push({
        idKey: `ce:${normalizedFingerprint(cleanCause).slice(0, 40)}`,
        questionCategory: 'cause_effect',
        cognitiveBand: 'application',
        optionKind: 'causal_clause',
        topicTag,
        pageNumber: ce.pageNumber,
        question: `What is the most direct consequence when ${lcFirstPreserveAcronyms(cleanCause)}?`,
        correctAnswer: cleanEffect,
        distractors: ceDistractors,
        evidenceText: ce.relationshipText,
        whyExplanation: `${ucFirst(cleanCause)} leads directly to: ${lcFirstPreserveAcronyms(cleanEffect)}.`,
        factTokens: contentTokens(ce.relationshipText),
        salience: ce.salience * 1.22,
      });
    }

    const ucCause = ucFirst(cleanCause);
    const ecDistractors = pickDistractorsFromPools(
      ucCause,
      [allCauses, allFunctionClauses, allDefinitionClauses],
      3,
      cleanEffect
    );
    if (ecDistractors.length === 3) {
      candidates.push({
        idKey: `ec:${normalizedFingerprint(cleanEffect).slice(0, 40)}`,
        questionCategory: 'analytical',
        cognitiveBand: 'analysis',
        optionKind: 'causal_clause',
        topicTag,
        pageNumber: ce.pageNumber,
        question: `If an evaluation observes that a system ${lcFirstPreserveAcronyms(cleanEffect)}, which underlying factor is most directly responsible?`,
        correctAnswer: ucCause,
        distractors: ecDistractors,
        evidenceText: ce.relationshipText,
        whyExplanation: `${ucCause} is the driving cause that results in ${lcFirstPreserveAcronyms(cleanEffect)}.`,
        factTokens: contentTokens(ce.relationshipText),
        salience: ce.salience * 1.2,
      });
    }
  }

  // Multi-step Causal Chains stitched across paragraphs/sections
  for (const chain of hierarchy.causalChains) {
    if (chain.stages.length < 3) continue;
    const [stageA, stageB, stageC] = chain.stages.map((s) => ucFirst(cleanAcademicProse(s, 130)));
    const topicTag = cleanTopicLabel(chain.sectionHeadings[0], profile.subjectArea);

    const endDistractors = pickDistractorsFromPools(
      stageC,
      [
        profile.causeEffects.map((other) => ucFirst(cleanAcademicProse(other.effect, 130))),
        allCausalClauses,
        allFunctionClauses,
        allDefinitionClauses,
      ],
      3,
      stageA
    );
    if (endDistractors.length === 3) {
      candidates.push({
        idKey: `chain-end:${normalizedFingerprint(stageA).slice(0, 24)}:${normalizedFingerprint(stageC).slice(0, 24)}`,
        questionCategory: 'cause_effect',
        cognitiveBand: 'analysis',
        optionKind: 'causal_clause',
        topicTag,
        pageNumber: null,
        question: `In the multi-step pathway where ${lcFirstPreserveAcronyms(stageA)} triggers ${lcFirstPreserveAcronyms(stageB)}, which downstream outcome ultimately follows?`,
        correctAnswer: stageC,
        distractors: endDistractors,
        evidenceText: chain.formattedChain,
        whyExplanation: `The connected causal sequence runs ${stageA} -> ${stageB} -> ${stageC}.`,
        factTokens: contentTokens(chain.formattedChain),
        salience: 1.32,
      });
    }

    const midDistractors = pickDistractorsFromPools(
      stageB,
      [allCausalClauses, allFunctionClauses, allCauses, allDefinitionClauses],
      3,
      stageA
    );
    if (midDistractors.length === 3) {
      candidates.push({
        idKey: `chain-mid:${normalizedFingerprint(stageB).slice(0, 32)}`,
        questionCategory: 'analytical',
        cognitiveBand: 'analysis',
        optionKind: 'causal_clause',
        topicTag,
        pageNumber: null,
        question: `Which intermediate mechanism links ${lcFirstPreserveAcronyms(stageA)} to ${lcFirstPreserveAcronyms(stageC)}?`,
        correctAnswer: stageB,
        distractors: midDistractors,
        evidenceText: chain.formattedChain,
        whyExplanation: `${stageB} serves as the intermediate link connecting ${lcFirstPreserveAcronyms(stageA)} to ${lcFirstPreserveAcronyms(stageC)}.`,
        factTokens: contentTokens(chain.formattedChain),
        salience: 1.28,
      });
    }
  }

  // =========================================================================
  // 7. CLASSIFICATIONS (FULL CATEGORY COVERAGE + EXCEPTIONS + ATTRIBUTES)
  // =========================================================================
  for (const cls of profile.classifications) {
    if (cls.members.length < 2) continue;
    const topicTag = cleanTopicLabel(cls.sectionHeading, profile.subjectArea);

    const allCategoryMembers = new Set(
      profile.classifications
        .filter((c) => c.category.toLowerCase() === cls.category.toLowerCase())
        .flatMap((c) => c.members.map((m) => m.toLowerCase()))
    );
    const otherClassificationMembers = profile.classifications
      .filter((c) => c.category.toLowerCase() !== cls.category.toLowerCase())
      .flatMap((c) => c.members)
      .filter((m) => !allCategoryMembers.has(m.toLowerCase()));
    const namedDocTerms = [
      ...otherClassificationMembers,
      ...profile.definitions.map((d) => d.term),
      ...profile.structureFunctions.map((sf) => sf.entity),
    ].filter((e) => !allCategoryMembers.has(e.toLowerCase()));
    const nonMembers = allEntityNames.filter((e) => !allCategoryMembers.has(e.toLowerCase()));
    const peerNonMembers = subjectPeers.filter((e) => !allCategoryMembers.has(e.toLowerCase()));

    // Cover multiple members across the classification rather than only the first
    for (const member of cls.members.slice(0, 4)) {
      const clsDistractors = pickDistractorsFromPools(
        member,
        [namedDocTerms, nonMembers, peerNonMembers],
        3,
        cls.category,
        cls.statement,
        false,
        `${topicTag} ${cls.category}`
      );
      if (clsDistractors.length === 3) {
        candidates.push({
          idKey: `cls:${cls.category.toLowerCase()}:${member.toLowerCase()}`,
          questionCategory: 'classification',
          cognitiveBand: 'knowledge',
          optionKind: 'entity_term',
          topicTag,
          pageNumber: cls.pageNumber,
          question: `Which of the following is classified under ${cls.category}?`,
          correctAnswer: member,
          distractors: clsDistractors,
          evidenceText: cls.statement,
          whyExplanation: `${cls.category} encompasses ${cls.members.join(', ')}.`,
          factTokens: contentTokens(`${cls.category} ${member} ${cls.statement}`),
          salience: cls.salience * 1.18,
          classificationMeta: {
            category: cls.category,
            isExcept: false,
          },
        });
      }
    }

    // "All EXCEPT / does NOT belong" question when category has >= 3 distinct members
    if (cls.members.length >= 3) {
      const memberPool = cls.members.slice(0, 3);
      const nonMemberAnswer = [...nonMembers, ...peerNonMembers].find((cand) =>
        isOptionCompatible(cand, memberPool[0], memberPool.slice(1), cls.category, cls.statement.toLowerCase())
      );
      if (nonMemberAnswer) {
        candidates.push({
          idKey: `cls-except:${cls.category.toLowerCase()}:${nonMemberAnswer.toLowerCase()}`,
          questionCategory: 'classification',
          cognitiveBand: 'analysis',
          optionKind: 'entity_term',
          topicTag,
          pageNumber: cls.pageNumber,
          question: `All of the following belong to ${cls.category} EXCEPT which one?`,
          correctAnswer: ucFirst(normalizeOptionSurface(nonMemberAnswer)),
          distractors: memberPool.map((m) => ucFirst(normalizeOptionSurface(m))),
          evidenceText: cls.statement,
          whyExplanation: `${memberPool.join(', ')} belong to ${cls.category}, whereas ${nonMemberAnswer} does not belong to this group.`,
          factTokens: contentTokens(`${cls.category} except ${cls.members.join(' ')}`),
          salience: cls.salience * 1.24,
          classificationMeta: {
            category: cls.category,
            isExcept: true,
          },
        });
      }
    }

    const clsTypes = cls.types || [];
    if (clsTypes.length >= 2) {
      clsTypes.forEach((clsType, idx) => {
        if (isBoilerplateExplanationText(clsType.explanation)) return;
        const cleanTypeExpl = cleanAcademicProse(clsType.explanation, 130);
        const cleanChar = (clsType.characteristics || [])
          .filter((c) => !isBoilerplateExplanationText(c))
          .slice(0, 1)
          .map((c) => cleanAcademicProse(c, 90))
          .filter(Boolean);
        const attrSummary = [cleanTypeExpl, ...cleanChar]
          .filter(Boolean)
          .join('; ')
          .trim();
        if (attrSummary.length < 18 || isBoilerplateExplanationText(attrSummary)) return;
        const otherTypeNames = clsTypes.filter((_, j) => j !== idx).map((t) => t.name);
        const attrDistractors = pickDistractorsFromPools(
          clsType.name,
          [otherTypeNames, nonMembers, peerNonMembers],
          3,
          clsType.name,
          attrSummary
        );
        if (attrDistractors.length === 3) {
          candidates.push({
            idKey: `cls-attr:${cls.category.toLowerCase()}:${clsType.name.toLowerCase()}`,
            questionCategory: 'scenario',
            cognitiveBand: 'analysis',
            optionKind: 'entity_term',
            topicTag,
            pageNumber: cls.pageNumber,
            question: `A student analyzes a case within ${cls.category} exhibiting ${lcFirstPreserveAcronyms(cleanAcademicProse(attrSummary, 130))}. Which specific classification fits this description?`,
            correctAnswer: clsType.name,
            distractors: attrDistractors,
            evidenceText: `${clsType.name}: ${attrSummary}`,
            whyExplanation: `Because ${clsType.name} is characterized by ${lcFirstPreserveAcronyms(cleanAcademicProse(attrSummary, 150))}, it is the exact classification within ${cls.category}, whereas ${attrDistractors[0]} refers to a different subtype.`,
            factTokens: contentTokens(`${clsType.name} ${attrSummary}`),
            salience: cls.salience * 1.24,
            stemLeakGuard: clsType.name,
          });
        }
      });
    }
  }

  // =========================================================================
  // 8. STRUCTURED TABLE INTERPRETATION & QUANTITATIVE COMPARISON
  // =========================================================================
  for (const tbl of profile.tables) {
    if (tbl.headers.length < 2 || tbl.rows.length < 2) continue;
    const topicTag = cleanTopicLabel(tbl.sectionHeading || tbl.title, profile.subjectArea);

    for (let col = 1; col < tbl.headers.length; col++) {
      const colHeader = cleanAcademicProse(tbl.headers[col], 50);
      if (!colHeader) continue;

      // 8A. Extreme quantitative comparison (Highest / Lowest) when >= 4 rows carry unique numeric values
      const numericCells: Array<{ rowLabel: string; val: number; rawCell: string }> = [];
      for (const r of tbl.rows) {
        const label = ucFirst(normalizeOptionSurface(r[0] || ''));
        const parsed = parseNumericAndUnit(r[col] || '');
        if (label && parsed) {
          numericCells.push({ rowLabel: label, val: parsed.num, rawCell: r[col] });
        }
      }

      if (numericCells.length >= 4) {
        const desc = [...numericCells].sort((a, b) => b.val - a.val);
        if (desc[0].val > desc[1].val) {
          const distractors = desc.slice(1, 4).map((d) => d.rowLabel);
          if (new Set([desc[0].rowLabel, ...distractors]).size === 4) {
            candidates.push({
              idKey: `tbl-max:${tbl.title.toLowerCase()}:${colHeader.toLowerCase()}`,
              questionCategory: 'analytical',
              cognitiveBand: 'analysis',
              optionKind: 'entity_term',
              topicTag,
              pageNumber: tbl.pageNumber,
              question: `Based on the ${tbl.title} data, which entry records the highest ${colHeader}?`,
              correctAnswer: desc[0].rowLabel,
              distractors,
              evidenceText: `${tbl.title}: ${desc.slice(0, 4).map((d) => `${d.rowLabel} (${d.rawCell})`).join(', ')}`,
              whyExplanation: `${desc[0].rowLabel} has the highest ${colHeader} at ${desc[0].rawCell}, exceeding ${desc.slice(1, 4).map((d) => `${d.rowLabel} (${d.rawCell})`).join(', ')}.`,
              factTokens: contentTokens(`${tbl.title} highest ${colHeader} ${desc[0].rowLabel}`),
              salience: 1.32,
              tableVerification: {
                tableTitle: tbl.title,
                mode: 'max',
                columnIndex: col,
                expectedValue: desc[0].rowLabel,
              },
            });
          }
        }
      }

      // 8B. Specific row-column cell lookup when >= 4 distinct values exist in that column
      const colValues = tbl.rows
        .map((r) => ucFirst(normalizeOptionSurface(r[col] || '')))
        .filter((v) => v && v !== '—' && v !== '-');
      const uniqueColValues = Array.from(new Set(colValues));
      const allTableCellValues = Array.from(
        new Set(
          tbl.rows.flatMap((r) =>
            r
              .slice(1)
              .map((c) => ucFirst(normalizeOptionSurface(c || '')))
              .filter((v) => v && v !== '—' && v !== '-')
          )
        )
      );
      const isCriterionTableCol = /^(?:criterion|criteria|feature|property|dimension|aspect|metric|attribute|factor)$/i.test(
        tbl.headers[0] || ''
      );
      if (uniqueColValues.length >= 4 || allTableCellValues.length >= 4) {
        const distractorPool = uniqueColValues.length >= 4 ? [uniqueColValues] : [uniqueColValues, allTableCellValues];
        for (let rIdx = 0; rIdx < Math.min(tbl.rows.length, 4); rIdx++) {
          const row = tbl.rows[rIdx];
          const rowSubject = cleanAcademicProse(row[0] || '', 65);
          const cellAnswer = ucFirst(normalizeOptionSurface(row[col] || ''));
          if (!rowSubject || !cellAnswer || cellAnswer === '—' || cellAnswer === '-') continue;

          const cellDistractors = pickDistractorsFromPools(
            cellAnswer,
            distractorPool,
            3,
            rowSubject,
            '',
            true
          );
          if (cellDistractors.length === 3) {
            const stem = isCriterionTableCol
              ? `In the ${tbl.title} comparison, which characteristic describes ${colHeader} in terms of ${rowSubject}?`
              : `In the ${tbl.title} table, what is the ${colHeader} corresponding to ${rowSubject}?`;
            candidates.push({
              idKey: `tbl-cell:${tbl.title.toLowerCase()}:${rowSubject.toLowerCase()}:${col}`,
              questionCategory: isCriterionTableCol ? 'comparison' : 'analytical',
              cognitiveBand: 'comprehension',
              optionKind: 'table_cell',
              topicTag,
              pageNumber: tbl.pageNumber,
              question: stem,
              correctAnswer: cellAnswer,
              distractors: cellDistractors,
              evidenceText: `In ${tbl.title}, ${rowSubject} for ${colHeader} is: ${cellAnswer}.`,
              whyExplanation: `${tbl.title} directly maps ${rowSubject} to "${cellAnswer}" for ${colHeader}, whereas the remaining choices belong to contrasting rows or criteria.`,
              factTokens: contentTokens(`${tbl.title} ${rowSubject} ${colHeader} ${cellAnswer}`),
              salience: isCriterionTableCol ? 1.44 : 1.28,
              stemLeakGuard: cellAnswer.length >= 5 ? cellAnswer : undefined,
              tableVerification: {
                tableTitle: tbl.title,
                mode: 'lookup',
                targetRowLabel: rowSubject,
                columnIndex: col,
                expectedValue: cellAnswer,
              },
            });
          }
        }
      }
    }
  }

  // =========================================================================
  // 9. CHARACTERISTICS, EXAMPLES, PROGRAMMING CONCEPTS & CROSS-SECTION BRIDGES
  // =========================================================================
  for (const ch of profile.characteristics) {
    const cleanCh = ucFirst(cleanAcademicProse(ch.statement, 145));
    if (cleanCh.length < 20) continue;
    const topicTag = cleanTopicLabel(ch.sectionHeading, profile.subjectArea);

    const chDistractors = pickDistractorsFromPools(
      cleanCh,
      [allFunctionClauses, allDefinitionClauses],
      3,
      ch.topic,
      ch.statement,
      false,
      `${topicTag} ${ch.topic}`
    );
    if (chDistractors.length === 3) {
      candidates.push({
        idKey: `char:${normalizedFingerprint(cleanCh).slice(0, 40)}`,
        questionCategory: 'conceptual',
        cognitiveBand: 'comprehension',
        optionKind: 'function_clause',
        topicTag,
        pageNumber: ch.pageNumber,
        question: `Which characteristic accurately applies to ${ch.topic}?`,
        correctAnswer: cleanCh,
        distractors: chDistractors,
        evidenceText: ch.statement,
        whyExplanation: `${ch.topic} is characterized by ${lcFirstPreserveAcronyms(cleanCh)}.`,
        contrastHint: `The alternative descriptions refer to distinct features elsewhere in ${topicTag} rather than ${ch.topic}.`,
        factTokens: contentTokens(ch.statement),
        salience: ch.salience * 1.08,
      });
    }
  }

  const allExampleItems = profile.examples
    .filter((e) => !isBoilerplateExplanationText(e.example))
    .map((e) => ucFirst(cleanAcademicProse(e.example, 130)));
  for (const ex of profile.examples) {
    if (isBoilerplateExplanationText(ex.example)) continue;
    const cleanEx = ucFirst(cleanAcademicProse(ex.example, 130));
    const cleanExTitle = cleanDisplaySectionTitle(ex.title) || cleanTopicLabel(ex.sectionHeading, profile.subjectArea);
    if (cleanEx.length < 18 || cleanExTitle.length < 3 || /^\d+$/.test(cleanExTitle)) continue;
    const topicTag = cleanTopicLabel(ex.sectionHeading, profile.subjectArea);
    const exDistractors = pickDistractorsFromPools(
      cleanEx,
      [allExampleItems, allDefinitionClauses, allFunctionClauses],
      3,
      cleanExTitle
    );
    if (exDistractors.length === 3) {
      candidates.push({
        idKey: `ex:${normalizedFingerprint(cleanEx).slice(0, 36)}`,
        questionCategory: 'application',
        cognitiveBand: 'application',
        optionKind: 'example_clause',
        topicTag,
        pageNumber: ex.pageNumber,
        question: `Which concrete scenario best exemplifies ${cleanExTitle}?`,
        correctAnswer: cleanEx,
        distractors: exDistractors,
        evidenceText: ex.example,
        whyExplanation: `Because ${lcFirstPreserveAcronyms(cleanEx)} demonstrates the mechanism of ${cleanExTitle} in practice, it fits directly, whereas the other options describe unrelated processes.`,
        factTokens: contentTokens(ex.example),
        salience: ex.salience * 1.12,
      });
    }
  }

  // 9B. Programming Concepts, Operators, Pseudocode & Data Representation MCQs
  const progExplanationsPool = profile.programmingConcepts.map((pc) =>
    ucFirst(cleanAcademicProse(pc.explanation, 155))
  ).filter((p) => p.length >= 16);
  for (const pc of profile.programmingConcepts) {
    const cleanPcExpl = ucFirst(cleanAcademicProse(pc.explanation, 155));
    if (cleanPcExpl.length < 18) continue;
    const topicTag = cleanTopicLabel(pc.sectionHeading, profile.subjectArea);
    const pcDistractors = pickDistractorsFromPools(
      cleanPcExpl,
      [
        progExplanationsPool,
        allDefinitionClauses,
        allFunctionClauses,
      ],
      3,
      pc.concept,
      pc.explanation,
      false,
      `${topicTag} ${pc.concept} ${pc.codeOrExpression || ''}`
    );
    if (pcDistractors.length === 3) {
      candidates.push({
        idKey: `prog:${normalizedFingerprint(`${pc.concept}:${cleanPcExpl}`).slice(0, 36)}`,
        questionCategory: pc.kind === 'operator' || pc.kind === 'syntax_example' ? 'application' : 'conceptual',
        cognitiveBand: pc.kind === 'syntax_example' ? 'application' : 'comprehension',
        optionKind: 'definition_clause',
        topicTag,
        pageNumber: pc.pageNumber,
        question: pc.codeOrExpression
          ? `In ${topicTag}, which statement accurately describes ${pc.concept} (${pc.codeOrExpression})?`
          : `In ${topicTag}, which statement accurately explains ${pc.concept}?`,
        correctAnswer: cleanPcExpl,
        distractors: pcDistractors,
        evidenceText: pc.explanation,
        whyExplanation: `${pc.concept} operates in this way because ${lcFirstPreserveAcronyms(cleanPcExpl)}, whereas the other choices describe distinct behaviors.`,
        factTokens: contentTokens(pc.explanation),
        salience: pc.salience * 1.2,
      });
    }
  }

  // =========================================================================
  // 10. QUANTITATIVE & CONCEPT SYNTHESIS FALLBACKS (STRATIFIED ACROSS ALL SECTIONS)
  // =========================================================================
  const allDocQuantities = Array.from(
    new Set(profile.units.flatMap((u) => u.quantitiesUnits))
  );

  let rankedUnits: typeof profile.units = [];
  if (profile.sections.length >= 2) {
    const perSecCap = Math.max(4, Math.ceil(160 / profile.sections.length));
    const secQueues = profile.sections.map((sec) =>
      [...sec.units].sort((a, b) => b.score - a.score).slice(0, perSecCap)
    );
    let qIdx = 0;
    while (rankedUnits.length < 160) {
      let pushed = false;
      for (const q of secQueues) {
        if (qIdx < q.length) {
          rankedUnits.push(q[qIdx]);
          pushed = true;
        }
      }
      if (!pushed) break;
      qIdx++;
    }
  } else {
    rankedUnits = [...profile.units].sort((a, b) => b.score - a.score).slice(0, 160);
  }
  for (const unit of rankedUnits) {
    const cleanSent = cleanAcademicProse(stripBoilerplatePrefix(unit.formattedText), 175);
    if (cleanSent.length < 28) continue;
    const topicTag = cleanTopicLabel(unit.sectionHeading, profile.subjectArea);

    const cleanSentWords = cleanSent.split(/\s+/).filter(Boolean).length;
    if (
      unit.quantitiesUnits.length > 0 &&
      cleanSent.length >= 42 &&
      cleanSentWords >= 6 &&
      /^[A-Z]/.test(cleanSent) &&
      !/^(?:It|This|That|These|Those|They|Such|Here)\b/.test(cleanSent) &&
      !/[=→⇌()]/.test(cleanSent)
    ) {
      const targetQty = unit.quantitiesUnits[0];
      const escapedQty = targetQty.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const qtyRegex = new RegExp(`\\b${escapedQty}(?:\\b|(?=%))`, 'i');
      if (qtyRegex.test(cleanSent)) {
        const blanked = cleanSent.replace(qtyRegex, '_____');
        const qtyDistractors = generateQuantityDistractors(targetQty, allDocQuantities);
        if (qtyDistractors.length === 3) {
          candidates.push({
            idKey: `quant:${unit.fingerprint.slice(0, 36)}:${targetQty}`,
            questionCategory: 'problem_solving',
            cognitiveBand: 'application',
            optionKind: 'quantity_value',
            topicTag,
            pageNumber: unit.pageNumber,
            question: `In ${topicTag}, which quantitative value accurately completes this relationship: "${blanked}"?`,
            correctAnswer: targetQty,
            distractors: qtyDistractors,
            evidenceText: cleanSent,
            whyExplanation: `The source establishes the quantitative value ${targetQty} for this relationship (${cleanSent}).`,
            factTokens: unit.tokens,
            salience: unit.score * 1.15,
          });
        }
      }
    }

    const synth = synthesizePrincipleQuestionFromUnit(
      unit.formattedText,
      profile.subjectArea,
      allDescriptions,
      allEntityNames,
      subjectPeers,
      topicTag,
      unit.pageNumber,
      unit.score,
      unit.fingerprint,
      unit.tokens
    );
    if (synth) {
      candidates.push(synth);
    }
  }

  // Multi-pass Independent Answer-Solving & Verification Gate
  const seenIds = new Set<string>();
  const verified: QuizCandidate[] = [];
  for (const cand of candidates) {
    if (seenIds.has(cand.idKey)) continue;
    const checked = independentlyVerifyCandidate(cand, profile);
    if (!checked) continue;
    seenIds.add(cand.idKey);
    verified.push(checked);
  }
  return verified;
}

function getCognitiveBandWeights(
  difficulty: QuizDifficulty
): Record<QuizCognitiveBand, number> {
  if (difficulty === 'easy') {
    return { knowledge: 4, comprehension: 2.6, application: 1, analysis: 0.4 };
  }
  if (difficulty === 'intermediate') {
    return { knowledge: 1.4, comprehension: 3.4, application: 3.6, analysis: 1.8 };
  }
  if (difficulty === 'advanced') {
    return { knowledge: 0.5, comprehension: 1.5, application: 3.0, analysis: 4.5 };
  }
  return { knowledge: 2.2, comprehension: 2.5, application: 2.5, analysis: 2.3 };
}

function candidateStemFingerprint(stem: string): string {
  return stripSummarySourceAndPageRefs(stem)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function selectCandidatesBlueprint(
  allCandidates: QuizCandidate[],
  questionCount: number,
  difficulty: QuizDifficulty,
  assessmentMode: 'practice' | 'exam',
  variationOptions?: {
    variationSeed?: string;
    excludeStemFingerprints?: Set<string>;
  }
): QuizCandidate[] {
  const dedupedById: QuizCandidate[] = [];
  const seenIds = new Set<string>();
  for (const c of allCandidates) {
    if (seenIds.has(c.idKey)) continue;
    seenIds.add(c.idKey);
    dedupedById.push(c);
  }

  const bandWeights = getCognitiveBandWeights(difficulty);
  const seed = variationOptions?.variationSeed || '';
  const excludeSet = variationOptions?.excludeStemFingerprints;

  const scoreCandidate = (c: QuizCandidate) => {
    const base = (bandWeights[c.cognitiveBand] || 2) * 100 + c.salience * 12;
    const freshBonus =
      excludeSet && excludeSet.size > 0 && excludeSet.has(candidateStemFingerprint(c.question))
        ? -420
        : 0;
    const seedJitter = seed
      ? (deterministicHashInt(`${c.idKey}|${seed}`) % 18) - 9
      : 0;
    return base + freshBonus + seedJitter;
  };

  let ordered: QuizCandidate[];

  if (difficulty === 'mixed') {
    const bands: QuizCognitiveBand[] = ['knowledge', 'comprehension', 'application', 'analysis'];
    const sortBucket = (a: QuizCandidate, b: QuizCandidate) => scoreCandidate(b) - scoreCandidate(a);
    const buckets: Record<QuizCognitiveBand, QuizCandidate[]> = {
      knowledge: dedupedById.filter((c) => c.cognitiveBand === 'knowledge').sort(sortBucket),
      comprehension: dedupedById.filter((c) => c.cognitiveBand === 'comprehension').sort(sortBucket),
      application: dedupedById.filter((c) => c.cognitiveBand === 'application').sort(sortBucket),
      analysis: dedupedById.filter((c) => c.cognitiveBand === 'analysis').sort(sortBucket),
    };
    ordered = [];
    let idx = 0;
    while (ordered.length < dedupedById.length) {
      let pushed = false;
      for (const b of bands) {
        if (idx < buckets[b].length) {
          ordered.push(buckets[b][idx]);
          pushed = true;
        }
      }
      if (!pushed) break;
      idx++;
    }
  } else {
    ordered = [...dedupedById].sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
  }

  // Round-robin distribute across topics & pages/subtopics to cover the entire document evenly
  const bucketKeyFor = (c: QuizCandidate) =>
    assessmentMode === 'exam' && c.pageNumber !== null
      ? `${c.topicTag}::${c.pageNumber}`
      : `${c.topicTag}::${c.idKey.split(':')[0]}`;

  const byTopic = new Map<string, QuizCandidate[]>();
  for (const cand of ordered) {
    const k = bucketKeyFor(cand);
    const list = byTopic.get(k) || [];
    list.push(cand);
    byTopic.set(k, list);
  }

  const topicQueues = Array.from(byTopic.values());
  if (seed && topicQueues.length > 1) {
    const rot = deterministicHashInt(seed) % topicQueues.length;
    if (rot > 0) {
      topicQueues.push(...topicQueues.splice(0, rot));
    }
  }

  const interleaved: QuizCandidate[] = [];
  let depth = 0;
  while (interleaved.length < ordered.length) {
    let addedAny = false;
    for (const queue of topicQueues) {
      if (depth < queue.length) {
        interleaved.push(queue[depth]);
        addedAny = true;
      }
    }
    if (!addedAny) break;
    depth++;
  }
  ordered = interleaved;

  // When repeat-avoidance history exists, prioritize unseen candidate stems first
  if (excludeSet && excludeSet.size > 0) {
    const unseen = ordered.filter((c) => !excludeSet.has(candidateStemFingerprint(c.question)));
    const seenPreviously = ordered.filter((c) => excludeSet.has(candidateStemFingerprint(c.question)));
    ordered = [...unseen, ...seenPreviously];
  }

  // Duplicate-fact & duplicate-stem gate (rejects redundant tests of identical concept)
  const selected: QuizCandidate[] = [];
  const usedFactEntries: Array<{
    tokens: Set<string>;
    stemTokens: Set<string>;
    categories: Set<QuizQuestionCategory>;
  }> = [];

  for (const cand of ordered) {
    if (selected.length >= questionCount) break;
    const stemToks = contentTokens(cand.question);
    const duplicateFact = usedFactEntries.some((prev) => {
      const factSim = tokenSimilarity(cand.factTokens, prev.tokens);
      const stemSim = tokenSimilarity(stemToks, prev.stemTokens);
      return (
        factSim.jaccard >= 0.72 ||
        factSim.containment >= 0.88 ||
        stemSim.jaccard >= 0.72
      );
    });
    if (!duplicateFact) {
      selected.push(cand);
      usedFactEntries.push({
        tokens: cand.factTokens,
        stemTokens: stemToks,
        categories: new Set([cand.questionCategory]),
      });
    }
  }

  if (selected.length < questionCount) {
    const selectedSet = new Set(selected);
    for (const cand of ordered) {
      if (selected.length >= questionCount) break;
      if (selectedSet.has(cand)) continue;
      const stemToks = contentTokens(cand.question);
      const alreadySameAngle = usedFactEntries.some((prev) => {
        const factSim = tokenSimilarity(cand.factTokens, prev.tokens);
        const stemSim = tokenSimilarity(stemToks, prev.stemTokens);
        return (
          stemSim.jaccard >= 0.65 ||
          ((factSim.jaccard >= 0.72 || factSim.containment >= 0.88) &&
            prev.categories.has(cand.questionCategory))
        );
      });
      if (!alreadySameAngle) {
        selected.push(cand);
        selectedSet.add(cand);
        usedFactEntries.push({
          tokens: cand.factTokens,
          stemTokens: stemToks,
          categories: new Set([cand.questionCategory]),
        });
      }
    }
  }

  return selected.slice(0, questionCount);
}

/**
 * Summarizes an examination/quiz blueprint across topics and cognitive bands.
 */
export function buildAssessmentBlueprint(questions: QuizQuestion[]): AssessmentBlueprint {
  const topicCounts = new Map<string, number>();
  const cognitiveMix: Record<QuizCognitiveBand, number> = {
    knowledge: 0,
    comprehension: 0,
    application: 0,
    analysis: 0,
  };

  for (const q of questions) {
    const cleanTopic = cleanTopicLabel(q.topicTag, 'Core Concepts');
    topicCounts.set(cleanTopic, (topicCounts.get(cleanTopic) || 0) + 1);
    const band: QuizCognitiveBand = q.cognitiveBand || 'comprehension';
    if (band in cognitiveMix) {
      cognitiveMix[band] += 1;
    }
  }

  return {
    totalQuestions: questions.length,
    topics: Array.from(topicCounts.entries())
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count),
    cognitiveMix,
  };
}

function buildRichAcademicExplanation(
  cand: QuizCandidate,
  subjectArea: string
): string {
  const coreWhy = cleanDisplaySectionTitle(cand.whyExplanation.replace(/[.]+$/, ''))
    .replace(/\b(?:illustrates|explains|exemplifies)\s+\d+\.?$/i, '')
    .trim();
  const hasConnective = /\b(?:because|since|therefore|thus|whereas|while|although|unlike|by contrast|rather than|allows|enables|prevents|causes|leads to|results in|occurs when|operates by|differs)\b/i.test(
    coreWhy
  );
  let contrast = cand.contrastHint || '';
  if (!contrast) {
    if (cand.optionKind === 'entity_term') {
      contrast = `Unlike ${cand.distractors[0]} and ${cand.distractors[1]}, ${cand.correctAnswer} directly accounts for this concept within ${cand.topicTag || subjectArea}.`;
    } else if (cand.optionKind === 'step_clause') {
      contrast = 'The remaining choices describe actions that occur at different stages of the sequence.';
    } else if (cand.optionKind === 'formula_expr' || cand.optionKind === 'proportionality_phrase') {
      contrast = 'The alternative choices misrepresent the mathematical scaling, exponent, or operator relationship.';
    } else if (cand.optionKind === 'causal_clause') {
      contrast = 'The incorrect choices reflect unrelated or secondary effects rather than the primary causal mechanism.';
    } else if (cand.optionKind === 'table_cell') {
      if (!hasConnective) {
        contrast = 'The remaining values belong to contrasting rows or criteria in the dataset, whereas only this choice matches the specified cell.';
      }
    } else if (!hasConnective) {
      contrast = `This holds because ${cand.topicTag || subjectArea} establishes that specific relationship, whereas the incorrect options describe distinct mechanisms.`;
    }
  }
  const combined = contrast ? `${coreWhy}. ${contrast}` : `${coreWhy}.`;
  return stripSummarySourceAndPageRefs(combined);
}

/**
 * Unbiased Fisher-Yates (Knuth) in-place array shuffle.
 */
export function shuffleArrayFisherYates<T>(array: T[], rng: () => number = Math.random): T[] {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const temp = array[i];
    array[i] = array[j];
    array[j] = temp;
  }
  return array;
}

/**
 * Shuffles options for a single question while keeping the correct answer and answer key 100% synchronized.
 * If options contain fixed-position indicators (e.g. "All of the above", "None of the above"),
 * option order is safely preserved to prevent semantic distortion.
 */
export function shuffleQuestionOptions<
  T extends {
    options?: string[];
    correctOptionIndex?: number;
    expectedAnswer?: string;
  }
>(question: T, rng: () => number = Math.random): T {
  if (!Array.isArray(question.options) || question.options.length < 2) {
    return question;
  }
  // Detect positional options that should not be reordered
  const hasFixedOrder = question.options.some((opt) =>
    /^(?:all of the above|none of the above|both [a-d] and [a-d]|neither [a-d] nor [a-d]|choices? [a-d] and [a-d])\b/i.test(
      (opt || '').trim()
    )
  );
  if (hasFixedOrder) {
    return question;
  }

  const origCorrectIdx =
    typeof question.correctOptionIndex === 'number' &&
    question.correctOptionIndex >= 0 &&
    question.correctOptionIndex < question.options.length
      ? question.correctOptionIndex
      : 0;

  const expectedAnswer = question.expectedAnswer || question.options[origCorrectIdx] || '';

  // Pair each option with whether it is the correct answer
  const indexed = question.options.map((opt, idx) => ({
    opt,
    isCorrect: idx === origCorrectIdx || (Boolean(expectedAnswer) && opt.trim() === expectedAnswer.trim()),
  }));

  // Shuffle the indexed options
  shuffleArrayFisherYates(indexed, rng);

  const newOptions = indexed.map((item) => item.opt);
  let newCorrectIdx = indexed.findIndex((item) => item.isCorrect);
  if (newCorrectIdx === -1) {
    newCorrectIdx = 0;
  }

  return {
    ...question,
    options: newOptions,
    correctOptionIndex: newCorrectIdx,
    expectedAnswer: newOptions[newCorrectIdx],
  };
}

/**
 * Shuffles presentation order of questions AND independently shuffles answer options
 * for each question, preserving all answer-key linkages, explanations, and topic metadata.
 * Renumbers questions cleanly 1..N while preserving question IDs.
 */
export function shuffleAssessmentQuestions<
  T extends {
    id: string;
    number?: number;
    options?: string[];
    correctOptionIndex?: number;
    expectedAnswer?: string;
  }
>(questions: T[], rng: () => number = Math.random): T[] {
  if (!Array.isArray(questions) || questions.length === 0) {
    return [];
  }

  // 1. Shuffle options for each question independently
  const cloned = questions.map((q) => shuffleQuestionOptions({ ...q }, rng));

  // 2. Shuffle question order with Fisher-Yates
  if (cloned.length > 1) {
    shuffleArrayFisherYates(cloned, rng);
  }

  // 3. Renumber sequentially for display while keeping original IDs intact
  return cloned.map((q, idx) => ({
    ...q,
    number: idx + 1,
  }));
}

function buildDeterministicMarkingCriteria(cand: QuizCandidate): string[] {
  const criteria: string[] = [];
  const pushUnique = (raw: string) => {
    const clean = stripSummarySourceAndPageRefs(raw)
      .replace(/\s+/g, ' ')
      .replace(/[;,\s]+$/, '')
      .trim();
    if (clean.length < 8) return;
    if (criteria.some((existing) => existing.toLowerCase() === clean.toLowerCase())) return;
    criteria.push(ucFirst(clean));
  };

  if (cand.optionKind === 'entity_term') {
    pushUnique(`Correctly identifies ${cand.correctAnswer}`);
  } else {
    pushUnique(cleanAcademicProse(cand.correctAnswer, 140));
  }

  const evidenceClauses = stripSummarySourceAndPageRefs(cand.evidenceText || cand.whyExplanation || '')
    .split(/(?<=[.!?])\s+|;\s+/)
    .map((s) => s.replace(/[.]+$/, '').trim())
    .filter((s) => s.length >= 18 && !isBoilerplateExplanationText(s));
  for (const clause of evidenceClauses) {
    if (criteria.length >= 3) break;
    pushUnique(clause);
  }

  if (criteria.length < 2 && cand.distractors.length > 0) {
    pushUnique(`Distinguishes ${cand.correctAnswer} from unrelated alternatives such as ${cand.distractors[0]}`);
  }
  if (criteria.length < 2 && cand.whyExplanation) {
    pushUnique(cleanAcademicProse(cand.whyExplanation, 140));
  }

  return criteria.slice(0, 4);
}

function buildTheoryPromptFromCandidate(cand: QuizCandidate): string {
  const topic = cleanDisplaySectionTitle(cand.topicTag) || cand.topicTag || 'this topic';
  if (cand.mathVerification) {
    return `${cand.question.replace(/\s*Which option.*$/i, '').trim()} Show the formula substitution and final value with units.`;
  }
  if (cand.classificationMeta?.isExcept) {
    return `List and explain the key classifications or components within ${cand.classificationMeta.category} covered in ${topic}, and clarify how they differ.`;
  }
  if (cand.optionKind === 'entity_term') {
    const cleanDefOrRole = cleanAcademicProse(cand.evidenceText || cand.whyExplanation, 160);
    if (cleanDefOrRole.length >= 24) {
      return `In ${topic}, identify the core concept related to ${cand.correctAnswer}, explain how it works, and describe its academic significance.`;
    }
    return `Explain the role and distinguishing mechanism of ${cand.correctAnswer} within ${topic}.`;
  }
  if (cand.questionCategory === 'comparison') {
    return `${cand.question.replace(/\s*which statement.*$/i, 'compare their key differences using evidence from the material.').trim()}`;
  }
  const stemWithoutChoiceCue = cand.question
    .replace(/\bWhich\s+(?:statement|description|mechanism|characteristic|concrete scenario|option|value|entry)\b/i, 'Explain what')
    .replace(/\bWhat\b/i, 'Explain what')
    .replace(/\?$/, '')
    .trim();
  return `${stemWithoutChoiceCue}. Support your explanation with specific reasoning from ${topic}.`;
}

function convertCandidateToTheoryQuestion(
  cand: QuizCandidate,
  subjectArea: string,
  qNum: number
): QuizQuestion {
  const modelCore = cleanAcademicProse(cand.whyExplanation || cand.correctAnswer, 260);
  const evidenceClause = cleanAcademicProse(cand.evidenceText || '', 220);
  const expectedAnswer =
    evidenceClause &&
    evidenceClause.length >= 24 &&
    evidenceClause.toLowerCase() !== modelCore.toLowerCase() &&
    !modelCore.toLowerCase().includes(evidenceClause.toLowerCase().slice(0, 24))
      ? `${cand.correctAnswer}. ${modelCore}. ${evidenceClause}.`
      : `${cand.correctAnswer}. ${modelCore}.`;
  const markingCriteria = buildDeterministicMarkingCriteria(cand);
  const maxMarks = cand.cognitiveBand === 'analysis' || cand.cognitiveBand === 'application' ? 4 : 3;

  return {
    id: `q-${qNum}`,
    number: qNum,
    type: 'theory',
    question: stripSummarySourceAndPageRefs(buildTheoryPromptFromCandidate(cand)),
    options: [],
    expectedAnswer: stripSummarySourceAndPageRefs(expectedAnswer).replace(/\.\.+/g, '.').trim(),
    markingCriteria: markingCriteria.length >= 2 ? markingCriteria : [cand.correctAnswer, modelCore],
    maxMarks,
    explanation: buildRichAcademicExplanation(cand, subjectArea),
    topicTag: cand.topicTag,
    cognitiveBand: cand.cognitiveBand,
    questionCategory: cand.questionCategory,
  };
}

/**
 * Generates grounded, independently verified academic questions
 * from extracted document intelligence and reconstructed knowledge hierarchy
 * (100% deterministic, zero external AI dependencies).
 */
export function generateGroundedQuizQuestions(
  extractedText: string,
  questionCount = 10,
  difficulty: QuizDifficulty = 'intermediate',
  options?: QuizGenerationOptions
): QuizQuestion[] {
  const normalized = normalizeText(extractedText);
  if (!normalized || normalized.length < 25) return [];

  const profile = analyzeDocumentIntelligence(normalized, {
    title: options?.title || 'Document Assessment',
    subjectArea: options?.subjectArea,
  });

  if (profile.quality.alphaWordCount < 8 || profile.units.length === 0) {
    return [];
  }

  const hierarchy = reconstructKnowledgeHierarchy(profile);
  const assessmentMode = options?.assessmentMode === 'exam' ? 'exam' : 'practice';
  const format: QuizFormat =
    options?.format === 'theory' || options?.format === 'mixed' ? options.format : 'objective';
  const candidates = buildCandidatesFromProfile(profile, hierarchy);
  const chosen = selectCandidatesBlueprint(
    candidates,
    questionCount,
    difficulty,
    assessmentMode,
    {
      variationSeed: options?.variationSeed,
      excludeStemFingerprints: options?.excludeStemFingerprints,
    }
  );

  const theoryIndices = new Set<number>();
  if (format === 'theory') {
    chosen.forEach((_, idx) => theoryIndices.add(idx));
  } else if (format === 'mixed' && chosen.length >= 2) {
    const targetTheory = Math.max(1, Math.min(chosen.length - 1, Math.round(chosen.length * 0.35)));
    const rankedForTheory = chosen
      .map((c, idx) => ({
        idx,
        score:
          (c.cognitiveBand === 'analysis' ? 4 : c.cognitiveBand === 'application' ? 3 : 1) +
          (c.questionCategory === 'comparison' || c.questionCategory === 'cause_effect' ? 2 : 0),
      }))
      .sort((a, b) => b.score - a.score);
    for (const item of rankedForTheory.slice(0, targetTheory)) {
      theoryIndices.add(item.idx);
    }
  }

  const mapped: QuizQuestion[] = chosen.map((cand, index) => {
    const qNum = index + 1;
    if (theoryIndices.has(index)) {
      return convertCandidateToTheoryQuestion(cand, profile.subjectArea, qNum);
    }

    const opts = [cand.correctAnswer, ...cand.distractors.slice(0, 3)];
    const targetIdx =
      deterministicHashInt(`${cand.question}|${cand.correctAnswer}|${options?.variationSeed || ''}`) % 4;
    if (targetIdx !== 0) {
      const tmp = opts[0];
      opts[0] = opts[targetIdx];
      opts[targetIdx] = tmp;
    }

    return {
      id: `q-${qNum}`,
      number: qNum,
      type: 'objective',
      question: stripSummarySourceAndPageRefs(cand.question),
      options: opts.map((o) => stripSummarySourceAndPageRefs(o)),
      correctOptionIndex: targetIdx,
      expectedAnswer: stripSummarySourceAndPageRefs(opts[targetIdx]),
      maxMarks: 1,
      explanation: buildRichAcademicExplanation(cand, profile.subjectArea),
      topicTag: cand.topicTag,
      cognitiveBand: cand.cognitiveBand,
      questionCategory: cand.questionCategory,
    };
  });

  if (options?.shuffle) {
    return shuffleAssessmentQuestions(mapped);
  }

  return mapped;
}

/**
 * Builds a grounded academic baseline text when a student specifies a topic
 * without uploading a dedicated PDF or notes.
 */
export function getAcademicTopicPrimer(topicTitle: string): string {
  const clean = stripSourceFilenameFromTitle(topicTitle || 'Academic Studies');
  const lower = clean.toLowerCase();

  for (const item of CURATED_EDUCATIONAL_VISUALS) {
    if (item.matchPatterns.some((p) => p.test(clean) || p.test(lower))) {
      const labelSentences = (item.verifiedLabels || [])
        .map(
          (l) =>
            `${l.label} functions to ${l.detail || 'perform essential structural and operational roles'}.`
        )
        .join(' ');
      return `## ${item.conceptTitle}\n${clean} represents an essential domain within ${item.discipline}.\n${item.caption}\n${labelSentences}\nThis system exemplifies structured operational mechanisms, distinct functional tiers, and regulated physiological or physical control.`;
    }
  }

  let matchedSubject = 'General Studies';
  let peerTerms: string[] = [];
  for (const lex of SUBJECT_LEXICONS) {
    const matched = lex.terms.filter((t) => lower.includes(t));
    if (matched.length > 0) {
      matchedSubject = lex.subject;
      peerTerms = lex.peerTerms.slice(0, 4);
      break;
    }
  }

  if (peerTerms.length > 0) {
    const termClauses = peerTerms
      .map(
        (t, idx) =>
          `Dimension ${idx + 1} of ${clean} examines ${t}, which functions to regulate essential structural and operational mechanisms within ${matchedSubject}.`
      )
      .join('\n');
    return `## Overview of ${clean} (${matchedSubject})
${clean} is defined as the authoritative scholarly framework by which core principles and operational mechanisms are evaluated within ${matchedSubject}.
Primary categories of ${clean} are classified into theoretical modeling and empirical investigation.
Theoretical modeling functions to formulate governing equations, foundational definitions, and structural hypotheses.
Empirical investigation functions to test observed phenomena, validate quantitative criteria, and establish reproducible results.
${termClauses}
Direct intervention in ${clean} causes measurable adjustments in foundational equilibrium and performance indicators.
Altering primary variables in ${clean} results in corresponding functional changes across associated subsystems.
Mastery of ${clean} involves distinguishing governing laws from practical applications and evaluating quantitative empirical evidence.`;
  }

  return `## Overview of ${clean}
${clean} is defined as an established field of scholarly study and academic curriculum inquiry.
Primary principles of ${clean} are classified into core structural features and applied operational methodologies.
Core structural analysis functions to establish foundational definitions, operational parameters, and standard mechanisms.
Applied methodology functions to evaluate empirical performance, examine cause-and-effect relationships, and verify outcomes.
Investigation of ${clean} causes systematic differentiation between governing laws and secondary attributes across multiple perspectives.
Advanced inquiry in ${clean} results in validated conceptual models that integrate theoretical principles with empirical observations.`;
}

/**
 * 50/50 Hybrid Assessment Generator connected to /server/hybridIntelligenceEngine.ts.
 * Supports both document-grounded assessments (50% deterministic extraction/verification/shuffling +
 * 50% AI scenario/conceptual/analysis synthesis) and independent topic-based generation.
 */
export async function generateHybridAssessmentQuestions(params: {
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
}): Promise<{
  questions: QuizQuestion[];
  subjectArea: string;
  blueprint: AssessmentBlueprint;
  hybridArchitecture: HybridArchitectureMeta;
  insufficientSourceNote?: string | null;
}> {
  return executeHybridAssessmentGeneration({
    ...params,
    deterministicGenerate: generateGroundedQuizQuestions,
    buildBlueprint: buildAssessmentBlueprint,
    shuffleQuestions: shuffleAssessmentQuestions,
    getTopicPrimer: getAcademicTopicPrimer,
  });
}
