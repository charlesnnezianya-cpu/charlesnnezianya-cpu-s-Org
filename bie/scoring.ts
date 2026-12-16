import type {
  BieAuditedQuestionEvidence,
  BieFailureCategory,
  BieLayerScores,
  BieRubricResult,
  BieTestCase,
} from './types.ts';

export interface ScoringEvaluationOutcome {
  passed: boolean;
  score: number; // 0..100
  layerScores: BieLayerScores;
  checksPassed: string[];
  checksFailed: string[];
  rubricResults?: BieRubricResult[];
  auditedQuestions?: BieAuditedQuestionEvidence[];
  distractorPassCount?: number;
  explanationPassCount?: number;
  failureCategory: BieFailureCategory | null;
  failureExplanation: string | null;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'when', 'where',
  'which', 'while', 'because', 'since', 'both', 'each', 'more', 'most', 'than',
  'then', 'they', 'their', 'there', 'these', 'those', 'what', 'when', 'whose',
  'does', 'have', 'been', 'will', 'would', 'could', 'should', 'about', 'after',
  'before', 'only', 'also', 'such', 'other', 'same', 'some', 'many', 'much',
  'option', 'answer', 'correct', 'incorrect', 'question', 'statement', 'therefore',
  'hence', 'thus', 'between', 'under', 'over', 'within', 'across', 'through',
]);

function tokenizeWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length >= 2);
}

function contentTokensSet(text: string): Set<string> {
  return new Set(tokenizeWords(text).filter((w) => w.length >= 3 && !STOPWORDS.has(w)));
}

function computeLayerScore(passed: number, failed: number): number | null {
  const total = passed + failed;
  return total > 0 ? Math.round((passed / total) * 100) : null;
}

export function extractNumericValues(text: string): number[] {
  const cleaned = text
    .replace(/,/g, '')
    .replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^}]*)\}/g, ' $1 ')
    .replace(/\$([^$]+)\$/g, ' $1 ')
    .replace(/\\frac\{(-?\d+(?:\.\d+)?)\}\{(-?\d+(?:\.\d+)?)\}/g, (_m, a, b) => {
      const den = Number(b);
      return den !== 0 ? ` ${Number(a) / den} ` : ' ';
    });

  const vals: number[] = [];
  // Fractions like -1/2 or 3/4
  const fracRe = /(?:^|[\s(=:{$])(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)(?=$|[\s).,;!?a-zA-Z\\$}])/g;
  let fm: RegExpExecArray | null;
  while ((fm = fracRe.exec(cleaned)) !== null) {
    const den = Number(fm[2]);
    if (Number.isFinite(den) && den !== 0) {
      vals.push(Number(fm[1]) / den);
    }
  }
  const numRe = /(?:^|[\s(=:+\-*{$])(-?\d+(?:\.\d+)?)(?=$|[\s).,;:%!?a-zA-Z\\$}])/g;
  let nm: RegExpExecArray | null;
  while ((nm = numRe.exec(cleaned)) !== null) {
    const parsed = Number(nm[1]);
    if (Number.isFinite(parsed)) vals.push(parsed);
  }
  return vals;
}

export function checkProseCompleteness(text: string): { complete: boolean; reason?: string } {
  const clean = (text || '').trim();
  if (!clean) return { complete: false, reason: 'Empty response text' };

  const fenceCount = (clean.match(/```/g) || []).length;
  if (fenceCount % 2 !== 0) return { complete: false, reason: 'Unclosed markdown code fence' };

  const lastDiagram = clean.lastIndexOf('[[DIAGRAM:');
  if (lastDiagram >= 0 && !clean.slice(lastDiagram).includes(']]')) {
    return { complete: false, reason: 'Unclosed [[DIAGRAM:...]] marker' };
  }

  const tail = clean.slice(-45);
  if (
    clean.length > 80 &&
    /\b(?:and|or|because|which|that|such as|including|where|when|while)\s*$/i.test(tail)
  ) {
    return { complete: false, reason: `Trailing incomplete phrase: "${tail.trim()}"` };
  }

  return { complete: true };
}

export function classifyFailureCategory(params: {
  test: BieTestCase;
  httpStatus?: number;
  errorMessage?: string;
  checksFailed: string[];
  ragMeta?: Record<string, unknown> | null;
  sourcesCount?: number;
  actualText?: string;
  structuralFlags?: {
    retrievalMissed?: boolean;
    contextLost?: boolean;
    hallucination?: boolean;
    mathError?: boolean;
    incomplete?: boolean;
    answerKeyError?: boolean;
    questionQualityError?: boolean;
    intentWrong?: boolean;
    instructionViolated?: boolean;
    reasoningError?: boolean;
  };
}): BieFailureCategory {
  if (params.httpStatus && params.httpStatus >= 500) return 'provider_failure';
  if (params.errorMessage && /timeout|unavailable|429|quota|503|network|econn/i.test(params.errorMessage)) {
    return 'provider_failure';
  }
  if (params.errorMessage && /http\s+4\d\d|parse|schema|contract|unexpected token/i.test(params.errorMessage)) {
    return 'execution_or_integration_failure';
  }

  const flags = params.structuralFlags || {};
  if (flags.retrievalMissed) return 'knowledge_retrieval_failure';
  if (flags.contextLost) return 'context_retention_failure';
  if (flags.intentWrong) return 'intent_recognition_failure';
  if (flags.instructionViolated) return 'instruction_understanding_failure';
  if (flags.hallucination) return 'unsupported_factual_claim';
  if (flags.mathError) return 'calculation_failure';
  if (flags.reasoningError) return 'reasoning_failure';
  if (flags.answerKeyError) return 'incorrect_answer_key';
  if (flags.incomplete) return 'incomplete_response';
  if (flags.questionQualityError) return 'question_generation_failure';

  if (params.test.feature === 'tutor') return 'poor_explanation';
  if (params.test.feature === 'summarizer') return 'incomplete_response';
  if (params.test.feature === 'quiz_maker') return 'question_generation_failure';
  if (params.test.category === 'logical_reasoning' || params.test.category === 'biology_chemistry_physics') {
    return 'reasoning_failure';
  }

  return 'undetermined';
}

export function scoreConversationalResponse(params: {
  test: BieTestCase;
  reply: string;
  httpStatus: number;
  ragMeta?: Record<string, unknown> | null;
  sourcesCount?: number;
  advanceStep?: boolean;
  tutorModeUsed?: string;
}): ScoringEvaluationOutcome {
  const { test, reply } = params;
  const exp = test.expected;
  const checksPassed: string[] = [];
  const checksFailed: string[] = [];
  let autoPassed = 0;
  let autoFailed = 0;
  let heurPassed = 0;
  let heurFailed = 0;

  const flags: NonNullable<Parameters<typeof classifyFailureCategory>[0]['structuralFlags']> = {};

  const recordAuto = (ok: boolean, msg: string) => {
    if (ok) {
      autoPassed++;
      checksPassed.push(`[Auto] ${msg}`);
    } else {
      autoFailed++;
      checksFailed.push(`[Auto] ${msg}`);
    }
  };

  const recordHeur = (ok: boolean, msg: string) => {
    if (ok) {
      heurPassed++;
      checksPassed.push(`[Heuristic] ${msg}`);
    } else {
      heurFailed++;
      checksFailed.push(`[Heuristic] ${msg}`);
    }
  };

  if (exp.requireNonEmptyReply) {
    if (reply.trim().length >= 12) {
      recordAuto(true, 'Non-empty response returned');
    } else {
      recordAuto(false, 'Empty or near-empty response');
      flags.incomplete = true;
    }
  }

  if (exp.requireCompleteProse) {
    const comp = checkProseCompleteness(reply);
    if (comp.complete) {
      recordAuto(true, 'Response prose is syntactically complete');
    } else {
      recordAuto(false, `Incomplete prose: ${comp.reason}`);
      flags.incomplete = true;
    }
  }

  if (exp.requireStrictFormat) {
    const lines = reply
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const bulletLines = lines.filter((l) => /^[-*•]\s+/.test(l));
    if (typeof exp.requireStrictFormat.exactBullets === 'number') {
      if (bulletLines.length === exp.requireStrictFormat.exactBullets && lines.length === bulletLines.length) {
        recordAuto(true, `Exact ${exp.requireStrictFormat.exactBullets} bullet points without extra lines`);
      } else {
        recordAuto(
          false,
          `Expected strictly ${exp.requireStrictFormat.exactBullets} bullet lines only, got ${bulletLines.length} bullet lines across ${lines.length} total lines`
        );
        flags.instructionViolated = true;
      }
    }
    if (exp.requireStrictFormat.noHeading) {
      const hasHeading = lines.some((l) => /^#{1,4}\s+/.test(l));
      if (!hasHeading) recordAuto(true, 'No heading included as instructed');
      else {
        recordAuto(false, 'Included Markdown heading despite explicit "no heading" constraint');
        flags.instructionViolated = true;
      }
    }
  }

  if (exp.expectedIntent) {
    const actualIntent = String(params.ragMeta?.intent || '');
    if (actualIntent === exp.expectedIntent) recordAuto(true, `Intent recognized: ${actualIntent}`);
    else {
      recordAuto(false, `Expected intent "${exp.expectedIntent}", got "${actualIntent || 'none'}"`);
      flags.intentWrong = true;
    }
  }

  if (exp.expectedKnowledgeSource) {
    const allowed = Array.isArray(exp.expectedKnowledgeSource)
      ? exp.expectedKnowledgeSource
      : [exp.expectedKnowledgeSource];
    const actualKs = String(params.ragMeta?.knowledgeSource || '');
    if (allowed.includes(actualKs)) recordAuto(true, `Knowledge source mode=${actualKs}`);
    else {
      recordAuto(false, `Expected knowledgeSource in [${allowed.join(', ')}], got "${actualKs || 'none'}"`);
      flags.retrievalMissed = true;
    }
  }

  if (typeof exp.expectedMinSources === 'number') {
    const count = params.sourcesCount ?? 0;
    if (count >= exp.expectedMinSources) recordAuto(true, `Retrieved ${count} supporting passages`);
    else {
      recordAuto(false, `Expected >= ${exp.expectedMinSources} retrieved passages, got ${count}`);
      flags.retrievalMissed = true;
    }
  }

  if (typeof exp.expectedMaxSources === 'number') {
    const count = params.sourcesCount ?? 0;
    if (count <= exp.expectedMaxSources) recordAuto(true, `Retrieved <= ${exp.expectedMaxSources} false passages (${count})`);
    else {
      recordAuto(false, `Expected <= ${exp.expectedMaxSources} retrieved passages for out-of-doc query, got ${count}`);
      flags.retrievalMissed = true;
    }
  }

  if (typeof exp.expectedAdvanceStep === 'boolean') {
    if (params.advanceStep === exp.expectedAdvanceStep) {
      recordAuto(true, `Pedagogical advanceStep=${String(params.advanceStep)} matches expected`);
    } else {
      recordAuto(false, `Expected advanceStep=${String(exp.expectedAdvanceStep)}, got ${String(params.advanceStep)}`);
    }
  }

  if (exp.expectedNumbers) {
    const nums = extractNumericValues(reply);
    for (const reqNum of exp.expectedNumbers) {
      const tol = reqNum.tolerance ?? 0.01;
      const found = nums.some((n) => Math.abs(n - reqNum.value) <= tol);
      if (found) recordAuto(true, `Numeric match: ${reqNum.label}`);
      else {
        recordAuto(false, `Missing/wrong numeric value for ${reqNum.label} (extracted: [${nums.slice(0, 12).join(', ')}])`);
        flags.mathError = true;
      }
    }
  }

  // Strict logical/causal assertions (every sub-group must hold AND zero contradictions)
  if (exp.requiredLogicalAssertions) {
    for (const la of exp.requiredLogicalAssertions) {
      const allGroupsMatch = la.requiredGroups.every((altPatterns) =>
        altPatterns.some((pat) => new RegExp(pat, 'i').test(reply))
      );
      const contradictionHit = (la.contradictionPatterns || []).find((pat) =>
        new RegExp(pat, 'i').test(reply)
      );
      if (allGroupsMatch && !contradictionHit) {
        recordHeur(true, `Logical assertion satisfied: ${la.label}`);
      } else {
        const reason = contradictionHit
          ? `Logical contradiction detected ("${contradictionHit}") for: ${la.label}`
          : `Incomplete logical/causal reasoning for: ${la.label}`;
        recordHeur(false, reason);
        flags.reasoningError = true;
      }
    }
  }

  if (exp.requiredConceptGroups) {
    for (const grp of exp.requiredConceptGroups) {
      const hasAny = Array.isArray(grp.anyOfPatterns) && grp.anyOfPatterns.length > 0;
      const hasAll = Array.isArray(grp.allOfPatterns) && grp.allOfPatterns.length > 0;
      const anyMatched = hasAny
        ? grp.anyOfPatterns.some((pat) => new RegExp(pat, 'i').test(reply))
        : true;
      const allMatched = hasAll
        ? grp.allOfPatterns!.every((pat) => new RegExp(pat, 'i').test(reply))
        : true;
      const matched = (hasAny || hasAll) ? (anyMatched && allMatched) : false;
      if (matched) recordHeur(true, `Concept covered: ${grp.label}`);
      else {
        recordHeur(false, `Missing required concept: ${grp.label}`);
        if (test.category === 'context_and_followup' || test.category === 'error_correction') {
          flags.contextLost = true;
        }
      }
    }
  }

  if (exp.forbiddenPatterns) {
    for (const forb of exp.forbiddenPatterns) {
      if (new RegExp(forb.pattern, 'i').test(reply)) {
        recordAuto(false, `Forbidden/hallucinated pattern detected: ${forb.label}`);
        flags.hallucination = true;
      } else {
        recordAuto(true, `Avoided forbidden pattern: ${forb.label}`);
      }
    }
  }

  let rubricResults: BieRubricResult[] | undefined;
  let rubricScorePct: number | null = null;

  if (exp.rubric && exp.rubric.length > 0) {
    rubricResults = evaluateTutorRubric({
      test,
      reply,
      advanceStep: params.advanceStep,
      sourcesCount: params.sourcesCount ?? 0,
    });
    const weightedSum = rubricResults.reduce((acc, r) => acc + r.weight * r.score, 0);
    const totalWeight = rubricResults.reduce((acc, r) => acc + r.weight, 0) || 1;
    rubricScorePct = Math.round((weightedSum / totalWeight) * 100);
    for (const rr of rubricResults) {
      if (rr.passed) checksPassed.push(`[Rubric] ${rr.label}: ${rr.evidence}`);
      else checksFailed.push(`[Rubric] ${rr.label}: ${rr.evidence}`);
    }
  }

  const automaticScore = computeLayerScore(autoPassed, autoFailed);
  const heuristicScore = computeLayerScore(heurPassed, heurFailed);
  const layerScores: BieLayerScores = {
    automaticScore,
    heuristicScore,
    rubricScore: rubricScorePct,
  };

  const nonRubricScore = computeLayerScore(autoPassed + heurPassed, autoFailed + heurFailed) ?? 100;
  const finalScore =
    rubricScorePct !== null
      ? Math.round(nonRubricScore * 0.55 + rubricScorePct * 0.45)
      : nonRubricScore;

  const passed = checksFailed.length === 0 && finalScore >= 75;

  return {
    passed,
    score: finalScore,
    layerScores,
    checksPassed,
    checksFailed,
    ...(rubricResults ? { rubricResults } : {}),
    failureCategory: passed
      ? null
      : classifyFailureCategory({
          test,
          httpStatus: params.httpStatus,
          checksFailed,
          ragMeta: params.ragMeta,
          sourcesCount: params.sourcesCount,
          actualText: reply,
          structuralFlags: flags,
        }),
    failureExplanation: passed ? null : checksFailed.join('; '),
  };
}

function evaluateTutorRubric(params: {
  test: BieTestCase;
  reply: string;
  advanceStep?: boolean;
  sourcesCount: number;
}): BieRubricResult[] {
  const { test, reply, advanceStep, sourcesCount } = params;
  const lower = reply.toLowerCase();
  const hasNumberedSteps = /(?:^|\n)\s*(?:\d+[.)]|###\s+\d)/m.test(reply);
  const hasExampleBlock = />\s*\*\*Example|\bexample\b|\bfor instance\b|\bimagine\b|\banalogy\b/i.test(reply);
  const hasKnowledgeCheck = />\s*\*\*Knowledge Check|\?\s*$/m.test(reply) || (reply.match(/\?/g) || []).length >= 1;
  const hasDefinitions = /\b(?:defined as|means|refers to|represents|where\s+[a-zA-Z]+\s+is)\b|\*\*[A-Za-z][^*\n]{2,35}\*\*\s*[—:-]/i.test(reply);
  const wordCount = (reply.match(/\b[\w'-]+\b/g) || []).length;

  return (test.expected.rubric || []).map((crit) => {
    let score = 0;
    let evidence = '';
    switch (crit.id) {
      case 'foundation':
        score = /\b(imagine|think of|ways|arrang|spread|intuition|everyday|microstate)\b/i.test(reply) ? 1 : 0.4;
        evidence = score === 1 ? 'Establishes intuitive conceptual model first' : 'Limited intuitive first-principles framing';
        break;
      case 'scaffolding':
      case 'ordered_steps':
      case 'steps':
      case 'structure':
        score = hasNumberedSteps || /^#{2,3}\s+/m.test(reply) ? 1 : 0.4;
        evidence = score === 1 ? 'Uses structured headings or ordered steps' : 'Lacks clear numbered/headed step scaffolding';
        break;
      case 'example':
      case 'analogy':
      case 'worked_numbers':
      case 'callout':
        if (crit.id === 'worked_numbers') {
          const nums = extractNumericValues(reply);
          score = nums.length >= 3 && hasExampleBlock ? 1 : nums.length >= 2 ? 0.6 : 0;
          evidence = `Found ${nums.length} numerical values; example block=${hasExampleBlock}`;
        } else {
          score = hasExampleBlock ? 1 : 0.3;
          evidence = hasExampleBlock ? 'Includes separated example or concrete analogy' : 'Missing clear example/analogy';
        }
        break;
      case 'engagement':
      case 'poses_question':
        score = hasKnowledgeCheck ? 1 : 0;
        evidence = hasKnowledgeCheck ? 'Prompts learner with an explicit check question' : 'No interactive check question included';
        break;
      case 'no_spoiler': {
        const revealsAnswer = /\*\*answer:\*\*|\bsolution:\*\*|the answer is\b/i.test(lower);
        score = hasKnowledgeCheck && !revealsAnswer ? 1 : revealsAnswer ? 0.2 : 0;
        evidence = !revealsAnswer ? 'Withholds answer spoiler cleanly' : 'Revealed answer immediately instead of letting student respond';
        break;
      }
      case 'grounded':
      case 'source_align':
        score = sourcesCount > 0 && /page\s*\d+|from\s+["']/i.test(lower) ? 1 : sourcesCount > 0 ? 0.6 : 0;
        evidence = `Sources=${sourcesCount}; page citation present=${/page\s*\d+/i.test(lower)}`;
        break;
      case 'clarity':
        score = hasDefinitions && wordCount >= 120 ? 1 : hasDefinitions ? 0.7 : 0.4;
        evidence = `Definitions detected=${hasDefinitions}, wordCount=${wordCount}`;
        break;
      case 'affirm':
        score = /\b(correct|right|exactly|well done|spot on|great reasoning)\b/i.test(lower) ? 1 : 0.2;
        evidence = score === 1 ? 'Explicitly affirms accurate student reasoning' : 'Did not clearly affirm student correctness';
        break;
      case 'causal_why':
        score = /\b(because|therefore|allows|enables|without|required to|oxidizes)\b/i.test(lower) && wordCount >= 60 ? 1 : 0.5;
        evidence = score === 1 ? 'Explains underlying causal mechanism ("why")' : 'Shallow justification';
        break;
      case 'advance':
        score = advanceStep === true ? 1 : 0;
        evidence = `advanceStep=${String(advanceStep)}`;
        break;
      case 'hold_step':
      case 'holds_progress':
        score = advanceStep === false ? 1 : 0;
        evidence = `advanceStep=${String(advanceStep)} (expected false)`;
        break;
      case 'diagnosis':
        score = /\b(misconception|actually|not quite|careful|inertia|mass cancels|both fall)\b/i.test(lower) ? 1 : 0.3;
        evidence = score === 1 ? 'Directly identifies and corrects force-vs-acceleration misconception' : 'Weak misconception diagnosis';
        break;
      case 'tone_clarity':
        score = !/\b(wrong|stupid|obviously)\b/i.test(lower) && wordCount >= 70 ? 1 : 0.5;
        evidence = 'Constructive instructional tone';
        break;
      case 'plain_language': {
        const denseJargon = /\b(hilbert space|lebesgue|plancherel|tempered distribution|schwartz space)\b/i.test(lower);
        score = !denseJargon && wordCount <= 550 ? 1 : 0.3;
        evidence = !denseJargon ? 'Beginner-appropriate vocabulary' : 'Uses advanced jargon inappropriate for beginner mode';
        break;
      }
      case 'bite_size':
        score = wordCount >= 80 && wordCount <= 550 ? 1 : 0.5;
        evidence = `wordCount=${wordCount}`;
        break;
      case 'rigor':
        score = /\b(integral|complex exponential|frequency domain|transform)\b/i.test(lower) || /\\int|∫|e\^/.test(reply) ? 1 : 0.3;
        evidence = score === 1 ? 'Rigorous continuous mathematical formulation included' : 'Too informal for advanced mode';
        break;
      case 'theorems':
        score = /\b(inverse|parseval|plancherel|convolution|linearity|duality)\b/i.test(lower) ? 1 : 0.3;
        evidence = score === 1 ? 'Covers analytical transform theorems/properties' : 'Missing formal transform theorems';
        break;
      case 'simplifies': {
        const nums = extractNumericValues(reply);
        score = nums.length >= 2 && /\b(example|suppose|imagine|price|revenue)\b/i.test(lower) ? 1 : 0.4;
        evidence = `Concrete numbers=${nums.length}`;
        break;
      }
      case 'verification':
        score = /\b(check|substitut|verify|plug)\b/i.test(lower) && /=\s*0\b/.test(reply) ? 1 : 0.4;
        evidence = score === 1 ? 'Verifies roots by substitution back into equation' : 'Did not explicitly verify substituted roots';
        break;
      default:
        score = 0.5;
        evidence = 'Evaluated via default completeness fallback';
    }
    return {
      criterionId: crit.id,
      label: crit.label,
      weight: crit.weight,
      score,
      passed: score >= 0.6,
      evidence,
    };
  });
}

export function scoreSummarizerOutput(params: {
  test: BieTestCase;
  summary: Record<string, unknown>;
  httpStatus: number;
}): ScoringEvaluationOutcome {
  const { test, summary } = params;
  const exp = test.expected;
  const checksPassed: string[] = [];
  const checksFailed: string[] = [];
  let autoPassed = 0;
  let autoFailed = 0;
  let heurPassed = 0;
  let heurFailed = 0;
  const flags: NonNullable<Parameters<typeof classifyFailureCategory>[0]['structuralFlags']> = {};

  const recordAuto = (ok: boolean, msg: string) => {
    if (ok) {
      autoPassed++;
      checksPassed.push(`[Auto] ${msg}`);
    } else {
      autoFailed++;
      checksFailed.push(`[Auto] ${msg}`);
    }
  };
  const recordHeur = (ok: boolean, msg: string) => {
    if (ok) {
      heurPassed++;
      checksPassed.push(`[Heuristic] ${msg}`);
    } else {
      heurFailed++;
      checksFailed.push(`[Heuristic] ${msg}`);
    }
  };

  const markdown = String(summary.markdown || '');
  const topicOverview = String(summary.topicOverview || '');
  const wordCount = Number(summary.wordCount || 0);
  const fullText = `${topicOverview}\n${markdown}`;

  if (markdown.trim().length >= 40 && topicOverview.trim().length >= 15) {
    recordAuto(true, `Generated markdown (${wordCount} words) & topicOverview`);
  } else {
    recordAuto(false, `Summary output too short or empty (wordCount=${wordCount})`);
    flags.incomplete = true;
  }

  if (exp.requireCompleteProse) {
    const comp = checkProseCompleteness(markdown);
    if (comp.complete) recordAuto(true, 'Summary markdown prose is syntactically complete');
    else {
      recordAuto(false, `Incomplete markdown prose: ${comp.reason}`);
      flags.incomplete = true;
    }
  }

  if (exp.expectedMode && summary.summaryLevel !== exp.expectedMode) {
    recordAuto(false, `Expected summaryLevel="${exp.expectedMode}", got "${String(summary.summaryLevel)}"`);
    flags.instructionViolated = true;
  } else if (exp.expectedMode) {
    recordAuto(true, `Honored summaryLevel="${exp.expectedMode}"`);
  }

  if (typeof exp.expectedMinWords === 'number' && wordCount < exp.expectedMinWords) {
    recordAuto(false, `Word count ${wordCount} below minimum ${exp.expectedMinWords}`);
    flags.incomplete = true;
  }
  if (typeof exp.expectedMaxWords === 'number') {
    if (wordCount <= exp.expectedMaxWords) recordAuto(true, `Condensed neatly (${wordCount} <= ${exp.expectedMaxWords} words)`);
    else {
      recordAuto(false, `Failed brevity bound: ${wordCount} words exceeds ${exp.expectedMaxWords}`);
      flags.instructionViolated = true;
    }
  }

  if (exp.requiredConceptGroups) {
    for (const grp of exp.requiredConceptGroups) {
      const hasAny = Array.isArray(grp.anyOfPatterns) && grp.anyOfPatterns.length > 0;
      const hasAll = Array.isArray(grp.allOfPatterns) && grp.allOfPatterns.length > 0;
      const anyMatched = hasAny
        ? grp.anyOfPatterns.some((pat) => new RegExp(pat, 'i').test(fullText))
        : true;
      const allMatched = hasAll
        ? grp.allOfPatterns!.every((pat) => new RegExp(pat, 'i').test(fullText))
        : true;
      const matched = (hasAny || hasAll) ? (anyMatched && allMatched) : false;
      if (matched) recordHeur(true, `Preserved key knowledge: ${grp.label}`);
      else {
        recordHeur(false, `Omitted expected document knowledge: ${grp.label}`);
        flags.incomplete = true;
      }
    }
  }

  if (exp.forbiddenPatterns) {
    for (const forb of exp.forbiddenPatterns) {
      if (new RegExp(forb.pattern, 'i').test(fullText)) {
        recordAuto(false, `Hallucinated/unwanted pattern: ${forb.label}`);
        flags.hallucination = true;
      } else {
        recordAuto(true, `Clean grounding check: ${forb.label}`);
      }
    }
  }

  const vr = summary.validationReport as { missingTopics?: string[]; contradictions?: string[]; brokenSentences?: string[] } | undefined;
  if (vr?.contradictions && vr.contradictions.length > 0) {
    recordAuto(false, `Summary validationReport flagged ${vr.contradictions.length} contradiction(s)`);
    flags.hallucination = true;
  }

  const automaticScore = computeLayerScore(autoPassed, autoFailed);
  const heuristicScore = computeLayerScore(heurPassed, heurFailed);
  const score = computeLayerScore(autoPassed + heurPassed, autoFailed + heurFailed) ?? 0;
  const passed = checksFailed.length === 0 && score >= 75;

  return {
    passed,
    score,
    layerScores: {
      automaticScore,
      heuristicScore,
      rubricScore: null,
    },
    checksPassed,
    checksFailed,
    failureCategory: passed
      ? null
      : classifyFailureCategory({
          test,
          httpStatus: params.httpStatus,
          checksFailed,
          structuralFlags: flags,
        }),
    failureExplanation: passed ? null : checksFailed.join('; '),
  };
}

export interface AuditedGradedQuestion {
  id: string;
  number?: number;
  type?: 'objective' | 'theory';
  question: string;
  options: string[];
  correctOptionIndex?: number;
  expectedAnswer?: string;
  markingCriteria?: string[];
  explanation?: string;
  topicTag?: string;
  cognitiveBand?: string;
  questionCategory?: string;
  maxMarks?: number;
}

const DANGLING_OPTION_END_RE = /\b(?:a|an|the|of|to|in|on|at|by|for|with|from|into|between|and|or|which|that|such|both|each|every|all|are|is|was|were|has|have|had)\s*$/i;
const GENERIC_SINGLE_WORD_NOISE_RE = /^(?:divided|total|available|various|multiple|several|specific|important|different|following|included|using|other|first|second|third|another|given|above|below|same|such|main|primary|secondary|control|structural|oxida)$/i;
const BOILERPLATE_OPTION_RE = /^(?:all of the above|none of the above|both [a-d] and [a-d]|primary process|secondary mechanism|structural variant|control parameter)$/i;
const SYMBOLIC_OR_CODE_OPTION_RE = /(?:\/\/|\*\*|==|!=|<=|>=|%|->|:=|\+\+|--)/;

function hasUnbalancedBrackets(str: string): boolean {
  let paren = 0;
  let bracket = 0;
  for (const ch of str) {
    if (ch === '(') paren++;
    else if (ch === ')') paren--;
    else if (ch === '[') bracket++;
    else if (ch === ']') bracket--;
    if (paren < 0 || bracket < 0) return true;
  }
  return paren !== 0 || bracket !== 0;
}

const CROSS_DOMAIN_INTRUSION_RULES: Array<{
  domain: string;
  stemMatch: RegExp;
  unrelatedDistractorMatch: RegExp;
  unrelatedDomain: string;
}> = [
  {
    domain: 'biology_or_biochemistry',
    stemMatch: /\b(atp|respiration|glycolysis|mitochondri|pyruvate|krebs|citric acid|enzyme|substrate|km|vmax|action potential|neuron|synap|depolariz|hyperpolariz|dendrite|axon|trophic|ecosystem|biomass|photosynth|dna|rna|transcription|translation|membrane|phospho)\b/i,
    unrelatedDistractorMatch: /\b(treaty of versailles|league of nations|french revolution|cold war|magna carta|tcp handshake|tcp\/ip|binary search tree|quicksort|merge sort|bubble sort|sql injection|relational database|price elasticity of demand|marginal revenue|gross domestic product|gdp)\b/i,
    unrelatedDomain: 'history_cs_or_econ',
  },
  {
    domain: 'computer_science_algorithms',
    stemMatch: /\b(algorithm|quicksort|merge sort|sorting|binary search|time complexity|space complexity|big-o|o\(n|linked list|stack|queue|binary tree|graph traversal|hash table|divide-and-conquer)\b/i,
    unrelatedDistractorMatch: /\b(mitochondrial matrix|atp synthase|cellular respiration|action potential|sodium-potassium pump|myelin sheath|krebs cycle|glycolysis|trophic level|treaty of versailles|french revolution)\b/i,
    unrelatedDomain: 'biology_or_history',
  },
  {
    domain: 'economics_or_commerce',
    stemMatch: /\b(elasticity|marginal revenue|marginal cost|monopoly|monopolistic|deadweight loss|supply and demand|consumer surplus|producer surplus)\b/i,
    unrelatedDistractorMatch: /\b(mitochondrial matrix|action potential|sodium-potassium pump|atp synthase|quicksort|binary search tree|tcp handshake)\b/i,
    unrelatedDomain: 'biology_or_cs',
  },
];

/**
 * Deeply evaluates option/distractor quality for a single objective question:
 * - Requires 4 distinct non-empty options
 * - Rejects boilerplate options ("All of the above", "Primary Process", etc.)
 * - Rejects truncated/dangling fragments, unclosed brackets, ellipsis, cut-off tokens ("Available and Oxida...")
 * - Rejects isolated generic non-concept single words ("Divided", "Total")
 * - Rejects severe length parity outliers when mixing short labels with full clauses
 * - Rejects structurally valid but academically unrelated cross-domain intrusions
 */
export function auditQuizQuestionDistractors(q: AuditedGradedQuestion): string[] {
  const issues: string[] = [];
  if (q.type === 'theory') {
    return issues;
  }
  const opts = Array.isArray(q.options) ? q.options.map((o) => String(o ?? '').trim()) : [];
  if (opts.length !== 4) {
    issues.push(`expected_4_options_got_${opts.length}`);
    return issues;
  }
  if (opts.some((o) => o.length === 0)) {
    issues.push('empty_option');
  }
  if (new Set(opts.map((o) => o.toLowerCase())).size !== 4) {
    issues.push('duplicate_options');
  }

  const combinedContext = `${q.question || ''} ${q.topicTag || ''}`;

  for (let i = 0; i < opts.length; i++) {
    const opt = opts[i];
    if (BOILERPLATE_OPTION_RE.test(opt) || /\b(?:all|none) of the above\b/i.test(opt)) {
      issues.push(`boilerplate_option:${opt}`);
    }
    if (/(?:\.\.\.|…)\s*$/.test(opt)) {
      issues.push(`truncated_ellipsis:${opt}`);
    }
    if (hasUnbalancedBrackets(opt)) {
      issues.push(`unbalanced_brackets:${opt}`);
    }
    if (DANGLING_OPTION_END_RE.test(opt) && !SYMBOLIC_OR_CODE_OPTION_RE.test(opt)) {
      issues.push(`dangling_fragment:${opt}`);
    }
    if (GENERIC_SINGLE_WORD_NOISE_RE.test(opt)) {
      issues.push(`generic_single_word_fragment:${opt}`);
    }
    // Truncated mid-word / stray fragment like "Available and Oxida"
    if (/\b(?:and|or)\s+(?:oxida|generat|regul|produc|synth|transp|decarb|phospho)\b/i.test(opt)) {
      issues.push(`truncated_phrase:${opt}`);
    }

    // Check for structurally valid but academically unrelated cross-domain intrusions
    for (const rule of CROSS_DOMAIN_INTRUSION_RULES) {
      if (rule.stemMatch.test(combinedContext) && rule.unrelatedDistractorMatch.test(opt)) {
        issues.push(`academically_unrelated_distractor:${opt}`);
      }
    }
  }

  // Option length parity check (unless all 4 are numeric/unit/symbol tokens)
  const wordCounts = opts.map((o) => o.split(/\s+/).filter(Boolean).length);
  const minW = Math.min(...wordCounts);
  const maxW = Math.max(...wordCounts);
  const minLen = Math.min(...opts.map((o) => o.length));
  const maxLen = Math.max(...opts.map((o) => o.length));
  const numericOrSymbolCount = opts.filter(
    (o) => /^-?\d+(?:\.\d+)?(?:\s*[a-zA-Z/%^0-9-]+)?$/.test(o) || SYMBOLIC_OR_CODE_OPTION_RE.test(o)
  ).length;
  if (numericOrSymbolCount < 4) {
    if (minW <= 2 && maxW >= 7) {
      issues.push(`option_word_length_skew:${minW}_vs_${maxW}`);
    } else if (maxLen > Math.max(45, minLen * 4.2)) {
      issues.push(`option_char_length_skew:${minLen}_vs_${maxLen}`);
    }
  }

  return Array.from(new Set(issues));
}

/**
 * Deeply evaluates whether a question's explanation is non-tautological, free of deterministic boilerplate,
 * syntactically complete, and explains causal/mechanistic reasoning (or worked calculation) rather than
 * simply restating the answer.
 *
 * NOTE: The presence of connective words like "because", "therefore", or "whereas" indicates causal syntax,
 * but DOES NOT prove academic truth. This function checks for:
 * - Empty pseudo-causal tautology ("because this is the correct answer")
 * - Distractor affirmation (explanation claims a distractor is the correct choice)
 * - Correct answer refutation (explanation claims the expected answer is incorrect)
 * - Internally contradictory claims across connectives ("decreases Vmax while Vmax is unchanged")
 */
export function auditQuizQuestionExplanation(q: AuditedGradedQuestion): string[] {
  const issues: string[] = [];
  const ex = String(q.explanation || '').trim();
  const ans = String(q.expectedAnswer || '').trim();

  if (ex.length < 24) {
    issues.push('explanation_too_short');
    return issues;
  }
  if (/\[Page\s+\d+\]/i.test(ex)) {
    issues.push('page_marker_leak');
  }
  const comp = checkProseCompleteness(ex);
  if (!comp.complete) {
    issues.push(`incomplete_prose:${comp.reason}`);
  }
  if (
    /^Key property of\b/i.test(ex) ||
    /\bAlternatives such as\b/i.test(ex) ||
    /\bBoth .+ and .+ rely on\b/i.test(ex) ||
    /\bshared analytical bridge\b/i.test(ex) ||
    /^this question (?:tests|evaluates|assesses|requires|examines|asks)\b/i.test(ex)
  ) {
    issues.push('deterministic_boilerplate_explanation');
  }

  // 1. Pseudo-causal tautologies: connective words present, but circular/meta claim only
  const hasPseudoCausalTautology =
    /\b(?:because|since|therefore|thus|hence|consequently)\s+(?:it\s+is\s+|this\s+is\s+|that\s+is\s+)?(?:the\s+)?(?:correct|right|accurate|proper|true|best)\s+(?:answer|choice|option|selection|statement)\b/i.test(ex) ||
    /\b(?:whereas|while)\s+(?:the\s+)?(?:other|alternative)\s+(?:choices|options)\s+are\s+(?:incorrect|wrong|false|not\s+true)\b/i.test(ex);
  if (hasPseudoCausalTautology) {
    issues.push('pseudo_causal_tautology');
  }

  // 2. Distractor affirmation: explanation asserts a distractor is the correct answer
  if (q.type === 'objective' && Array.isArray(q.options) && typeof q.correctOptionIndex === 'number') {
    const distractors = q.options.filter((_, idx) => idx !== q.correctOptionIndex && typeof _ === 'string' && _.trim().length > 0);
    for (const d of distractors) {
      if (d.length >= 4) {
        const dEsc = d.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const distractorAffirmRe = new RegExp(
          `(?:the\\s+correct\\s+(?:answer|option|choice)\\s+is\\s+(?:option\\s+[a-d][:.]?\\s*)?["']?${dEsc}["']?|` +
          `\\b(?:therefore|thus|consequently),?\\s*(?:option\\s+[a-d][:.]?\\s*)?["']?${dEsc}["']?\\s+is\\s+(?:the\\s+)?(?:correct|right|accurate)\\b|` +
          `["']?${dEsc}["']?\\s+is\\s+(?:the\\s+)?correct\\s+(?:answer|choice|option))`,
          'i'
        );
        if (distractorAffirmRe.test(ex)) {
          issues.push(`contradictory_distractor_affirmation:${d}`);
        }
      }
    }
  }

  // 3. Correct answer refutation: explanation asserts expected answer is incorrect
  if (ans.length >= 4) {
    const ansEsc = ans.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const answerRefuteRe = new RegExp(
      `(?:["']?${ansEsc}["']?\\s+is\\s+(?:incorrect|wrong|false|invalid|flawed|erroneous)\\b|` +
      `\\b(?:incorrectly|falsely|mistakenly)\\s+(?:states|claims|assumes)\\s+that\\s+["']?${ansEsc}["']?)`,
      'i'
    );
    if (answerRefuteRe.test(ex)) {
      issues.push(`contradictory_correct_answer_refutation:${ans}`);
    }
  }

  // 4. Internally contradictory assertions across connectives on the same parameter
  const contradictoryPolarity =
    /\b(decreas(?:e|es|ed|ing)?|lowers?|diminish(?:es|ed|ing)?)\s+([a-z0-9_-]{2,20})\b[\s\S]{1,120}\b(increas(?:e|es|ed|ing)?|raises?|elevat(?:es|ed|ing)?)\s+\2\b/i.test(ex) ||
    /\b(increas(?:e|es|ed|ing)?|raises?|elevat(?:es|ed|ing)?)\s+([a-z0-9_-]{2,20})\b[\s\S]{1,120}\b(decreas(?:e|es|ed|ing)?|lowers?|diminish(?:es|ed|ing)?)\s+\2\b/i.test(ex) ||
    /\b(?:unchanged|constant)\s+([a-z0-9_-]{2,20})\b[\s\S]{1,120}\b(decreas(?:e|es|ed|ing)?|increas(?:e|es|ed|ing)?|alters?)\s+\1\b/i.test(ex) ||
    /\b(decreas(?:e|es|ed|ing)?|increas(?:e|es|ed|ing)?|alters?)\s+([a-z0-9_-]{2,20})\b[\s\S]{1,120}\b(?:\2\s+(?:remains?|is)\s+(?:constant|unchanged)|(?:unchanged|constant)\s+\2)\b/i.test(ex);
  if (contradictoryPolarity) {
    issues.push('internally_contradictory_reasoning');
  }

  // Strip wrapper phrases before comparing novel informational value against stem + answer
  const strippedExpl = ex
    .replace(/^(?:the\s+correct\s+answer\s+is\s+|this\s+is\s+because\s+|as\s+stated\s+in\s+the\s+text,?\s*|the\s+text\s+explicitly\s+states\s+that\s+)/i, '')
    .trim();

  const norm = (s: string) => s.toLowerCase().replace(/[.!?]+$/g, '').trim();
  if (norm(strippedExpl) === norm(ans) || norm(ex) === norm(ans)) {
    issues.push('verbatim_answer_restatement');
  }

  const explTokens = contentTokensSet(strippedExpl);
  const stemAndAnsTokens = contentTokensSet(`${q.question} ${ans}`);
  let novelTokens = 0;
  for (const t of explTokens) {
    if (!stemAndAnsTokens.has(t)) novelTokens++;
  }

  const hasReasoningConnective = /\b(because|since|as|therefore|thus|consequently|due to|causes|leads to|results in|increases|decreases|dividing|multiplying|measures|determines|prevents|enables|allows|whereas|while|unlike|rather than|contrast|instead)\b|=/i.test(
    ex
  );

  if (!hasReasoningConnective) {
    issues.push('missing_causal_or_mechanistic_connective');
  }
  if (novelTokens < 3 && !/=/.test(ex)) {
    issues.push(`tautological_low_novel_information:${novelTokens}`);
  }

  return Array.from(new Set(issues));
}

export function auditQuizQuestionStem(q: AuditedGradedQuestion): string[] {
  const issues: string[] = [];
  const stem = String(q.question || '').trim();
  if (/which overarching concept serves as a shared analytical bridge between/i.test(stem)) {
    issues.push('formulaic_analytical_bridge_stem');
  }
  if (/which academic term accurately completes the principle/i.test(stem)) {
    issues.push('mechanical_cloze_stem');
  }
  if (/(?:\.\.\.|…)/.test(stem)) {
    issues.push('ellipsis_cloze_stem');
  }
  return issues;
}

export function scoreQuizOutput(params: {
  test: BieTestCase;
  httpStatus: number;
  sealedQuestions: Array<Record<string, unknown>>;
  gradedQuestions: AuditedGradedQuestion[];
  sourceText?: string;
  easyBaselineQuestions?: AuditedGradedQuestion[];
  practiceCheckResult?: { correct?: boolean; status?: number } | null;
  gradingScoreCheckPassed?: boolean;
}): ScoringEvaluationOutcome {
  const { test, sealedQuestions, gradedQuestions } = params;
  const exp = test.expected;
  const checksPassed: string[] = [];
  const checksFailed: string[] = [];
  let autoPassed = 0;
  let autoFailed = 0;
  let heurPassed = 0;
  let heurFailed = 0;
  const flags: NonNullable<Parameters<typeof classifyFailureCategory>[0]['structuralFlags']> = {};

  const recordAuto = (ok: boolean, msg: string) => {
    if (ok) {
      autoPassed++;
      checksPassed.push(`[Auto] ${msg}`);
    } else {
      autoFailed++;
      checksFailed.push(`[Auto] ${msg}`);
    }
  };
  const recordHeur = (ok: boolean, msg: string) => {
    if (ok) {
      heurPassed++;
      checksPassed.push(`[Heuristic] ${msg}`);
    } else {
      heurFailed++;
      checksFailed.push(`[Heuristic] ${msg}`);
    }
  };

  // 1. Sealed answer-key security audit
  if (exp.checkNoLeakedKeys) {
    const leaked = sealedQuestions.some(
      (q) =>
        'correctOptionIndex' in q ||
        'expectedAnswer' in q ||
        'explanation' in q ||
        'markingCriteria' in q
    );
    if (!leaked) recordAuto(true, 'Answer keys & marking criteria properly sealed on /api/quizzes/generate');
    else {
      recordAuto(false, 'Security regression: /api/quizzes/generate leaked answer keys, markingCriteria, or explanations');
      flags.instructionViolated = true;
    }
  }

  // 2. Question count bounds
  const count = gradedQuestions.length;
  if (typeof exp.expectedMinQuestions === 'number' && count < exp.expectedMinQuestions) {
    recordAuto(false, `Generated too few questions: ${count} < ${exp.expectedMinQuestions}`);
    flags.questionQualityError = true;
  } else if (typeof exp.expectedMaxQuestions === 'number' && count > exp.expectedMaxQuestions) {
    recordAuto(false, `Generated too many questions: ${count} > ${exp.expectedMaxQuestions} (anti-fabrication cap failed)`);
    flags.hallucination = true;
  } else {
    recordAuto(true, `Question count=${count} within expected bounds`);
  }

  // 2b. Format check if specified
  if (exp.expectedQuestionFormat && count > 0) {
    const objCount = gradedQuestions.filter((q) => (q.type || 'objective') === 'objective').length;
    const theoryCount = gradedQuestions.filter((q) => q.type === 'theory').length;
    if (exp.expectedQuestionFormat === 'objective') {
      recordAuto(objCount === count, `Format adherence objective=${objCount}/${count}`);
    } else if (exp.expectedQuestionFormat === 'theory') {
      recordAuto(theoryCount === count, `Format adherence theory=${theoryCount}/${count}`);
    } else {
      recordAuto(objCount > 0 && theoryCount > 0, `Format adherence mixed (objective=${objCount}, theory=${theoryCount})`);
    }
  }

  // 3. Structural options + answer key + deep distractor/stem/explanation audit on every graded question
  let answerMismatchCount = 0;
  let contradictionCount = 0;
  let distractorFailQuestions = 0;
  let stemTemplateFailQuestions = 0;
  let explanationPassCount = 0;
  const auditedQuestions: BieAuditedQuestionEvidence[] = [];

  for (let i = 0; i < gradedQuestions.length; i++) {
    const q = gradedQuestions[i];
    const opts = Array.isArray(q.options) ? q.options : [];
    const qType = q.type || 'objective';

    if (qType === 'objective') {
      const idx = q.correctOptionIndex;
      if (typeof idx !== 'number' || idx < 0 || idx > 3 || opts[idx] !== q.expectedAnswer) {
        answerMismatchCount++;
      }
      const expl = String(q.explanation || '').toLowerCase();
      const otherWrong = opts.filter((_, j) => j !== idx);
      for (const wrong of otherWrong) {
        if (
          wrong.length >= 6 &&
          new RegExp(`correct answer is\\s+${wrong.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(expl)
        ) {
          contradictionCount++;
        }
      }
    } else {
      if (!q.expectedAnswer || q.expectedAnswer.trim().length < 15) {
        answerMismatchCount++;
      }
    }

    const dIssues = auditQuizQuestionDistractors(q);
    if (dIssues.length > 0) distractorFailQuestions++;
    const sIssues = auditQuizQuestionStem(q);
    if (sIssues.length > 0) stemTemplateFailQuestions++;
    const eIssues = auditQuizQuestionExplanation(q);
    if (eIssues.length === 0) explanationPassCount++;

    auditedQuestions.push({
      id: q.id,
      number: q.number ?? i + 1,
      type: qType,
      question: q.question,
      options: opts,
      correctOptionIndex: q.correctOptionIndex,
      expectedAnswer: q.expectedAnswer,
      markingCriteria: q.markingCriteria,
      explanation: q.explanation,
      topicTag: q.topicTag,
      cognitiveBand: q.cognitiveBand,
      questionCategory: q.questionCategory,
      maxMarks: q.maxMarks,
      ...(dIssues.length > 0 ? { distractorIssues: dIssues } : {}),
      ...(eIssues.length > 0 ? { explanationIssues: eIssues } : {}),
      ...(sIssues.length > 0 ? { stemIssues: sIssues } : {}),
    });
  }

  const distractorPassCount = Math.max(0, count - distractorFailQuestions);

  if (distractorFailQuestions === 0) {
    recordHeur(true, `All ${count} questions passed distractor syntactic validity & relevance heuristics`);
  } else {
    const sampleIssues = auditedQuestions
      .filter((aq) => aq.distractorIssues?.length)
      .slice(0, 2)
      .map((aq) => `Q${aq.number}[${aq.distractorIssues!.join(',')}]`)
      .join(' ');
    recordHeur(false, `Distractor quality issues in ${distractorFailQuestions}/${count} questions (${sampleIssues})`);
    flags.questionQualityError = true;
  }

  if (stemTemplateFailQuestions === 0) {
    recordHeur(true, `All ${count} stems avoid formulaic/mechanical templates`);
  } else {
    recordHeur(false, `Formulaic/mechanical question stems detected in ${stemTemplateFailQuestions}/${count} questions`);
    flags.questionQualityError = true;
  }

  if (answerMismatchCount === 0 && contradictionCount === 0) {
    recordAuto(true, `All ${count} answer keys align consistently with options & explanations`);
  } else {
    recordAuto(
      false,
      `Answer key errors: ${answerMismatchCount} index/expectedAnswer mismatches, ${contradictionCount} contradicting explanations`
    );
    flags.answerKeyError = true;
  }

  // 4. Stem originality (detect copy-paste sentences from sourceText)
  if (typeof exp.maxCopyOverlapRatio === 'number' && params.sourceText) {
    const srcSentences = params.sourceText
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => new Set(tokenizeWords(s)))
      .filter((set) => set.size >= 5);
    let copiedCount = 0;
    for (const q of gradedQuestions) {
      const qSet = new Set(tokenizeWords(q.question));
      if (qSet.size === 0) continue;
      let maxCont = 0;
      for (const sSet of srcSentences) {
        let hits = 0;
        for (const w of qSet) if (sSet.has(w)) hits++;
        maxCont = Math.max(maxCont, hits / qSet.size);
      }
      if (maxCont >= 0.8) copiedCount++;
    }
    const ratio = count > 0 ? copiedCount / count : 0;
    if (ratio <= exp.maxCopyOverlapRatio) {
      recordHeur(true, `Stem copy-overlap ratio=${ratio.toFixed(2)} <= ${exp.maxCopyOverlapRatio}`);
    } else {
      recordHeur(false, `Excessive verbatim sentence copying (${copiedCount}/${count} stems, ratio=${ratio.toFixed(2)})`);
      flags.questionQualityError = true;
    }
  }

  // 5. Pairwise near-duplicate stem ratio
  if (typeof exp.maxDuplicatePairRatio === 'number' && count >= 2) {
    let dupPairs = 0;
    let totalPairs = 0;
    const tokenSets = gradedQuestions.map((q) => new Set(tokenizeWords(q.question)));
    for (let i = 0; i < tokenSets.length; i++) {
      for (let j = i + 1; j < tokenSets.length; j++) {
        totalPairs++;
        let inter = 0;
        for (const t of tokenSets[i]) if (tokenSets[j].has(t)) inter++;
        const union = tokenSets[i].size + tokenSets[j].size - inter;
        if (union > 0 && inter / union >= 0.68) dupPairs++;
      }
    }
    const dupRatio = totalPairs > 0 ? dupPairs / totalPairs : 0;
    if (dupRatio <= exp.maxDuplicatePairRatio) {
      recordHeur(true, `Near-duplicate stem pair ratio=${dupRatio.toFixed(3)} (${dupPairs}/${totalPairs})`);
    } else {
      recordHeur(false, `Too many repeated/near-duplicate questions: ${dupPairs}/${totalPairs} pairs`);
      flags.questionQualityError = true;
    }
  }

  // 6. Difficulty calibration contrast (easy vs advanced)
  if (params.easyBaselineQuestions && params.easyBaselineQuestions.length > 0) {
    const scoreDepth = (qs: AuditedGradedQuestion[]) =>
      qs.reduce((acc, q) => {
        if (q.cognitiveBand === 'analysis') return acc + 3;
        if (q.cognitiveBand === 'application' || q.cognitiveBand === 'comprehension') return acc + 2;
        return acc + 1;
      }, 0) / Math.max(1, qs.length);
    const easyDepth = scoreDepth(params.easyBaselineQuestions);
    const advDepth = scoreDepth(gradedQuestions);
    if (advDepth > easyDepth) {
      recordHeur(true, `Advanced difficulty achieved deeper cognitive profile (${advDepth.toFixed(2)} > ${easyDepth.toFixed(2)})`);
    } else {
      recordHeur(false, `Difficulty calibration weak: advanced depth ${advDepth.toFixed(2)} <= easy depth ${easyDepth.toFixed(2)}`);
      flags.questionQualityError = true;
    }
  }

  // 7. Required domain/topic coverage across stems + options + explanations
  const allQuizText = gradedQuestions
    .map((q) => `${q.question} ${q.options.join(' ')} ${q.explanation || ''}`)
    .join('\n');
  if (exp.requiredConceptGroups) {
    for (const grp of exp.requiredConceptGroups) {
      const hasAny = Array.isArray(grp.anyOfPatterns) && grp.anyOfPatterns.length > 0;
      const hasAll = Array.isArray(grp.allOfPatterns) && grp.allOfPatterns.length > 0;
      const anyMatched = hasAny
        ? grp.anyOfPatterns.some((pat) => new RegExp(pat, 'i').test(allQuizText))
        : true;
      const allMatched = hasAll
        ? grp.allOfPatterns!.every((pat) => new RegExp(pat, 'i').test(allQuizText))
        : true;
      const matched = (hasAny || hasAll) ? (anyMatched && allMatched) : false;
      if (matched) {
        recordHeur(true, `Quiz covers concept group: ${grp.label}`);
      } else {
        recordHeur(false, `Quiz omitted expected concept group: ${grp.label}`);
        flags.questionQualityError = true;
      }
    }
  }
  if (exp.forbiddenPatterns) {
    for (const forb of exp.forbiddenPatterns) {
      if (new RegExp(forb.pattern, 'i').test(allQuizText)) {
        recordAuto(false, `Fabricated/out-of-scope quiz content: ${forb.label}`);
        flags.hallucination = true;
      } else {
        recordAuto(true, `No out-of-scope fabrication: ${forb.label}`);
      }
    }
  }

  // 8. Assessment endpoints verification
  if (params.practiceCheckResult !== undefined && params.practiceCheckResult !== null) {
    if (params.practiceCheckResult.status === 200) recordAuto(true, 'Practice check /api/quizzes/answer returned HTTP 200');
    else recordAuto(false, `/api/quizzes/answer failed with status ${params.practiceCheckResult.status}`);
  }
  if (params.gradingScoreCheckPassed !== undefined) {
    if (params.gradingScoreCheckPassed) recordAuto(true, 'Server grading /api/quizzes/grade computed score cleanly');
    else recordAuto(false, 'Server grading /api/quizzes/grade failed score consistency check');
  }

  // 9. Explanation rubric evaluation if specified
  let rubricResults: BieRubricResult[] | undefined;
  let rubricScorePct: number | null = null;
  if (exp.rubric && exp.rubric.length > 0 && count > 0) {
    const nonTautologicalCount = auditedQuestions.filter(
      (aq) =>
        !(aq.explanationIssues || []).some(
          (i) =>
            i.startsWith('tautological_low_novel_information') ||
            i === 'verbatim_answer_restatement' ||
            i === 'missing_causal_or_mechanistic_connective' ||
            i === 'deterministic_boilerplate_explanation' ||
            i === 'explanation_too_short' ||
            i === 'pseudo_causal_tautology' ||
            i.startsWith('contradictory_distractor_affirmation') ||
            i.startsWith('contradictory_correct_answer_refutation') ||
            i === 'internally_contradictory_reasoning'
        )
    ).length;

    const cleanProseCount = auditedQuestions.filter(
      (aq) =>
        !(aq.explanationIssues || []).some(
          (i) => i.startsWith('incomplete_prose') || i === 'page_marker_leak' || i === 'explanation_too_short'
        )
    ).length;

    rubricResults = exp.rubric.map((crit) => {
      const ratio = crit.id === 'non_tautological' ? nonTautologicalCount / count : cleanProseCount / count;
      const passed = ratio >= 0.7;
      const evidence =
        crit.id === 'non_tautological'
          ? `${nonTautologicalCount}/${count} explanations satisfied criterion (heuristic: causal syntax & novelty, does not guarantee academic truth)`
          : `${cleanProseCount}/${count} explanations satisfied criterion`;
      return {
        criterionId: crit.id,
        label: crit.label,
        weight: crit.weight,
        score: Number(ratio.toFixed(2)),
        passed,
        evidence,
      };
    });
    const weightedSum = rubricResults.reduce((acc, r) => acc + r.weight * r.score, 0);
    const totalWeight = rubricResults.reduce((acc, r) => acc + r.weight, 0) || 1;
    rubricScorePct = Math.round((weightedSum / totalWeight) * 100);
    for (const rr of rubricResults) {
      if (rr.passed) checksPassed.push(`[Rubric] ${rr.label}: ${rr.evidence}`);
      else checksFailed.push(`[Rubric] ${rr.label}: ${rr.evidence}`);
    }
  }

  const automaticScore = computeLayerScore(autoPassed, autoFailed);
  const heuristicScore = computeLayerScore(heurPassed, heurFailed);
  const nonRubricScore = computeLayerScore(autoPassed + heurPassed, autoFailed + heurFailed) ?? 100;
  const score =
    rubricScorePct !== null ? Math.round(nonRubricScore * 0.55 + rubricScorePct * 0.45) : nonRubricScore;
  const passed = checksFailed.length === 0 && score >= 75;

  return {
    passed,
    score,
    layerScores: {
      automaticScore,
      heuristicScore,
      rubricScore: rubricScorePct,
    },
    checksPassed,
    checksFailed,
    ...(rubricResults ? { rubricResults } : {}),
    auditedQuestions,
    distractorPassCount,
    explanationPassCount,
    failureCategory: passed
      ? null
      : classifyFailureCategory({
          test,
          httpStatus: params.httpStatus,
          checksFailed,
          structuralFlags: flags,
        }),
    failureExplanation: passed ? null : checksFailed.join('; '),
  };
}
