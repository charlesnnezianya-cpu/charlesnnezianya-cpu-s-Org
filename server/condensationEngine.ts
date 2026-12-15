import {
  ACADEMIC_STOP_WORDS,
  contentTokens,
  normalizedFingerprint,
  stripBoilerplatePrefix,
  tokenSimilarity,
  type AnalyzedUnit,
  type DocumentIntelligenceProfile,
  type ExtractedCauseEffect,
  type ExtractedCharacteristic,
  type ExtractedClassification,
  type ExtractedDefinition,
  type ExtractedDistinction,
  type ExtractedExample,
  type ExtractedFormula,
  type ExtractedProcess,
} from './documentEngine.ts';
import {
  cosineVectorSimilarity,
  extractYakeKeyphrases,
  type ExtractedSourceTable,
} from './cognitiveNlp.ts';
import type { StructuredSummary, SummaryLevel } from '../src/types/brainstine.ts';

const DANGLING_END_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'for', 'so', 'yet',
  'of', 'in', 'on', 'at', 'to', 'by', 'from', 'with', 'as', 'into',
  'through', 'during', 'between', 'among', 'against', 'within', 'without',
  'that', 'which', 'who', 'whom', 'whose', 'where', 'when', 'while',
  'such', 'including', 'like', 'is', 'are', 'was', 'were', 'be', 'been',
]);

function preserveProtectedParenthetical(inner: string): boolean {
  const t = inner.trim();
  if (!t) return false;
  // Keep chemical/math formulas, acronyms, numbers, units, exchange pairs, or short crucial glosses
  if (/[=→⇌+\-*/^%°₀-₉⁰-⁹]/.test(t)) return true;
  if (/\d/.test(t) && !/^(?:19|20)\d{2}[a-z]?$/.test(t) && !/^(?:fig|figure|table|sec|section|ch|chapter|page|p)\b/i.test(t)) {
    return true;
  }
  if (/^[A-Z][A-Z0-9/-]{1,10}$/.test(t)) return true; // Acronyms like ATP, OHLC, DNA, RNA, EUR/USD
  if (t.split(/\s+/).length <= 3 && !/^(?:above|below|e\.g\.|i\.e\.|etc\.?)$/i.test(t)) return true;
  return false;
}

function finalizeSentencePunctuation(text: string): string {
  let out = text.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
  if (!out) return '';
  out = out.replace(/^[,;:\-–—]+\s*/, '').trim();
  if (!out) return '';
  if (/^[a-z]/.test(out) && !/^(?:e\.g\.|i\.e\.|pH|pKa|mRNA|tRNA|rRNA|cDNA)/.test(out)) {
    out = out.charAt(0).toUpperCase() + out.slice(1);
  }
  if (!/[.!?)"'\]]$/.test(out) && !/[=→⇌]$/.test(out)) {
    out += '.';
  }
  return out;
}

/**
 * Replaces bloated formal phrasing and Latinate jargon with clear, concise,
 * student-friendly phrasing while preserving 100% of factual & technical accuracy.
 */
export function simplifyAcademicLanguage(
  text: string,
  definitions: ExtractedDefinition[] = []
): string {
  let out = text
    .replace(/\bis characterized by the fact that\b/gi, 'works because')
    .replace(/\bhas the (?:capacity|ability|potential) to\b/gi, 'can')
    .replace(/\bis (?:capable|able) of\b/gi, 'can')
    .replace(/\bexhibits a tendency to\b/gi, 'tends to')
    .replace(/\bfacilitates the process of\b/gi, 'helps')
    .replace(/\butilize(?:s|d|ing)?\b/gi, (m) => {
      const lower = m.toLowerCase();
      if (lower.endsWith('s')) return 'uses';
      if (lower.endsWith('d')) return 'used';
      if (lower.endsWith('ing')) return 'using';
      return 'use';
    })
    .replace(/\b((?:has|have|had|is|are|was|were)\s+)facilitated\b/gi, '$1enabled')
    .replace(/\bfacilitate(s|ing)?\b/gi, (m) => {
      const lower = m.toLowerCase();
      if (lower.endsWith('s')) return 'enables';
      if (lower.endsWith('ing')) return 'enabling';
      return 'enable';
    })
    .replace(/\bdemonstrate(?:s|d)?\b/gi, (m) =>
      m.toLowerCase().endsWith('s') ? 'shows' : m.toLowerCase().endsWith('d') ? 'showed' : 'show'
    )
    .replace(/\bpredominantly\b/gi, 'mainly')
    .replace(/\bprimarily\b/gi, 'mainly')
    .replace(/\bsubsequently\b/gi, 'then')
    .replace(/\bconsequently\b/gi, 'as a result')
    .replace(/\bnevertheless\b/gi, 'even so')
    .replace(/\bnonetheless\b/gi, 'even so')
    .replace(/\bfundamentally\b/gi, 'at its core')
    .replace(/\bin conjunction with\b/gi, 'with')
    .replace(/\bin the event that\b/gi, 'if')
    .replace(/\bprior to\b/gi, 'before')
    .replace(/\bsubsequent to\b/gi, 'after')
    .replace(/\bwith respect to\b/gi, 'about')
    .replace(/\bwith regard to\b/gi, 'about')
    .replace(/\bnecessitate(?:s|d)?\b/gi, (m) =>
      m.toLowerCase().endsWith('s') ? 'requires' : m.toLowerCase().endsWith('d') ? 'required' : 'require'
    )
    .replace(/\bdiminish(?:es|ed)?\b/gi, (m) =>
      m.toLowerCase().endsWith('es') ? 'reduces' : m.toLowerCase().endsWith('ed') ? 'reduced' : 'reduce'
    )
    .replace(/\baccumulates?\b/gi, (m) => (m.toLowerCase().endsWith('s') ? 'builds up' : 'build up'))
    .replace(/\bcommences?\b/gi, (m) => (m.toLowerCase().endsWith('s') ? 'begins' : 'begin'))
    .replace(/\bterminates?\b/gi, (m) => (m.toLowerCase().endsWith('s') ? 'ends' : 'end'))
    .replace(/\bsufficient\b/gi, 'enough')
    .replace(/\boptimal\b/gi, 'best');

  // Inline-gloss a single unfamiliar defined technical term if helpful and not already explained
  if (definitions.length > 0 && out.length >= 45) {
    const outLower = out.toLowerCase();
    for (const def of definitions.slice(0, 12)) {
      const termLower = def.term.toLowerCase();
      if (termLower.length < 5) continue;
      if (!outLower.includes(termLower)) continue;
      const snippet = def.rawDefinition.split(/[.;]/)[0].trim();
      if (
        snippet.length >= 10 &&
        snippet.length <= 54 &&
        !outLower.includes(snippet.slice(0, 18).toLowerCase()) &&
        !outLower.includes(`${termLower} is`) &&
        !outLower.includes(`${termLower} (`)
      ) {
        const escapedTerm = def.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const termRegex = new RegExp(`\\b(${escapedTerm})\\b`);
        const match = out.match(termRegex);
        if (match && out.split(/\s+/).length <= 18) {
          const gloss = /^[A-Z]{2,}/.test(snippet)
            ? snippet
            : snippet.charAt(0).toLowerCase() + snippet.slice(1);
          out = out.replace(termRegex, `$1 (${gloss})`);
          break;
        }
      }
    }
  }

  return finalizeSentencePunctuation(out);
}

/**
 * Generates a student-friendly plain-language breakdown for dense or complex concepts
 * using ONLY information present in the source document.
 */
export function buildPlainLanguageExplanation(
  text: string,
  definitions: ExtractedDefinition[] = []
): string {
  const condensed = condenseAcademicSentence(text, 'short');
  if (!condensed) return '';

  let plain = simplifyAcademicLanguage(condensed, definitions);

  // Split dense multi-clause contrast or causal statements into crisp cause/contrast flow
  const whereasMatch = plain.match(/^(.{15,120}?),\s+whereas\s+(.{15,120}?)[.?!]?$/i);
  if (whereasMatch) {
    plain = `${whereasMatch[1].trim()}. By contrast, ${whereasMatch[2].trim()}.`;
  } else {
    const becauseMatch = plain.match(/^(.{15,120}?)\s+because\s+(.{15,120}?)[.?!]?$/i);
    if (becauseMatch) {
      plain = `${becauseMatch[1].trim()} — this happens because ${becauseMatch[2].trim()}.`;
    }
  }

  // If simplification still matches condensed or source text closely, weave a grounded term meaning or mechanism summary
  const sourceNorm = normalizedFingerprint(text);
  const condensedNorm = normalizedFingerprint(condensed);
  const plainNorm = normalizedFingerprint(plain);
  if (sourceNorm === plainNorm || condensedNorm === plainNorm) {
    for (const def of definitions.slice(0, 14)) {
      const tl = def.term.toLowerCase();
      if (
        tl.length >= 4 &&
        plain.toLowerCase().includes(tl) &&
        !plain.toLowerCase().includes(def.rawDefinition.slice(0, 20).toLowerCase())
      ) {
        const shortMean = def.rawDefinition.split(/[.;]/)[0].trim();
        if (shortMean.length >= 12 && shortMean.length <= 105) {
          const safeMean = /^[A-Z]{2,}/.test(shortMean)
            ? shortMean
            : shortMean.charAt(0).toLowerCase() + shortMean.slice(1);
          return finalizeSentencePunctuation(`${def.term} means ${safeMean}`);
        }
      }
    }
    return '';
  }

  return finalizeSentencePunctuation(plain);
}

/**
 * Deterministically condenses an academic sentence by removing rhetorical lead-ins,
 * non-essential parenthetical padding, verbose syntactic constructions, and trailing
 * secondary filler clauses—strictly preserving formulas, quantities, units, and meaning.
 */
export function condenseAcademicSentence(
  rawText: string,
  level: SummaryLevel,
  options?: { preserveContrast?: boolean; preserveFormula?: boolean }
): string {
  let text = stripBoilerplatePrefix(rawText).trim();
  if (!text) return '';

  // 1. Strip scholarly discourse openers & textbook framing (including prepositional insertions)
  text = text
    .replace(
      /^(?:it is (?:widely|generally|broadly|commonly|universally) (?:acknowledged|recognized|accepted|understood|observed|known)(?:\s+(?:in|across|within|among)\s+[^,]{3,48})?\s+that|from a (?:theoretical|practical|broader|scientific|historical|economic) perspective,?|in modern (?:academic )?study,?|researchers (?:and practitioners )?(?:often|frequently) (?:observe|note|emphasize) that|to understand [^,]{3,45},\s*(?:it is important to note that|note that|we must first understand that)?|first and foremost,?|to put it simply,?|in other words,?|as a matter of fact,?|needless to say,?|for all practical purposes,?|specifically speaking,?|it (?:should|must) be (?:noted|emphasized|remembered|highlighted|understood) that|it is (?:important|worth|essential|critical) to (?:note|remember|understand|recognize) that|as previously (?:noted|mentioned|explained|established),?)\s*/gi,
      ''
    )
    .trim();

  // 2. Strip citation / cross-reference / meta parentheticals while protecting formulas, units, acronyms
  text = text.replace(/\(([^()]{1,120})\)/g, (full, inner: string) => {
    if (
      /^(?:see\s|fig\.?|figure\s|table\s|sec\.?|section\s|ch\.?|chapter\s|page\s|pp?\.|et al\.|(?:19|20)\d{2}[a-z]?$|as (?:shown|discussed|noted|illustrated|earlier)\b|which\s+(?:is|will|can)\b|for example\b|for instance\b)/i.test(
        inner.trim()
      )
    ) {
      return '';
    }
    if (preserveProtectedParenthetical(inner)) {
      return full;
    }
    return (level === 'comprehensive' || level === 'detailed') && inner.trim().split(/\s+/).length <= 7 ? full : '';
  });

  // 3. Concise syntactic tightening (meaning-preserving & grammatically clean)
  text = text
    .replace(/\bdue to the fact that\b/gi, 'because')
    .replace(/\bowing to the fact that\b/gi, 'because')
    .replace(/\bon account of the fact that\b/gi, 'because')
    .replace(/\bbecause of the fact that\b/gi, 'because')
    .replace(/\bin spite of the fact that\b/gi, 'although')
    .replace(/\bdespite the fact that\b/gi, 'although')
    .replace(/\bplay a (?:key|crucial|vital|major|important|central|significant) role\s+(?:in order\s+)?to\s+allow\b/gi, 'help')
    .replace(/\bplays a (?:key|crucial|vital|major|important|central|significant) role\s+(?:in order\s+)?to\s+allow\b/gi, 'helps')
    .replace(/\bplay a (?:key|crucial|vital|major|important|central|significant) role in\b/gi, 'drive')
    .replace(/\bplays a (?:key|crucial|vital|major|important|central|significant) role in\b/gi, 'drives')
    .replace(/\bplay a (?:key|crucial|vital|major|important|central|significant) role to\b/gi, 'help')
    .replace(/\bplays a (?:key|crucial|vital|major|important|central|significant) role to\b/gi, 'helps')
    .replace(/\bin order to allow\b/gi, 'to let')
    .replace(/\bin order to\b/gi, 'to')
    .replace(/\bfor the purpose of\b/gi, 'for')
    .replace(/\bwith the aim of\b/gi, 'to')
    .replace(/\ba (?:large|great|considerable|significant) number of\b/gi, 'many')
    .replace(/\ba (?:wide|broad) (?:variety|range) of\b/gi, 'various')
    .replace(/\bserves as a (?:means|mechanism|way) (?:to|for)\b/gi, 'enables')
    .replace(/\bresults in the (?:production|formation|creation|generation) of\b/gi, 'produces')
    .replace(/\bleads to an? (?:increase|rise) in\b/gi, 'increases')
    .replace(/\bleads to an? (?:decrease|decline|reduction|drop) in\b/gi, 'reduces')
    .replace(/\btakes place (inside|within|in|at|during)\b/gi, 'occurs $1')
    .replace(/\bon the basis of\b/gi, 'based on')
    .replace(/\bin the absence of\b/gi, 'without')
    .replace(/\bin the presence of\b/gi, 'with')
    .replace(/\bthroughout the course of\b/gi, 'during')
    .replace(/\bat the present time\b/gi, 'currently')
    .replace(/\bis defined as being\b/gi, 'is')
    .replace(/\bis defined as\b/gi, 'is')
    .replace(/\bguarantees that every subsequent\b/gi, 'ensures every')
    .replace(/\bmost recently committed\b/gi, 'latest')
    .replace(/\bby waiting for\b/gi, 'via')
    .replace(/\bacross geographically distributed regions\b/gi, 'across regions')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const hasFormula =
    Boolean(options?.preserveFormula) ||
    /[→⇌]|(?:^|\s)[A-Za-zΔαβγλμθπρσωΩ][A-Za-z0-9_₀-₉⁰-⁹']*\s*[=≈∝]\s*\S/.test(text);
  const hasContrast =
    Boolean(options?.preserveContrast) ||
    /\b(whereas|unlike|in contrast|differs from|compared (?:to|with)|rather than)\b/i.test(text);

  // 4. Trim bloated secondary trailing clauses ONLY in short mode when sentence is overly verbose
  //    In detailed and comprehensive modes, preserve full explanatory clauses, conditions, and rationales!
  const words = text.split(/\s+/).filter(Boolean);

  if (level === 'short' && !hasFormula && words.length > 18) {
    // Strip trailing "; additionally/moreover/furthermore ..." elaboration in short executive summaries
    const semiIdx = text.search(/;\s+(?:additionally|furthermore|moreover|consequently|in addition|similarly)\b/i);
    if (semiIdx >= 28) {
      const head = text.slice(0, semiIdx).trim();
      if (head.split(/\s+/).length >= 8) {
        text = head;
      }
    }

    // Only trim non-restrictive relative glosses if still > 21 words and no critical mechanism/condition in tail
    const currentWords = text.split(/\s+/).filter(Boolean);
    if (!hasContrast && currentWords.length > 21) {
      const relMatch = text.match(
        /^(.{28,}?),\s+(?:which (?:often|typically|generally|essentially|ultimately)\b|in turn\b)(.+)$/i
      );
      if (relMatch) {
        const candidateHead = relMatch[1].trim();
        const tailText = relMatch[2];
        const tailHasCriticalData =
          /[=→⇌]|(?:\d+(?:\.\d+)?\s*(?:%|°|m\/s|kg|mol|kJ|ATP|NADH))/.test(tailText) ||
          /\b(?:because|since|unless|prevents|enables|produces|causes|inhibits|triggers|synthesizes)\b/i.test(tailText);
        const headWords = candidateHead.split(/\s+/);
        const lastWord = headWords[headWords.length - 1]?.toLowerCase().replace(/[^a-z]/g, '') || '';
        if (headWords.length >= 8 && !tailHasCriticalData && !DANGLING_END_WORDS.has(lastWord)) {
          text = candidateHead;
        }
      }
    }
  }

  // Remove purely empty verbal fillers across non-comprehensive levels without cutting substantive meaning
  if (level !== 'comprehensive') {
    text = text.replace(
      /,\s+(?:in (?:many|most|several) (?:cases|respects|ways)|as (?:generally|widely) understood|at least in part),/gi,
      ','
    );
  }

  text = simplifyAcademicLanguage(text);

  return finalizeSentencePunctuation(text);
}

interface ParsedSubjectPredicate {
  subject: string;
  subjectNorm: string;
  predicate: string;
}

function parseSubjectPredicate(sentence: string): ParsedSubjectPredicate | null {
  const clean = sentence.trim().replace(/[.!?]+$/, '');
  if (!clean || /[=→⇌]/.test(clean) || /\b(?:whereas|unlike|although)\b/i.test(clean)) {
    return null;
  }
  const match = clean.match(
    /^(?:The\s+|An?\s+)?([A-Z][A-Za-z0-9₀-₉'/-]*(?:\s+[A-Za-z0-9₀-₉'/-]+){0,4})\s+((?:is|are|was|were|has|have|can|may|will|converts?|produces?|synthesizes?|catalyzes?|reduces?|increases?|causes?|drives?|occurs?|uses?|requires?|operates?|regulates?|measures?|represents?|contains?|stores?|transfers?|carries?|absorbs?|lowers?|breaks?\s+down|consists?|enforces?|maintains?|divides?|relies?|generates?|triggers?|prevents?|enables?|allows?|supports?|controls?|governs?|balances?)\s+.{10,240})$/
  );
  if (!match) return null;
  const subject = match[1].trim();
  const subjectNorm = subject.toLowerCase().replace(/^(?:the|an?)\s+/, '').replace(/s$/, '');
  if (subjectNorm.length < 3 || /^(?:it|this|that|these|those|there|here|they|such)$/.test(subjectNorm)) {
    return null;
  }
  return {
    subject,
    subjectNorm,
    predicate: match[2].trim(),
  };
}

function applyAntecedentContext(unit: AnalyzedUnit): string {
  const text = unit.formattedText;
  const sub = unit.antecedentSubject?.trim();
  if (!sub) return text;
  if (
    /^(?:It\s+(?:should|must|can|may|might|will|could|would)\s+be\s+(?:noted|emphasized|remembered|highlighted|understood|observed|acknowledged|recognized|seen)\b|It\s+(?:is|was|has\s+been)\s+(?:important|worth|essential|critical|clear|evident|apparent|possible|likely|unlikely|true|widely|generally|broadly|commonly|often|noted|acknowledged|recognized|understood|observed|shown|established|assumed|estimated)\b)/i.test(
      text.trim()
    )
  ) {
    return text;
  }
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

/**
 * Merges and condenses related study units (including units originating across
 * different pages or sections) into cohesive, non-repetitive synthesized study notes.
 */
export function fuseRelatedUnits(
  units: AnalyzedUnit[],
  level: SummaryLevel,
  options?: { maxItems?: number; definitions?: ExtractedDefinition[] }
): string[] {
  if (units.length === 0) return [];
  const maxItems = options?.maxItems ?? units.length;
  const definitions = options?.definitions ?? [];

  const condensedItems = units
    .map((u) => {
      const contextualText = applyAntecedentContext(u);
      const condensed = condenseAcademicSentence(contextualText, level);
      return {
        unit: u,
        condensed,
        parsed: parseSubjectPredicate(condensed),
        tokens: contentTokens(condensed),
      };
    })
    .filter((item) => item.condensed.length >= 14);

  const usedIndices = new Set<number>();
  const fusedOutputs: string[] = [];
  const maxMergedWords =
    level === 'short' ? 22 : level === 'simple' ? 34 : level === 'detailed' ? 54 : 76;

  for (let i = 0; i < condensedItems.length; i++) {
    if (fusedOutputs.length >= maxItems) break;
    if (usedIndices.has(i)) continue;
    usedIndices.add(i);

    const primary = condensedItems[i];
    let mergedText = primary.condensed;
    let didMerge = false;

    // 1. Merge complementary units sharing the same core subject (across paragraphs or pages)
    if (primary.parsed) {
      for (let j = i + 1; j < condensedItems.length; j++) {
        if (usedIndices.has(j)) continue;
        const secondary = condensedItems[j];
        if (!secondary.parsed) continue;
        if (secondary.parsed.subjectNorm !== primary.parsed.subjectNorm) continue;

        const sim = tokenSimilarity(primary.tokens, secondary.tokens);
        // If essentially identical, absorb without adding bloat
        if (sim.containment >= 0.78 && sim.jaccard >= 0.62) {
          usedIndices.add(j);
          continue;
        }

        // Merge distinct predicates cleanly under one synthesized academic explanation while preserving number agreement
        const pred1 = primary.parsed.predicate.replace(/^also\s+/i, '');
        const pred2 = secondary.parsed.predicate.replace(/^also\s+/i, '');
        const isDef1 = /^(?:is|are)\s+(?:a|an|the)\s+/i.test(pred1);
        const isAction2 = !/^(?:is|are)\s+(?:a|an|the)\s+/i.test(pred2);

        const isPlural1 =
          /^(?:are|were|have)\b/i.test(pred1) ||
          (/s$/i.test(primary.parsed.subject) && !/(?:sis|ss|us|is)$/i.test(primary.parsed.subject));
        const isPlural2 =
          /^(?:are|were|have)\b/i.test(pred2) ||
          (/s$/i.test(secondary.parsed.subject) && !/(?:sis|ss|us|is)$/i.test(secondary.parsed.subject));
        const subjectsAgreeInNumber = isPlural1 === isPlural2;

        let candidateMerge = '';
        if (subjectsAgreeInNumber && isDef1 && isAction2) {
          const appositive = pred1.replace(/^(?:is|are)\s+/i, '');
          const pronoun = isPlural1 ? 'they' : 'it';
          if (appositive.split(/\s+/).length <= 14) {
            candidateMerge = `${primary.parsed.subject} (${appositive}) ${pred2}`;
          } else {
            candidateMerge = `${primary.parsed.subject} ${pred1}; moreover, ${pronoun} ${pred2}`;
          }
        } else if (subjectsAgreeInNumber) {
          candidateMerge = `${primary.parsed.subject} ${pred1}, and ${pred2}`;
        } else {
          const secLead = /^[A-Z]{2,}/.test(secondary.condensed)
            ? secondary.condensed
            : secondary.condensed.charAt(0).toLowerCase() + secondary.condensed.slice(1);
          candidateMerge = `${primary.parsed.subject} ${pred1}; additionally, ${secLead.replace(/[.!?]+$/, '')}`;
        }

        const mergeWords = candidateMerge.split(/\s+/).filter(Boolean).length;
        if (candidateMerge && mergeWords <= maxMergedWords) {
          mergedText = finalizeSentencePunctuation(candidateMerge);
          usedIndices.add(j);
          didMerge = true;
          break;
        }
      }
    }

    // 2. Discourse-cohesive adjacent elaboration fusion (definition/premise + causal/mechanism follow-up)
    if (
      !didMerge &&
      level !== 'short' &&
      !/[=→⇌]/.test(mergedText) &&
      i + 1 < condensedItems.length &&
      !usedIndices.has(i + 1)
    ) {
      const next = condensedItems[i + 1];
      const orderGap = Math.abs(next.unit.orderIndex - primary.unit.orderIndex);
      const hasFormula2 = /[=→⇌]/.test(next.condensed);
      if (orderGap <= 2 && !hasFormula2 && !next.unit.isStep) {
        const sim = tokenSimilarity(primary.tokens, next.tokens);
        let sharedCount = 0;
        for (const tok of primary.tokens) {
          if (next.tokens.has(tok)) sharedCount++;
        }
        const topicCos =
          primary.unit.topicVector && next.unit.topicVector
            ? cosineVectorSimilarity(primary.unit.topicVector, next.unit.topicVector)
            : 0;
        const isSameConceptFlow = sharedCount >= 1 && (topicCos >= 0.7 || sim.jaccard >= 0.16);

        if (sim.containment >= 0.8 && sim.jaccard >= 0.64) {
          usedIndices.add(i + 1);
        } else if (isSameConceptFlow) {
          const isExplicitFollowUp =
            /^(?:As a result|Consequently|Therefore|Thus|In turn|This\s+(?:causes|enables|allows|leads|produces|triggers|reduces|increases|prevents))\b/i.test(
              next.condensed
            ) ||
            /\b(?:because|which\s+(?:causes|enables|produces|triggers)|thereby|resulting in)\b/i.test(
              next.condensed
            );
          const combinedWords =
            mergedText.split(/\s+/).length + next.condensed.split(/\s+/).length;
          if (isExplicitFollowUp && combinedWords <= maxMergedWords) {
            const headNoDot = mergedText.replace(/[.!?]+$/, '');
            const tailClean = next.condensed.replace(/^(?:As a result|Consequently|Therefore|Thus),?\s*/i, (m) =>
              m.toLowerCase()
            );
            const safeTail = /^[A-Z]{2,}/.test(tailClean)
              ? tailClean
              : tailClean.charAt(0).toLowerCase() + tailClean.slice(1);
            const joined = /^(?:as a result|consequently|therefore|thus)/i.test(tailClean)
              ? `${headNoDot}; ${tailClean}`
              : `${headNoDot}; ${safeTail}`;
            mergedText = finalizeSentencePunctuation(joined);
            usedIndices.add(i + 1);
          }
        }
      }
    }

    // Subsumption check against already emitted fused outputs
    const mergedToks = contentTokens(mergedText);
    const alreadyCovered = fusedOutputs.some((prev) => {
      const prevToks = contentTokens(prev);
      const { jaccard, containment } = tokenSimilarity(mergedToks, prevToks);
      if (jaccard >= 0.72) return true;
      if (containment >= 0.84) {
        let novel = 0;
        for (const t of mergedToks) {
          if (t.length >= 4 && !prevToks.has(t)) novel++;
        }
        return novel < 2;
      }
      return false;
    });
    if (alreadyCovered) continue;

    if (level === 'short') {
      mergedText = simplifyAcademicLanguage(mergedText, definitions);
    }
    fusedOutputs.push(finalizeSentencePunctuation(mergedText));
  }

  return fusedOutputs.slice(0, maxItems);
}

/**
 * Synthesizes analyzed academic units into cohesive, natural essay-style prose paragraphs
 * rather than fragmented single-sentence bullet items.
 * - Short: 1 crisp conceptual synthesis paragraph (max ~2 tightly fused sentences).
 * - Detailed: 1-2 balanced analytical paragraphs connecting core principles, definitions, and distinctions.
 * - Comprehensive: 2-4 thorough multi-sentence essay paragraphs weaving mechanisms, evidence, and relationships.
 */
export function synthesizeAcademicParagraphs(
  units: AnalyzedUnit[],
  level: SummaryLevel,
  options: {
    maxSentences?: number;
    maxParagraphs?: number;
    definitions?: ExtractedDefinition[];
    sanitizeFn?: (s: string) => string;
  } = {}
): string[] {
  if (units.length === 0) return [];

  const maxSentences =
    options.maxSentences ??
    (level === 'short' ? 2 : level === 'simple' ? 4 : level === 'detailed' ? 6 : 12);
  const maxParagraphs =
    options.maxParagraphs ??
    (level === 'short' ? 1 : level === 'simple' ? 2 : level === 'detailed' ? 2 : 4);

  const rawSentences = fuseRelatedUnits(units, level, {
    maxItems: maxSentences,
    definitions: options.definitions,
  })
    .map((s) => (options.sanitizeFn ? options.sanitizeFn(s) : s))
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);

  if (rawSentences.length === 0) return [];
  if (rawSentences.length === 1 || maxParagraphs === 1) {
    return [rawSentences.map(finalizeSentencePunctuation).join(' ')];
  }

  const targetParagraphSize =
    level === 'comprehensive'
      ? 3
      : level === 'detailed'
        ? 3
        : 2;

  const paragraphs: string[] = [];
  let currentSentences: string[] = [];

  for (let i = 0; i < rawSentences.length; i++) {
    const sentence = finalizeSentencePunctuation(rawSentences[i]);
    if (currentSentences.length === 0) {
      currentSentences.push(sentence);
      continue;
    }

    const prevToks = contentTokens(currentSentences[currentSentences.length - 1]);
    const currToks = contentTokens(sentence);
    const sim = tokenSimilarity(prevToks, currToks);
    const currentWords = currentSentences.join(' ').split(/\s+/).filter(Boolean).length;

    const shouldSplitParagraph =
      paragraphs.length + 1 < maxParagraphs &&
      (currentSentences.length >= targetParagraphSize ||
        currentWords >= (level === 'comprehensive' ? 88 : 68) ||
        (currentSentences.length >= 2 && sim.jaccard < 0.04 && i < rawSentences.length - 1));

    if (shouldSplitParagraph) {
      paragraphs.push(currentSentences.join(' '));
      currentSentences = [sentence];
    } else {
      currentSentences.push(sentence);
    }
  }

  if (currentSentences.length > 0) {
    paragraphs.push(currentSentences.join(' '));
  }

  // Merge a trailing orphan short sentence into the preceding paragraph if needed so prose reads fluidly
  if (paragraphs.length > 1) {
    const lastWords = paragraphs[paragraphs.length - 1].split(/\s+/).filter(Boolean).length;
    if (lastWords < 18 && paragraphs[paragraphs.length - 2].split(/\s+/).filter(Boolean).length < 95) {
      const tail = paragraphs.pop()!;
      paragraphs[paragraphs.length - 1] = `${paragraphs[paragraphs.length - 1]} ${tail}`;
    }
  }

  return paragraphs.slice(0, maxParagraphs);
}

/**
 * Composes an original, document-wide introduction synthesizing the central thesis,
 * cross-section topical arc, and key analytical anchors—never just echoing sentence 1 verbatim.
 */
export function composeDocumentOverview(
  profile: DocumentIntelligenceProfile,
  level: SummaryLevel,
  sanitizeFn: (s: string) => string
): { overview: string; usedFingerprints: string[] } {
  const usedFingerprints: string[] = [];

  const titleClean = profile.title.trim();
  const namedSections = profile.sections
    .map((s) => s.heading)
    .filter((h) => !/^Page \d+$/i.test(h) && !/^Core Content$/i.test(h));

  // Pick central high-salience prose anchor distinct from raw equations
  const rankedProse = [...profile.units]
    .filter(
      (u) =>
        !/^\s*[A-Za-zΔ]+\s*[=∝]/.test(u.formattedText) &&
        !u.isStep &&
        u.formattedText.length >= 28
    )
    .sort((a, b) => {
      const aLeadBonus = a.orderIndex <= 3 ? 1.25 : 1;
      const bLeadBonus = b.orderIndex <= 3 ? 1.25 : 1;
      return b.score * bLeadBonus - a.score * aLeadBonus;
    });

  const leadUnit = rankedProse[0] || profile.units[0];
  let thesisSentence = '';

  if (profile.centralThesis) {
    thesisSentence = condenseAcademicSentence(profile.centralThesis, level);
  } else if (leadUnit) {
    thesisSentence = condenseAcademicSentence(leadUnit.formattedText, level);
    usedFingerprints.push(leadUnit.fingerprint);
  }

  if (leadUnit) {
    usedFingerprints.push(leadUnit.fingerprint);
  }

  // Synthesize multi-section thematic arc (beginning -> middle -> conclusion)
  const parts: string[] = [];
  if (thesisSentence) {
    parts.push(thesisSentence);
  }

  if (namedSections.length >= 2) {
    const sampleHeadings =
      namedSections.length <= 4
        ? namedSections
        : level === 'comprehensive'
          ? selectDistributedSections(namedSections, Math.min(6, namedSections.length))
          : [
              namedSections[0],
              namedSections[Math.floor(namedSections.length / 2)],
              namedSections[namedSections.length - 1],
            ];
    const uniqueSample = Array.from(new Set(sampleHeadings));
    const coreThemes =
      uniqueSample.length >= 2
        ? `${uniqueSample.slice(0, -1).join(', ')}, and ${uniqueSample[uniqueSample.length - 1]}`
        : uniqueSample[0];

    const scopeLine =
      level === 'short'
        ? `Key areas: ${coreThemes}.`
        : level === 'simple'
          ? `Main topics include ${coreThemes}.`
          : level === 'detailed'
            ? `Key topics include ${coreThemes}.`
            : `Covers ${namedSections.length} core topics spanning ${coreThemes}.`;
    parts.push(scopeLine);
  } else if (profile.keyPhrases.length >= 3) {
    const topPhrases = profile.keyPhrases.slice(0, 4).join(', ');
    parts.push(`Focuses on ${topPhrases}.`);
  }

  // Add a distinct synthesis anchor from middle/late document when long multi-part material warrants integration
  if (level !== 'short' && level !== 'simple' && profile.units.length >= 26 && rankedProse.length >= 2) {
    const leadToks = contentTokens(thesisSentence);
    const lateAnchor = rankedProse.find((u) => {
      if (usedFingerprints.includes(u.fingerprint)) return false;
      const sim = tokenSimilarity(leadToks, u.tokens);
      return sim.containment < 0.45 && u.orderIndex >= Math.floor(profile.units.length * 0.4);
    });
    if (lateAnchor) {
      const condensedAnchor = condenseAcademicSentence(lateAnchor.formattedText, level);
      if (condensedAnchor) {
        parts.push(condensedAnchor);
        usedFingerprints.push(lateAnchor.fingerprint);
      }
    }
  }

  const combined = sanitizeFn(parts.join(' ').replace(/\s{2,}/g, ' ').trim());
  return {
    overview:
      level === 'short' || level === 'simple'
        ? simplifyAcademicLanguage(combined, profile.definitions)
        : combined,
    usedFingerprints,
  };
}

/**
 * Selects sections stratified across the entire document (beginning, middle, end)
 * so closing chapters are never truncated in Simple or Detailed summaries.
 */
export function selectDistributedSections<T>(sections: T[], maxCount: number): T[] {
  if (sections.length <= maxCount) return [...sections];
  if (maxCount <= 0) return [];
  if (maxCount === 1) return [sections[0]];

  const pickedIndices = new Set<number>();
  pickedIndices.add(0);
  pickedIndices.add(sections.length - 1);

  for (let k = 1; k < maxCount - 1; k++) {
    const idx = Math.round((k * (sections.length - 1)) / (maxCount - 1));
    pickedIndices.add(idx);
  }

  return Array.from(pickedIndices)
    .sort((a, b) => a - b)
    .slice(0, maxCount)
    .map((idx) => sections[idx]);
}

/**
 * Composes a holistic closing recap that synthesizes cross-section connections,
 * causal/quantitative principles, and closing takeaways WITHOUT copying keyTakeaways verbatim.
 */
export function composeFinalRecap(
  profile: DocumentIntelligenceProfile,
  keyTakeaways: string[],
  level: SummaryLevel,
  sanitizeFn: (s: string) => string,
  excludedTexts: string[] = []
): string[] {
  if (level === 'short' || (profile.quality.isBrief && profile.units.length <= 2)) {
    return [];
  }

  const isLargeDoc = profile.units.length >= 28;
  const recapTarget =
    level === 'comprehensive'
      ? (isLargeDoc ? 5 : 1)
      : level === 'detailed'
        ? (isLargeDoc ? 3 : 1)
        : level === 'simple'
          ? (isLargeDoc ? 2 : 1)
          : 1;
  const recap: string[] = [];
  const excludedPool = [...keyTakeaways, ...excludedTexts];
  const excludedFps = new Set(excludedPool.map((t) => normalizedFingerprint(t)));
  const excludedTokens = excludedPool.map((t) => contentTokens(t));

  const isTooCloseToRendered = (candidate: string): boolean => {
    const fp = normalizedFingerprint(candidate);
    if (!fp || excludedFps.has(fp)) return true;
    const toks = contentTokens(candidate);
    return excludedTokens.some((prevToks) => {
      const { jaccard, containment } = tokenSimilarity(toks, prevToks);
      return jaccard >= 0.56 || containment >= 0.72;
    });
  };

  const isPairAlreadyMentioned = (a: string, b: string): boolean => {
    const al = a.toLowerCase();
    const bl = b.toLowerCase();
    return excludedPool.some((txt) => {
      const tl = txt.toLowerCase();
      return tl.includes(al) && tl.includes(bl);
    });
  };

  // 1. High-level progression synthesis when sections span multiple chapters (skip if already stated in overview/revision)
  const namedSecs = profile.sections
    .map((s) => s.heading)
    .filter((h) => !/^Page \d+$/i.test(h) && !/^Core Content$/i.test(h));
  if (
    namedSecs.length >= 2 &&
    recap.length < recapTarget &&
    !isPairAlreadyMentioned(namedSecs[0], namedSecs[namedSecs.length - 1])
  ) {
    const arcNote = sanitizeFn(
      `Overall, the subject progresses systematically from ${namedSecs[0]} through ${namedSecs[namedSecs.length - 1]}.`
    );
    if (arcNote && !isTooCloseToRendered(arcNote)) {
      recap.push(arcNote);
    }
  }

  // 2. Cross-section integration synthesis ONLY if not already covered in Cause & Formula Checks
  for (const rel of profile.sectionRelationships) {
    if (recap.length >= recapTarget) break;
    if (isPairAlreadyMentioned(rel.fromSection, rel.toSection)) continue;
    const concepts = rel.sharedConcepts.slice(0, 2).join(' and ');
    if (!concepts) continue;
    const note = sanitizeFn(
      `Across the broader framework, ${rel.fromSection} and ${rel.toSection} intersect closely around ${concepts}.`
    );
    if (note && !isTooCloseToRendered(note)) {
      recap.push(note);
    }
  }

  // 2. Cross-page concept cluster synthesis
  for (const cluster of profile.conceptClusters.slice(0, 2)) {
    if (recap.length >= recapTarget) break;
    if (cluster.sectionHeadings.length < 2 && cluster.pageNumbers.length < 2) continue;
    const scopeLabel =
      cluster.sectionHeadings.length >= 2
        ? `${cluster.sectionHeadings.slice(0, 2).join(' and ')}`
        : 'multiple parts of the material';
    const note = sanitizeFn(
      `A unifying thread throughout ${scopeLabel} centers on ${cluster.conceptLabel}.`
    );
    if (note && !isTooCloseToRendered(note)) {
      recap.push(note);
    }
  }

  // 3. Process / mechanism flow synthesis if processes exist (concise start->finish flow)
  if (profile.processes.length > 0 && recap.length < recapTarget) {
    const proc = profile.processes[0];
    if (proc.steps.length >= 2) {
      const firstStep = condenseAcademicSentence(proc.steps[0].rawText, 'short').replace(/[.!?]+$/, '').trim();
      const lastStep = condenseAcademicSentence(proc.steps[proc.steps.length - 1].rawText, 'short').replace(/[.!?]+$/, '').trim();
      const safeFirst = /^[A-Z]{2,}/.test(firstStep)
        ? firstStep
        : firstStep.charAt(0).toLowerCase() + firstStep.slice(1);
      const safeLast = /^[A-Z]{2,}/.test(lastStep)
        ? lastStep
        : lastStep.charAt(0).toLowerCase() + lastStep.slice(1);
      const firstLooksClausal = /\b(?:is|are|was|were|occurs|begins|starts|enters|receives|produces|converts)\b/i.test(
        firstStep
      );
      const synth = sanitizeFn(
        firstLooksClausal
          ? `In terms of mechanism, ${proc.heading} begins when ${safeFirst} and concludes as ${safeLast}.`
          : `In terms of workflow, ${proc.heading} starts with "${firstStep}" and concludes with "${lastStep}".`
      );
      if (
        synth &&
        !isTooCloseToRendered(synth) &&
        !recap.some((r) => tokenSimilarity(contentTokens(r), contentTokens(synth)).containment >= 0.65)
      ) {
        recap.push(synth);
      }
    }
  }

  // 4. Concluding insight from the closing third of the document (only if genuinely distinct from rendered bullets/examples)
  if (profile.units.length >= 4 && recap.length < recapTarget) {
    const tailStart = Math.floor(profile.units.length * 0.65);
    const closingCandidates = [...profile.units.slice(tailStart)]
      .filter((u) => !/^(?:for example|for instance|e\.g\.)\b/i.test(u.formattedText))
      .sort((a, b) => b.score - a.score);
    for (const cu of closingCandidates) {
      if (recap.length >= recapTarget) break;
      const condensed = sanitizeFn(condenseAcademicSentence(cu.formattedText, 'short'));
      if (
        condensed &&
        !isTooCloseToRendered(condensed) &&
        !recap.some((r) => tokenSimilarity(contentTokens(r), contentTokens(condensed)).containment >= 0.65)
      ) {
        recap.push(condensed);
        break;
      }
    }
  }

  // 5. Formula integrative wrap-up if still below target
  if (profile.formulas.length > 0 && recap.length < recapTarget) {
    const f = profile.formulas[0];
    const note = sanitizeFn(
      `Quantitative synthesis centers on applying ${f.name} (${f.expressionOrStructure}) within ${profile.subjectArea.toLowerCase()} reasoning.`
    );
    if (note && !isTooCloseToRendered(note)) {
      recap.push(note);
    }
  }

  const cleaned = recap.slice(0, recapTarget).map((r) =>
    level !== 'comprehensive' ? simplifyAcademicLanguage(r, profile.definitions) : r
  );
  if (cleaned.length <= 1) return cleaned;
  // Combine sentences into 1-2 cohesive closing essay paragraphs
  if (cleaned.length <= 3) {
    return [cleaned.map(finalizeSentencePunctuation).join(' ')];
  }
  const mid = Math.ceil(cleaned.length / 2);
  return [
    cleaned.slice(0, mid).map(finalizeSentencePunctuation).join(' '),
    cleaned.slice(mid).map(finalizeSentencePunctuation).join(' '),
  ];
}

/**
 * Computes the actual word count of the rendered condensed summary content
 * (excluding metadata header chrome).
 */
export function computeRenderedSummaryWordCount(
  summary: Omit<StructuredSummary, 'markdown' | 'wordCount'>
): number {
  const segments: string[] = [
    summary.title,
    summary.topicOverview,
    ...summary.mainConcepts.flatMap((c) => [
      c.heading,
      ...c.sourcePoints,
      c.aiClarification || '',
      ...(c.subsections?.flatMap((sub) => [
        sub.heading,
        ...sub.points,
        ...(sub.nestedSubsections?.flatMap((nest) => [nest.heading, ...nest.points]) ?? []),
      ]) ?? []),
      ...(c.examples ?? []),
    ]),
    ...summary.importantDefinitions.flatMap((d) => [d.term, d.definition]),
    ...(summary.classificationsAndTypes?.flatMap((cls) => [
      cls.topic,
      cls.overviewStatement,
      ...cls.types.flatMap((t) => [
        t.name,
        t.explanation,
        ...(t.characteristics ?? []),
        ...(t.examples ?? []),
      ]),
      cls.comparisonNote ?? '',
    ]) ?? []),
    ...(summary.characteristicsAndExplanations?.flatMap((g) => [g.topic, ...g.points]) ?? []),
    ...(summary.processesAndMechanisms?.flatMap((p) => [p.heading, ...p.steps]) ?? []),
    ...summary.formulasOrFrameworks.flatMap((f) => [
      f.name,
      f.expressionOrStructure,
      f.usage,
      ...(f.variables?.flatMap((v) => [v.symbol, v.meaning]) ?? []),
    ]),
    ...summary.importantFacts,
    ...summary.relevantExamples.flatMap((e) => [e.title, e.example]),
    ...(summary.importantDistinctions?.flatMap((d) => [d.pairTitle, d.comparison]) ?? []),
    ...(summary.comparisonTables?.flatMap((t) => [
      t.title,
      ...t.headers,
      ...t.rows.flatMap((r) => [r.criterion, ...r.values]),
    ]) ?? []),
    ...summary.difficultConceptExplanations.flatMap((dc) => [
      dc.concept,
      dc.plainExplanation,
    ]),
    ...summary.revisionNotes,
    ...summary.keyTakeaways,
    ...(summary.finalRecap ?? []),
  ];

  const allWords = segments
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return allWords.length;
}

/**
 * Ensures long academic sentences never retain overly common stop-word-only filler fragments.
 */
export function countSubstantiveWords(text: string): number {
  return (text.toLowerCase().match(/\b[a-z0-9][a-z0-9'-]{2,}\b/g) || []).filter(
    (w) => !ACADEMIC_STOP_WORDS.has(w)
  ).length;
}

export interface CausalChain {
  stages: string[];
  formattedChain: string;
  sectionHeadings: string[];
}

export interface KnowledgeSubtopicNode {
  heading: string;
  depth?: number;
  units: AnalyzedUnit[];
  isExplicit: boolean;
  subtopics?: KnowledgeSubtopicNode[];
}

export interface KnowledgeTopicNode {
  heading: string;
  pageNumbers: number[];
  units: AnalyzedUnit[];
  subtopics: KnowledgeSubtopicNode[];
  distantRelatedUnits: AnalyzedUnit[];
  definitions: ExtractedDefinition[];
  classifications: ExtractedClassification[];
  processes: ExtractedProcess[];
  formulas: ExtractedFormula[];
  characteristics: ExtractedCharacteristic[];
  distinctions: ExtractedDistinction[];
  causeEffects: ExtractedCauseEffect[];
  examples: ExtractedExample[];
  tables: ExtractedSourceTable[];
  salience: number;
}

export interface KnowledgeHierarchy {
  topics: KnowledgeTopicNode[];
  causalChains: CausalChain[];
  allCategoryCount: number;
  allTopicHeadings: string[];
  maxDepth?: number;
}

function stripLeadingCausalVerb(text: string): string {
  return text
    .replace(
      /^(?:causes?|leads?\s+to|results?\s+in|triggers?|produces?|enables?|drives?|creates?|induces?|fosters?|generates?)\s+/i,
      ''
    )
    .replace(/[.!?]+$/, '')
    .trim();
}

/**
 * Stitches multi-step cause -> effect -> effect chains across paragraphs and sections
 * when an intermediate effect matches a downstream cause semantically.
 */
export function stitchCausalChains(causeEffects: ExtractedCauseEffect[]): CausalChain[] {
  if (causeEffects.length < 2) return [];
  const chains: CausalChain[] = [];
  const usedPairs = new Set<string>();

  for (let i = 0; i < causeEffects.length; i++) {
    const first = causeEffects[i];
    const cleanMid = stripLeadingCausalVerb(first.effect);
    const effectTokens = contentTokens(cleanMid);
    if (effectTokens.size === 0) continue;

    for (let j = 0; j < causeEffects.length; j++) {
      if (i === j) continue;
      const second = causeEffects[j];
      const cause2Tokens = contentTokens(second.cause);
      if (cause2Tokens.size === 0) continue;
      let sharedCount = 0;
      for (const tok of effectTokens) {
        if (cause2Tokens.has(tok)) sharedCount++;
      }
      const { containment } = tokenSimilarity(effectTokens, cause2Tokens);
      if (sharedCount >= 2 && containment >= 0.45) {
        const pairKey = `${i}->${j}`;
        if (usedPairs.has(pairKey)) continue;
        usedPairs.add(pairKey);

        const c1 = first.cause.replace(/[.!?]+$/, '').trim();
        const mid = cleanMid;
        const c3 = stripLeadingCausalVerb(second.effect);
        if (
          !c1 ||
          !mid ||
          !c3 ||
          normalizedFingerprint(c1) === normalizedFingerprint(c3) ||
          normalizedFingerprint(mid) === normalizedFingerprint(c3)
        ) {
          continue;
        }
        const headings = Array.from(
          new Set([first.sectionHeading, second.sectionHeading].filter((h): h is string => Boolean(h)))
        );
        chains.push({
          stages: [c1, mid, c3],
          formattedChain: `${c1} → ${mid} → ${c3}.`,
          sectionHeadings: headings,
        });
        break;
      }
    }
    if (chains.length >= 6) break;
  }

  return chains;
}

function computeTopicCentroid(units: AnalyzedUnit[]): number[] {
  const firstWithVec = units.find((u) => u.topicVector && u.topicVector.length > 0);
  if (!firstWithVec || !firstWithVec.topicVector) return [];
  const dim = firstWithVec.topicVector.length;
  const sum = new Array<number>(dim).fill(0);
  for (const u of units) {
    if (!u.topicVector) continue;
    for (let d = 0; d < dim; d++) sum[d] += u.topicVector[d] || 0;
  }
  const norm = Math.sqrt(sum.reduce((acc, v) => acc + v * v, 0));
  return norm > 0 ? sum.map((v) => v / norm) : [];
}

function deriveNestedDepth3Subtopics(units: AnalyzedUnit[]): KnowledgeSubtopicNode[] {
  const ordered = [...units].sort((a, b) => a.orderIndex - b.orderIndex);
  const explicitDepth3Map = new Map<string, AnalyzedUnit[]>();
  const directDepth2Units: AnalyzedUnit[] = [];

  for (const u of ordered) {
    if (u.subSubheading) {
      const list = explicitDepth3Map.get(u.subSubheading) || [];
      list.push(u);
      explicitDepth3Map.set(u.subSubheading, list);
    } else {
      directDepth2Units.push(u);
    }
  }

  if (explicitDepth3Map.size === 0) {
    return [];
  }

  const nested: KnowledgeSubtopicNode[] = [];
  if (directDepth2Units.length > 0) {
    nested.push({
      heading: '',
      depth: 3,
      units: directDepth2Units,
      isExplicit: true,
    });
  }
  for (const [heading, nestUnits] of explicitDepth3Map.entries()) {
    nested.push({
      heading,
      depth: 3,
      units: nestUnits,
      isExplicit: true,
    });
  }
  return nested;
}

function deriveInternalSubtopics(units: AnalyzedUnit[]): KnowledgeSubtopicNode[] {
  const ordered = [...units].sort((a, b) => a.orderIndex - b.orderIndex);
  const explicitSubMap = new Map<string, AnalyzedUnit[]>();
  const topUnits: AnalyzedUnit[] = [];

  for (const u of ordered) {
    if (u.subheading) {
      const list = explicitSubMap.get(u.subheading) || [];
      list.push(u);
      explicitSubMap.set(u.subheading, list);
    } else {
      topUnits.push(u);
    }
  }

  if (explicitSubMap.size > 0) {
    const subs: KnowledgeSubtopicNode[] = [];
    if (topUnits.length > 0) {
      subs.push({
        heading: '',
        depth: 2,
        units: topUnits,
        isExplicit: true,
      });
    }
    for (const [heading, subUnits] of explicitSubMap.entries()) {
      const depth3 = deriveNestedDepth3Subtopics(subUnits);
      subs.push({
        heading,
        depth: 2,
        units: subUnits,
        isExplicit: true,
        ...(depth3.length > 0 ? { subtopics: depth3 } : {}),
      });
    }
    return subs;
  }

  // Sub-segment sprawling un-subheaded sections (>= 10 units) using NMF topic drift
  if (ordered.length >= 10) {
    const targetSubSize = ordered.length >= 18 ? 5 : 4;
    const groups: AnalyzedUnit[][] = [];
    let current: AnalyzedUnit[] = [];
    for (let idx = 0; idx < ordered.length; idx++) {
      current.push(ordered[idx]);
      const prev = ordered[idx];
      const next = ordered[idx + 1];
      let topicDrop = false;
      if (next && prev.topicVector && next.topicVector && current.length >= 3) {
        const sim = cosineVectorSimilarity(prev.topicVector, next.topicVector);
        if (sim < 0.52) topicDrop = true;
      }
      if (!next || current.length >= targetSubSize + 2 || (topicDrop && ordered.length - (idx + 1) >= 3)) {
        groups.push(current);
        current = [];
      }
    }
    if (current.length > 0) {
      if (groups.length > 0 && current.length < 2) {
        groups[groups.length - 1].push(...current);
      } else {
        groups.push(current);
      }
    }
    if (groups.length >= 2) {
      return groups.map((grp, idx) => {
        const joined = grp.map((u) => u.formattedText).join(' ');
        const phrases = extractYakeKeyphrases(joined, 2);
        const heading = phrases[0] || `Part ${idx + 1}`;
        return {
          heading,
          depth: 2,
          units: grp,
          isExplicit: false,
        };
      });
    }
  }

  return [
    {
      heading: '',
      depth: 2,
      units: ordered,
      isExplicit: true,
    },
  ];
}

/**
 * Reconstructs the document into a multi-level conceptual hierarchy before summary synthesis:
 * main topics (Depth 1) -> subtopics (Depth 2) -> nested subtopics (Depth 3)
 * with linked definitions, classifications, formulas, processes, tables,
 * causal links, examples, and semantically related distant cross-section elaborations.
 */
export function reconstructKnowledgeHierarchy(
  profile: DocumentIntelligenceProfile
): KnowledgeHierarchy {
  const rawSections = profile.sections.filter((s) => s.units.length > 0);
  const topics: KnowledgeTopicNode[] = [];

  let currentParent: {
    heading: string;
    pageNumbers: number[];
    units: AnalyzedUnit[];
    subtopics: KnowledgeSubtopicNode[];
    salience: number;
  } | null = null;

  for (const sec of rawSections) {
    const heading = sec.heading.trim();
    const isNumberedSub = /^(\d+\.\d+(?:\.\d+)?|[A-Z]\.\d+|\([a-z0-9]+\))\s+/i.test(heading);
    const parentTokens = currentParent ? contentTokens(currentParent.heading) : new Set<string>();
    const headingTokens = contentTokens(heading);
    const parentHeadingContainment =
      parentTokens.size > 0 && headingTokens.size > 0
        ? tokenSimilarity(parentTokens, headingTokens).containment
        : 0;
    const isSiblingContrastOrIndependent = /\b(?:vs\.?|versus|and|non-|heuris|algorithm|table|tree|pseudocode|flowchart|python)\b/i.test(
      heading
    );
    const isSubheadingCandidate = Boolean(
      currentParent &&
        (isNumberedSub ||
          (currentParent.units.length <= 1 &&
            !isSiblingContrastOrIndependent &&
            parentTokens.size >= 2 &&
            parentHeadingContainment === 1 &&
            headingTokens.size > parentTokens.size))
    );

    if (isSubheadingCandidate && currentParent) {
      const normalizedUnits = sec.units.map((u) => ({
        ...u,
        sectionHeading: currentParent!.heading,
        subheading: u.subheading || heading,
        subSubheading: u.subheading && u.subheading !== heading ? u.subheading : u.subSubheading,
        headingPath: [
          currentParent!.heading,
          u.subheading && u.subheading !== heading ? heading : u.subheading || heading,
          ...(u.subheading && u.subheading !== heading
            ? [u.subheading]
            : u.subSubheading
              ? [u.subSubheading]
              : []),
        ].filter((h): h is string => Boolean(h)),
      }));
      currentParent.units.push(...normalizedUnits);
      currentParent.pageNumbers = Array.from(
        new Set([...currentParent.pageNumbers, ...sec.pageNumbers])
      );
      currentParent.salience = Math.max(currentParent.salience, sec.salience);
      const nestedChildren = deriveNestedDepth3Subtopics(normalizedUnits);
      currentParent.subtopics.push({
        heading,
        depth: 2,
        units: normalizedUnits,
        isExplicit: true,
        ...(nestedChildren.length > 0 ? { subtopics: nestedChildren } : {}),
      });
    } else {
      if (currentParent) {
        topics.push(buildTopicNode(currentParent, profile));
      }
      currentParent = {
        heading,
        pageNumbers: [...sec.pageNumbers],
        units: [...sec.units],
        subtopics: deriveInternalSubtopics(sec.units),
        salience: sec.salience,
      };
    }
  }
  if (currentParent) {
    topics.push(buildTopicNode(currentParent, profile));
  }

  if (topics.length === 0 && profile.units.length > 0) {
    topics.push({
      heading: profile.title || 'Core Material',
      pageNumbers: [],
      units: profile.units,
      subtopics: deriveInternalSubtopics(profile.units),
      distantRelatedUnits: [],
      definitions: profile.definitions,
      classifications: profile.classifications,
      processes: profile.processes,
      formulas: profile.formulas,
      characteristics: profile.characteristics,
      distinctions: profile.distinctions,
      causeEffects: profile.causeEffects,
      examples: profile.examples,
      tables: profile.tables,
      salience: 1.0,
    });
  }

  let maxDepth = topics.length > 0 ? 1 : 0;
  for (const top of topics) {
    for (const sub of top.subtopics) {
      if (sub.heading) {
        maxDepth = Math.max(maxDepth, 2);
      }
      if (sub.subtopics && sub.subtopics.some((nest) => Boolean(nest.heading))) {
        maxDepth = Math.max(maxDepth, 3);
      }
    }
  }

  console.log(
    `[HierarchyEngine] Reconstructed knowledge hierarchy: ${topics.length} main topics identified (maxDepth=${maxDepth}).`
  );
  topics.forEach((top, idx) => {
    const namedSubs = top.subtopics.filter((s) => Boolean(s.heading));
    console.log(
      `[HierarchyEngine] Topic ${idx + 1}: "${top.heading}" (Depth 1) | Subtopics: ${namedSubs.length}, Units: ${top.units.length}, Definitions: ${top.definitions.length}, Formulas: ${top.formulas.length}, Examples: ${top.examples.length}`
    );
    top.subtopics.forEach((sub, sIdx) => {
      if (sub.heading) {
        const nestedList = (sub.subtopics || []).filter((n) => Boolean(n.heading));
        console.log(
          `[HierarchyEngine]   └── Subtopic ${sIdx + 1}: "${sub.heading}" (Depth 2) | Units: ${sub.units.length}, Nested: ${nestedList.length}`
        );
        nestedList.forEach((nest, nIdx) => {
          console.log(
            `[HierarchyEngine]       └── Nested ${nIdx + 1}: "${nest.heading}" (Depth 3) | Units: ${nest.units.length}`
          );
        });
      }
    });
  });

  return {
    topics,
    causalChains: stitchCausalChains(profile.causeEffects),
    allCategoryCount: profile.classifications.reduce((sum, c) => sum + c.types.length, 0),
    allTopicHeadings: topics.map((t) => t.heading),
    maxDepth,
  };
}

function buildTopicNode(
  sec: { heading: string; pageNumbers: number[]; units: AnalyzedUnit[]; subtopics: KnowledgeSubtopicNode[]; salience: number },
  profile: DocumentIntelligenceProfile
): KnowledgeTopicNode {
  const secHeadingLower = sec.heading.toLowerCase();
  const secHeadingTokens = contentTokens(sec.heading);
  const secUnitFingerprints = new Set(sec.units.map((u) => u.fingerprint));
  const secTokenUnion = new Set<string>(secHeadingTokens);
  for (const u of sec.units) {
    for (const tok of u.tokens) secTokenUnion.add(tok);
  }

  const matchesSection = (heading: string | null | undefined, sourceText?: string): boolean => {
    if (heading) {
      if (heading.toLowerCase() === secHeadingLower) return true;
      // Check if an explicit subtopic absorbed into sec owns this heading
      if (sec.subtopics.some((sub) => sub.heading && sub.heading.toLowerCase() === heading.toLowerCase())) {
        return true;
      }
      // If item explicitly belongs to a different named section, do NOT pull it across via word overlap
      return false;
    }
    if (sourceText) {
      const fp = normalizedFingerprint(sourceText);
      if (secUnitFingerprints.has(fp)) return true;
      if (secHeadingTokens.size > 0) {
        const overlap = tokenSimilarity(secHeadingTokens, contentTokens(sourceText));
        if (overlap.containment >= 0.65) return true;
      }
    }
    return false;
  };

  const centroid = computeTopicCentroid(sec.units);
  const distantRelatedUnits: AnalyzedUnit[] = [];
  if (centroid.length > 0) {
    for (const u of profile.units) {
      if (secUnitFingerprints.has(u.fingerprint)) continue;
      if (u.sectionHeading && u.sectionHeading.toLowerCase() === secHeadingLower) continue;
      if (u.isStep || /^(?:for example|for instance|e\.g\.|such as)\b/i.test(u.formattedText)) continue;
      if (!u.topicVector || u.topicVector.length === 0) continue;
      const cosSim = cosineVectorSimilarity(centroid, u.topicVector);
      if (cosSim >= 0.76) {
        let sharedCount = 0;
        for (const tok of u.tokens) {
          if (secTokenUnion.has(tok)) sharedCount++;
        }
        if (sharedCount >= 2 || (sharedCount >= 1 && cosSim >= 0.86)) {
          distantRelatedUnits.push(u);
        }
      }
    }
    distantRelatedUnits.sort((a, b) => b.score - a.score);
  }

  return {
    heading: sec.heading,
    pageNumbers: sec.pageNumbers,
    units: sec.units,
    subtopics: sec.subtopics.length > 0 ? sec.subtopics : deriveInternalSubtopics(sec.units),
    distantRelatedUnits: distantRelatedUnits.slice(0, 4),
    definitions: profile.definitions.filter((d) => matchesSection(d.sectionHeading, d.sourceText)),
    classifications: profile.classifications.filter((c) => matchesSection(c.sectionHeading, c.statement)),
    processes: profile.processes.filter((p) => matchesSection(p.sectionHeading || p.heading)),
    formulas: profile.formulas.filter((f) => matchesSection(f.sectionHeading, f.sourceText)),
    characteristics: profile.characteristics.filter((ch) => matchesSection(ch.sectionHeading, ch.sourceText)),
    distinctions: profile.distinctions.filter((dt) => matchesSection(dt.sectionHeading, dt.sourceText)),
    causeEffects: profile.causeEffects.filter((ce) => matchesSection(ce.sectionHeading, ce.relationshipText)),
    examples: profile.examples.filter((ex) => matchesSection(ex.sectionHeading, ex.example)),
    tables: profile.tables.filter((tb) => matchesSection(tb.sectionHeading)),
    salience: sec.salience,
  };
}

