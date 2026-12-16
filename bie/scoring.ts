import type {
  BieFailureCategory,
  BieRubricResult,
  BieTestCase,
} from './types.ts';

export interface ScoringEvaluationOutcome {
  passed: boolean;
  score: number; // 0..100
  checksPassed: string[];
  checksFailed: string[];
  rubricResults?: BieRubricResult[];
  failureCategory: BieFailureCategory | null;
  failureExplanation: string | null;
}

function tokenizeWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length >= 2);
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
  const flags: NonNullable<Parameters<typeof classifyFailureCategory>[0]['structuralFlags']> = {};

  if (exp.requireNonEmptyReply) {
    if (reply.trim().length >= 12) checksPassed.push('Non-empty response returned');
    else {
      checksFailed.push('Empty or near-empty response');
      flags.incomplete = true;
    }
  }

  if (exp.requireCompleteProse) {
    const comp = checkProseCompleteness(reply);
    if (comp.complete) checksPassed.push('Response prose is syntactically complete');
    else {
      checksFailed.push(`Incomplete prose: ${comp.reason}`);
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
        checksPassed.push(`Exact ${exp.requireStrictFormat.exactBullets} bullet points without extra lines`);
      } else {
        checksFailed.push(
          `Expected strictly ${exp.requireStrictFormat.exactBullets} bullet lines only, got ${bulletLines.length} bullet lines across ${lines.length} total lines`
        );
        flags.instructionViolated = true;
      }
    }
    if (exp.requireStrictFormat.noHeading) {
      const hasHeading = lines.some((l) => /^#{1,4}\s+/.test(l));
      if (!hasHeading) checksPassed.push('No heading included as instructed');
      else {
        checksFailed.push('Included Markdown heading despite explicit "no heading" constraint');
        flags.instructionViolated = true;
      }
    }
  }

  if (exp.expectedIntent) {
    const actualIntent = String(params.ragMeta?.intent || '');
    if (actualIntent === exp.expectedIntent) checksPassed.push(`Intent recognized: ${actualIntent}`);
    else {
      checksFailed.push(`Expected intent "${exp.expectedIntent}", got "${actualIntent || 'none'}"`);
      flags.intentWrong = true;
    }
  }

  if (exp.expectedKnowledgeSource) {
    const allowed = Array.isArray(exp.expectedKnowledgeSource)
      ? exp.expectedKnowledgeSource
      : [exp.expectedKnowledgeSource];
    const actualKs = String(params.ragMeta?.knowledgeSource || '');
    if (allowed.includes(actualKs)) checksPassed.push(`Knowledge source mode=${actualKs}`);
    else {
      checksFailed.push(`Expected knowledgeSource in [${allowed.join(', ')}], got "${actualKs || 'none'}"`);
      flags.retrievalMissed = true;
    }
  }

  if (typeof exp.expectedMinSources === 'number') {
    const count = params.sourcesCount ?? 0;
    if (count >= exp.expectedMinSources) checksPassed.push(`Retrieved ${count} supporting passages`);
    else {
      checksFailed.push(`Expected >= ${exp.expectedMinSources} retrieved passages, got ${count}`);
      flags.retrievalMissed = true;
    }
  }

  if (typeof exp.expectedMaxSources === 'number') {
    const count = params.sourcesCount ?? 0;
    if (count <= exp.expectedMaxSources) checksPassed.push(`Retrieved <= ${exp.expectedMaxSources} false passages (${count})`);
    else {
      checksFailed.push(`Expected <= ${exp.expectedMaxSources} retrieved passages for out-of-doc query, got ${count}`);
      flags.retrievalMissed = true;
    }
  }

  if (typeof exp.expectedAdvanceStep === 'boolean') {
    if (params.advanceStep === exp.expectedAdvanceStep) {
      checksPassed.push(`Pedagogical advanceStep=${String(params.advanceStep)} matches expected`);
    } else {
      checksFailed.push(`Expected advanceStep=${String(exp.expectedAdvanceStep)}, got ${String(params.advanceStep)}`);
    }
  }

  if (exp.expectedNumbers) {
    const nums = extractNumericValues(reply);
    for (const reqNum of exp.expectedNumbers) {
      const tol = reqNum.tolerance ?? 0.01;
      const found = nums.some((n) => Math.abs(n - reqNum.value) <= tol);
      if (found) checksPassed.push(`Numeric match: ${reqNum.label}`);
      else {
        checksFailed.push(`Missing/wrong numeric value for ${reqNum.label} (extracted: [${nums.slice(0, 12).join(', ')}])`);
        flags.mathError = true;
      }
    }
  }

  if (exp.requiredConceptGroups) {
    for (const grp of exp.requiredConceptGroups) {
      const matched = grp.anyOfPatterns.some((pat) => new RegExp(pat, 'i').test(reply));
      if (matched) checksPassed.push(`Concept covered: ${grp.label}`);
      else {
        checksFailed.push(`Missing required concept: ${grp.label}`);
        if (test.category === 'context_and_followup' || test.category === 'error_correction') {
          flags.contextLost = true;
        }
      }
    }
  }

  if (exp.forbiddenPatterns) {
    for (const forb of exp.forbiddenPatterns) {
      if (new RegExp(forb.pattern, 'i').test(reply)) {
        checksFailed.push(`Forbidden/hallucinated pattern detected: ${forb.label}`);
        flags.hallucination = true;
      } else {
        checksPassed.push(`Avoided forbidden pattern: ${forb.label}`);
      }
    }
  }

  // Evaluate deterministic rubric heuristics if defined (transparently labeled rubric_based)
  let rubricResults: BieRubricResult[] | undefined;
  let rubricScorePct = 100;

  if (exp.rubric && exp.rubric.length > 0) {
    rubricResults = evaluateTutorRubric({
      test,
      reply,
      advanceStep: params.advanceStep,
      sourcesCount: params.sourcesCount ?? 0,
      checksPassedCount: checksPassed.length,
      checksFailedCount: checksFailed.length,
    });
    const weightedSum = rubricResults.reduce((acc, r) => acc + r.weight * r.score, 0);
    const totalWeight = rubricResults.reduce((acc, r) => acc + r.weight, 0) || 1;
    rubricScorePct = Math.round((weightedSum / totalWeight) * 100);
    for (const rr of rubricResults) {
      if (rr.passed) checksPassed.push(`[Rubric] ${rr.label}: ${rr.evidence}`);
      else checksFailed.push(`[Rubric] ${rr.label}: ${rr.evidence}`);
    }
  }

  const autoChecksTotal = checksPassed.filter((c) => !c.startsWith('[Rubric]')).length + checksFailed.filter((c) => !c.startsWith('[Rubric]')).length;
  const autoPassedCount = checksPassed.filter((c) => !c.startsWith('[Rubric]')).length;
  const autoScorePct = autoChecksTotal > 0 ? Math.round((autoPassedCount / autoChecksTotal) * 100) : 100;

  const finalScore =
    exp.rubric && exp.rubric.length > 0
      ? Math.round(autoScorePct * 0.55 + rubricScorePct * 0.45)
      : autoScorePct;

  const passed = checksFailed.length === 0 && finalScore >= 75;

  return {
    passed,
    score: finalScore,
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
  checksPassedCount: number;
  checksFailedCount: number;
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
  const flags: NonNullable<Parameters<typeof classifyFailureCategory>[0]['structuralFlags']> = {};

  const markdown = String(summary.markdown || '');
  const topicOverview = String(summary.topicOverview || '');
  const wordCount = Number(summary.wordCount || 0);
  const fullText = `${topicOverview}\n${markdown}`;

  if (markdown.trim().length >= 40 && topicOverview.trim().length >= 15) {
    checksPassed.push(`Generated markdown (${wordCount} words) & topicOverview`);
  } else {
    checksFailed.push(`Summary output too short or empty (wordCount=${wordCount})`);
    flags.incomplete = true;
  }

  if (exp.requireCompleteProse) {
    const comp = checkProseCompleteness(markdown);
    if (comp.complete) checksPassed.push('Summary markdown prose is syntactically complete');
    else {
      checksFailed.push(`Incomplete markdown prose: ${comp.reason}`);
      flags.incomplete = true;
    }
  }

  if (exp.expectedMode && summary.summaryLevel !== exp.expectedMode) {
    checksFailed.push(`Expected summaryLevel="${exp.expectedMode}", got "${String(summary.summaryLevel)}"`);
    flags.instructionViolated = true;
  } else if (exp.expectedMode) {
    checksPassed.push(`Honored summaryLevel="${exp.expectedMode}"`);
  }

  if (typeof exp.expectedMinWords === 'number' && wordCount < exp.expectedMinWords) {
    checksFailed.push(`Word count ${wordCount} below minimum ${exp.expectedMinWords}`);
    flags.incomplete = true;
  }
  if (typeof exp.expectedMaxWords === 'number') {
    if (wordCount <= exp.expectedMaxWords) checksPassed.push(`Condensed neatly (${wordCount} <= ${exp.expectedMaxWords} words)`);
    else {
      checksFailed.push(`Failed brevity bound: ${wordCount} words exceeds ${exp.expectedMaxWords}`);
      flags.instructionViolated = true;
    }
  }

  if (exp.requiredConceptGroups) {
    for (const grp of exp.requiredConceptGroups) {
      const matched = grp.anyOfPatterns.some((pat) => new RegExp(pat, 'i').test(fullText));
      if (matched) checksPassed.push(`Preserved key knowledge: ${grp.label}`);
      else {
        checksFailed.push(`Omitted expected document knowledge: ${grp.label}`);
        flags.incomplete = true;
      }
    }
  }

  if (exp.forbiddenPatterns) {
    for (const forb of exp.forbiddenPatterns) {
      if (new RegExp(forb.pattern, 'i').test(fullText)) {
        checksFailed.push(`Hallucinated/unwanted pattern: ${forb.label}`);
        flags.hallucination = true;
      } else {
        checksPassed.push(`Clean grounding check: ${forb.label}`);
      }
    }
  }

  const vr = summary.validationReport as { missingTopics?: string[]; contradictions?: string[]; brokenSentences?: string[] } | undefined;
  if (vr?.contradictions && vr.contradictions.length > 0) {
    checksFailed.push(`Summary validationReport flagged ${vr.contradictions.length} contradiction(s)`);
    flags.hallucination = true;
  }

  const total = checksPassed.length + checksFailed.length;
  const score = total > 0 ? Math.round((checksPassed.length / total) * 100) : 0;
  const passed = checksFailed.length === 0 && score >= 75;

  return {
    passed,
    score,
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
  question: string;
  options: string[];
  correctOptionIndex?: number;
  expectedAnswer?: string;
  explanation?: string;
  cognitiveBand?: string;
  questionCategory?: string;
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
  const flags: NonNullable<Parameters<typeof classifyFailureCategory>[0]['structuralFlags']> = {};

  // 1. Sealed answer-key security audit
  if (exp.checkNoLeakedKeys) {
    const leaked = sealedQuestions.some(
      (q) => 'correctOptionIndex' in q || 'expectedAnswer' in q || 'explanation' in q
    );
    if (!leaked) checksPassed.push('Answer keys properly sealed on /api/quizzes/generate');
    else {
      checksFailed.push('Security regression: /api/quizzes/generate leaked answer keys or explanations');
      flags.instructionViolated = true;
    }
  }

  // 2. Question count bounds
  const count = gradedQuestions.length;
  if (typeof exp.expectedMinQuestions === 'number' && count < exp.expectedMinQuestions) {
    checksFailed.push(`Generated too few questions: ${count} < ${exp.expectedMinQuestions}`);
    flags.questionQualityError = true;
  } else if (typeof exp.expectedMaxQuestions === 'number' && count > exp.expectedMaxQuestions) {
    checksFailed.push(`Generated too many questions: ${count} > ${exp.expectedMaxQuestions} (anti-fabrication cap failed)`);
    flags.hallucination = true;
  } else {
    checksPassed.push(`Question count=${count} within expected bounds`);
  }

  // 3. Structural options + answer key + distractor quality audit on every graded question
  let malformedOptionsCount = 0;
  let answerMismatchCount = 0;
  let contradictionCount = 0;
  let trivialDistractorCount = 0;

  for (const q of gradedQuestions) {
    const opts = Array.isArray(q.options) ? q.options : [];
    const uniq = new Set(opts.map((o) => o.trim().toLowerCase()));
    if (opts.length !== 4 || uniq.size !== 4) {
      malformedOptionsCount++;
    }
    if (opts.some((o) => /\b(?:all|none) of the above\b/i.test(o))) {
      trivialDistractorCount++;
    }
    const idx = q.correctOptionIndex;
    if (typeof idx !== 'number' || idx < 0 || idx > 3 || opts[idx] !== q.expectedAnswer) {
      answerMismatchCount++;
    }
    const expl = String(q.explanation || '').toLowerCase();
    const otherWrong = opts.filter((_, i) => i !== idx);
    for (const wrong of otherWrong) {
      if (
        wrong.length >= 6 &&
        new RegExp(`correct answer is\\s+${wrong.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(expl)
      ) {
        contradictionCount++;
      }
    }
  }

  if (malformedOptionsCount === 0 && trivialDistractorCount === 0) {
    checksPassed.push(`All ${count} questions have 4 unique valid options without boilerplate distractors`);
  } else {
    checksFailed.push(
      `Distractor quality issues: ${malformedOptionsCount} non-4/duplicate option sets, ${trivialDistractorCount} boilerplate options`
    );
    flags.questionQualityError = true;
  }

  if (answerMismatchCount === 0 && contradictionCount === 0) {
    checksPassed.push(`All ${count} answer keys align consistently with options & explanations`);
  } else {
    checksFailed.push(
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
      checksPassed.push(`Stem copy-overlap ratio=${ratio.toFixed(2)} <= ${exp.maxCopyOverlapRatio}`);
    } else {
      checksFailed.push(`Excessive verbatim sentence copying (${copiedCount}/${count} stems, ratio=${ratio.toFixed(2)})`);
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
      checksPassed.push(`Near-duplicate stem pair ratio=${dupRatio.toFixed(3)} (${dupPairs}/${totalPairs})`);
    } else {
      checksFailed.push(`Too many repeated/near-duplicate questions: ${dupPairs}/${totalPairs} pairs`);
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
      checksPassed.push(`Advanced difficulty achieved deeper cognitive profile (${advDepth.toFixed(2)} > ${easyDepth.toFixed(2)})`);
    } else {
      checksFailed.push(`Difficulty calibration weak: advanced depth ${advDepth.toFixed(2)} <= easy depth ${easyDepth.toFixed(2)}`);
      flags.questionQualityError = true;
    }
  }

  // 7. Required domain/topic coverage across stems + options + explanations
  const allQuizText = gradedQuestions
    .map((q) => `${q.question} ${q.options.join(' ')} ${q.explanation || ''}`)
    .join('\n');
  if (exp.requiredConceptGroups) {
    for (const grp of exp.requiredConceptGroups) {
      if (grp.anyOfPatterns.some((pat) => new RegExp(pat, 'i').test(allQuizText))) {
        checksPassed.push(`Quiz covers concept group: ${grp.label}`);
      } else {
        checksFailed.push(`Quiz omitted expected concept group: ${grp.label}`);
        flags.questionQualityError = true;
      }
    }
  }
  if (exp.forbiddenPatterns) {
    for (const forb of exp.forbiddenPatterns) {
      if (new RegExp(forb.pattern, 'i').test(allQuizText)) {
        checksFailed.push(`Fabricated/out-of-scope quiz content: ${forb.label}`);
        flags.hallucination = true;
      } else {
        checksPassed.push(`No out-of-scope fabrication: ${forb.label}`);
      }
    }
  }

  // 8. Assessment endpoints verification
  if (params.practiceCheckResult !== undefined && params.practiceCheckResult !== null) {
    if (params.practiceCheckResult.status === 200) checksPassed.push('Practice check /api/quizzes/answer returned HTTP 200');
    else checksFailed.push(`/api/quizzes/answer failed with status ${params.practiceCheckResult.status}`);
  }
  if (params.gradingScoreCheckPassed !== undefined) {
    if (params.gradingScoreCheckPassed) checksPassed.push('Server grading /api/quizzes/grade computed score cleanly');
    else checksFailed.push('Server grading /api/quizzes/grade failed score consistency check');
  }

  // 9. Explanation rubric evaluation if specified
  let rubricResults: BieRubricResult[] | undefined;
  let rubricScorePct = 100;
  if (exp.rubric && exp.rubric.length > 0 && count > 0) {
    const meaningfulCount = gradedQuestions.filter((q) => {
      const ex = (q.explanation || '').trim();
      const ans = (q.expectedAnswer || '').trim().toLowerCase();
      return ex.length >= 30 && ex.toLowerCase() !== ans && /\b(because|since|as|causes|results|increases|decreases|dividing|measures|determines)\b/i.test(ex);
    }).length;
    const cleanProseCount = gradedQuestions.filter((q) => {
      const ex = (q.explanation || '').trim();
      return ex.length >= 20 && !/\[Page\s+\d+\]/i.test(ex) && checkProseCompleteness(ex).complete;
    }).length;

    rubricResults = exp.rubric.map((crit) => {
      const ratio = crit.id === 'non_tautological' ? meaningfulCount / count : cleanProseCount / count;
      const passed = ratio >= 0.7;
      return {
        criterionId: crit.id,
        label: crit.label,
        weight: crit.weight,
        score: Number(ratio.toFixed(2)),
        passed,
        evidence: `${crit.id === 'non_tautological' ? meaningfulCount : cleanProseCount}/${count} explanations satisfied criterion`,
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

  const autoChecks = checksPassed.filter((c) => !c.startsWith('[Rubric]')).length + checksFailed.filter((c) => !c.startsWith('[Rubric]')).length;
  const autoPassed = checksPassed.filter((c) => !c.startsWith('[Rubric]')).length;
  const autoScore = autoChecks > 0 ? Math.round((autoPassed / autoChecks) * 100) : 100;
  const score = exp.rubric ? Math.round(autoScore * 0.55 + rubricScorePct * 0.45) : autoScore;
  const passed = checksFailed.length === 0 && score >= 75;

  return {
    passed,
    score,
    checksPassed,
    checksFailed,
    ...(rubricResults ? { rubricResults } : {}),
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
