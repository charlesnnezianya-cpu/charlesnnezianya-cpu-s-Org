import fs from 'node:fs';
import path from 'node:path';
import type {
  BieAuditedQuestionEvidence,
  BieCategorySummary,
  BieFailureCategory,
  BieFeatureId,
  BieFeatureSummary,
  BieRunReport,
  BieTestResult,
  BieVerificationKind,
  BieWeaknessFinding,
} from './types.ts';

export const BIE_EVALUATOR_VERSION = 'bie-evaluator-v2.0.0';

const FEATURE_LABELS: Record<BieFeatureId, string> = {
  chatbot: 'AI Chatbot',
  tutor: 'Personal AI Tutor',
  summarizer: 'AI Summarizer',
  quiz_maker: 'Quiz & Exam Maker',
};

export function sanitizeStringForReport(input: string): string {
  return (input || '')
    .replace(/gsk_[A-Za-z0-9_-]{10,}/g, '[REDACTED_GROQ_KEY]')
    .replace(/AIza[A-Za-z0-9_-]{12,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{12,}/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]');
}

function deriveWeaknessesFromResults(results: BieTestResult[]): BieWeaknessFinding[] {
  const failed = results.filter((r) => r.status === 'failed');
  const blocked = results.filter((r) => r.status === 'blocked');
  const findings: BieWeaknessFinding[] = [];

  const grouped = new Map<string, BieTestResult[]>();
  for (const r of failed) {
    const cat = r.failureCategory || 'undetermined';
    const key = `${r.feature}::${cat}`;
    const arr = grouped.get(key) || [];
    arr.push(r);
    grouped.set(key, arr);
  }

  let idx = 1;
  for (const [key, items] of grouped.entries()) {
    const [feature, category] = key.split('::') as [BieFeatureId, BieFailureCategory];
    const severity: BieWeaknessFinding['severity'] =
      category === 'incorrect_answer_key' ||
      category === 'unsupported_factual_claim' ||
      category === 'calculation_failure' ||
      items.length >= 2
        ? 'high'
        : 'medium';
    findings.push({
      id: `BIE-W${idx++}`,
      severity,
      feature,
      title: `${FEATURE_LABELS[feature]}: ${category.replace(/_/g, ' ')} (${items.length} failed test${items.length === 1 ? '' : 's'})`,
      evidenceSummary: items
        .map((i) => `${i.testId} (${i.title}): ${i.failureExplanation || 'Failed check'}`)
        .join(' | '),
      affectedTestIds: items.map((i) => i.testId),
      failureCategory: category,
    });
  }

  if (blocked.length > 0) {
    findings.push({
      id: `BIE-W${idx++}`,
      severity: 'critical',
      feature: 'cross_cutting',
      title: `Unverified / Blocked Runtime Capabilities (${blocked.length} test${blocked.length === 1 ? '' : 's'})`,
      evidenceSummary: blocked
        .map((b) => `${b.testId}: ${b.blockedReason || 'Required credentials/service absent'}`)
        .join(' | '),
      affectedTestIds: blocked.map((b) => b.testId),
      failureCategory: 'provider_failure',
    });
  }

  return findings;
}

function avgOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  return Number((values.reduce((s, v) => s + v, 0) / values.length).toFixed(2));
}

function passRateOrNull(items: BieTestResult[]): number | null {
  if (items.length === 0) return null;
  const passed = items.filter((r) => r.status === 'passed').length;
  return Number(((passed / items.length) * 100).toFixed(2));
}

export function buildBieRunReport(params: {
  runId: string;
  datasetVersion: string;
  executedAt: string;
  totalDurationMs: number;
  configuration: BieRunReport['configuration'];
  results: BieTestResult[];
  executionLogs: string[];
}): BieRunReport {
  const sanitizedResults: BieTestResult[] = params.results.map((r) => ({
    ...r,
    actualOutputPreview: sanitizeStringForReport(r.actualOutputPreview),
    failureExplanation: r.failureExplanation ? sanitizeStringForReport(r.failureExplanation) : null,
    blockedReason: r.blockedReason ? sanitizeStringForReport(r.blockedReason) : undefined,
    checksPassed: r.checksPassed.map(sanitizeStringForReport),
    checksFailed: r.checksFailed.map(sanitizeStringForReport),
  }));

  const featureOrder: BieFeatureId[] = ['chatbot', 'tutor', 'summarizer', 'quiz_maker'];
  const features: BieFeatureSummary[] = featureOrder.map((f) => {
    const items = sanitizedResults.filter((r) => r.feature === f);
    const executed = items.filter((r) => r.status === 'passed' || r.status === 'failed');
    const passed = items.filter((r) => r.status === 'passed').length;
    const failed = items.filter((r) => r.status === 'failed').length;
    const blocked = items.filter((r) => r.status === 'blocked').length;
    const notExecuted = items.filter((r) => r.status === 'not_executed').length;

    const avgScore =
      executed.length > 0
        ? Number((executed.reduce((s, r) => s + r.score, 0) / executed.length).toFixed(2))
        : 0;
    const autoItems = executed.filter((r) => r.verificationKind === 'automatically_verified');
    const heurItems = executed.filter((r) => r.verificationKind === 'heuristic_based');
    const rubricItems = executed.filter((r) => r.verificationKind === 'rubric_based');

    const failureCategoryCounts: Partial<Record<BieFailureCategory, number>> = {};
    for (const r of items) {
      if (r.status === 'failed' && r.failureCategory) {
        failureCategoryCounts[r.failureCategory] = (failureCategoryCounts[r.failureCategory] || 0) + 1;
      }
    }

    return {
      feature: f,
      label: FEATURE_LABELS[f],
      total: items.length,
      passed,
      failed,
      blocked,
      notExecuted,
      averageScore: avgScore,
      automaticAverageScore: avgOrNull(autoItems.map((r) => r.score)),
      heuristicAverageScore: avgOrNull(heurItems.map((r) => r.score)),
      rubricAverageScore: avgOrNull(rubricItems.map((r) => r.score)),
      executedCount: executed.length,
      passRateExecuted: executed.length > 0 ? Number(((passed / executed.length) * 100).toFixed(2)) : 0,
      failureCategoryCounts,
    };
  });

  const catMap = new Map<string, BieTestResult[]>();
  for (const r of sanitizedResults) {
    const key = `${r.feature}::${r.category}`;
    const arr = catMap.get(key) || [];
    arr.push(r);
    catMap.set(key, arr);
  }

  const categories: BieCategorySummary[] = Array.from(catMap.entries()).map(([key, items]) => {
    const [feature, category] = key.split('::') as [BieFeatureId, string];
    const executed = items.filter((r) => r.status === 'passed' || r.status === 'failed');
    const verificationBreakdown: Record<BieVerificationKind, number> = {
      automatically_verified: 0,
      heuristic_based: 0,
      rubric_based: 0,
      human_reviewed: 0,
      unverified: 0,
    };
    for (const r of items) {
      if (r.status === 'blocked' || r.status === 'not_executed') {
        verificationBreakdown.unverified++;
      } else {
        verificationBreakdown[r.verificationKind]++;
      }
    }
    return {
      feature,
      category,
      total: items.length,
      passed: items.filter((r) => r.status === 'passed').length,
      failed: items.filter((r) => r.status === 'failed').length,
      blocked: items.filter((r) => r.status === 'blocked').length,
      notExecuted: items.filter((r) => r.status === 'not_executed').length,
      averageScore:
        executed.length > 0
          ? Number((executed.reduce((s, r) => s + r.score, 0) / executed.length).toFixed(2))
          : 0,
      executedCount: executed.length,
      verificationBreakdown,
    };
  });

  const failureTaxonomy: Partial<Record<BieFailureCategory, number>> = {};
  for (const r of sanitizedResults) {
    if (r.status === 'failed' && r.failureCategory) {
      failureTaxonomy[r.failureCategory] = (failureTaxonomy[r.failureCategory] || 0) + 1;
    }
  }

  const verificationBreakdown: Record<BieVerificationKind, number> = {
    automatically_verified: 0,
    heuristic_based: 0,
    rubric_based: 0,
    human_reviewed: 0,
    unverified: 0,
  };
  for (const r of sanitizedResults) {
    if (r.status === 'blocked' || r.status === 'not_executed') verificationBreakdown.unverified++;
    else verificationBreakdown[r.verificationKind]++;
  }

  const executedAll = sanitizedResults.filter((r) => r.status === 'passed' || r.status === 'failed');
  const passedAll = sanitizedResults.filter((r) => r.status === 'passed').length;
  const autoExecuted = executedAll.filter((r) => r.verificationKind === 'automatically_verified');
  const heurExecuted = executedAll.filter((r) => r.verificationKind === 'heuristic_based');
  const rubricExecuted = executedAll.filter((r) => r.verificationKind === 'rubric_based');

  return {
    runId: params.runId,
    evaluatorVersion: BIE_EVALUATOR_VERSION,
    datasetVersion: params.datasetVersion,
    executedAt: params.executedAt,
    totalDurationMs: params.totalDurationMs,
    configuration: params.configuration,
    totals: {
      totalTests: sanitizedResults.length,
      passed: passedAll,
      failed: sanitizedResults.filter((r) => r.status === 'failed').length,
      blocked: sanitizedResults.filter((r) => r.status === 'blocked').length,
      notExecuted: sanitizedResults.filter((r) => r.status === 'not_executed').length,
      overallAverageScoreExecuted:
        executedAll.length > 0
          ? Number((executedAll.reduce((s, r) => s + r.score, 0) / executedAll.length).toFixed(2))
          : 0,
      overallPassRateExecuted:
        executedAll.length > 0 ? Number(((passedAll / executedAll.length) * 100).toFixed(2)) : 0,
      automaticMeanScoreExecuted: avgOrNull(autoExecuted.map((r) => r.score)),
      heuristicMeanScoreExecuted: avgOrNull(heurExecuted.map((r) => r.score)),
      rubricMeanScoreExecuted: avgOrNull(rubricExecuted.map((r) => r.score)),
      automaticPassRateExecuted: passRateOrNull(autoExecuted),
      heuristicPassRateExecuted: passRateOrNull(heurExecuted),
      rubricPassRateExecuted: passRateOrNull(rubricExecuted),
      scoreSummaryDisclaimer:
        'Blended aggregate score combines automatically verified invariants (key sealing, JSON contract, option counts, answer-key index alignment, grading arithmetic), heuristic checks (pattern matching, distractor parity, cross-domain intrusion heuristics, causal connective syntax without guaranteed factual/academic truth), and weighted rubrics. Consult separate layer scores rather than treating blended means as an objective intelligence proof.',
      verificationBreakdown,
    },
    features,
    categories,
    failureTaxonomy,
    weaknesses: deriveWeaknessesFromResults(sanitizedResults),
    results: sanitizedResults,
    executionLogs: params.executionLogs.map(sanitizeStringForReport),
  };
}

function formatQuestionEvidenceBlock(q: BieAuditedQuestionEvidence): string[] {
  const out: string[] = [];
  const header = `#### Q${q.number} [${q.type}] [${q.cognitiveBand || 'n/a'} | ${q.questionCategory || 'n/a'} | Topic: ${q.topicTag || 'n/a'}]`;
  out.push(header);
  out.push(`- **Stem**: ${q.question}`);
  if (q.type === 'objective' && q.options.length > 0) {
    q.options.forEach((opt, i) => {
      const letter = String.fromCharCode(65 + i);
      const marker = i === q.correctOptionIndex ? ' **(CORRECT)**' : '';
      out.push(`  - ${letter}. ${opt}${marker}`);
    });
  }
  out.push(`- **Expected Answer**: ${q.expectedAnswer ?? '(none)'}`);
  if (q.markingCriteria?.length) {
    out.push(`- **Marking Criteria**: ${q.markingCriteria.join(' | ')}`);
  }
  out.push(`- **Explanation**: ${q.explanation ?? '(none)'}`);
  const issueTags = [
    ...(q.stemIssues || []).map((s) => `stem:${s}`),
    ...(q.distractorIssues || []).map((d) => `distractor:${d}`),
    ...(q.explanationIssues || []).map((e) => `explanation:${e}`),
  ];
  if (issueTags.length > 0) {
    out.push(`- **Audit Flags**: \`${issueTags.join('`, `')}\``);
  } else {
    out.push(`- **Audit Flags**: None (passed stem, distractor & explanation checks)`);
  }
  out.push(``);
  return out;
}

export function renderBieMarkdownReport(report: BieRunReport): string {
  const { totals, configuration } = report;
  const lines: string[] = [
    `# Brainstine Intelligence Evaluation (BIE) — Evaluation Report`,
    ``,
    `## Run Metadata`,
    `- **Run ID**: \`${report.runId}\``,
    `- **Evaluator Version**: \`${report.evaluatorVersion || BIE_EVALUATOR_VERSION}\``,
    `- **Dataset Version**: \`${report.datasetVersion}\``,
    `- **Executed At**: ${report.executedAt}`,
    `- **Total Duration**: ${(report.totalDurationMs / 1000).toFixed(2)}s`,
    `- **Environment**: Node ${configuration.nodeVersion} (${configuration.platform})`,
    `- **Configured Credentials**: Gemini=${configuration.credentialsConfigured.gemini}, GroqKeys=[${configuration.credentialsConfigured.groqKey1},${configuration.credentialsConfigured.groqKey2},${configuration.credentialsConfigured.groqKey3}], Supabase=${configuration.credentialsConfigured.supabaseUrl && configuration.credentialsConfigured.supabaseAnonKey}`,
    `- **Observed AI Providers**: ${configuration.providersObserved.join(', ') || 'None'}`,
    ``,
    `## Executive Totals & Separated Verification Layers`,
    `> **Methodology Note**: ${totals.scoreSummaryDisclaimer || 'Separate automatic, heuristic, and rubric layers below should be read independently.'}`,
    ``,
    `- **Total Tests**: ${totals.totalTests} | **Passed**: ${totals.passed} | **Failed**: ${totals.failed} | **Blocked**: ${totals.blocked}`,
    `- **Executed Pass Rate (All Executed)**: ${totals.overallPassRateExecuted}% (${totals.passed}/${totals.passed + totals.failed})`,
    `- **Blended Executed Mean (Informational Only)**: ${totals.overallAverageScoreExecuted} / 100`,
    `- **Automatically Verified Layer**: Pass Rate=${totals.automaticPassRateExecuted ?? 'N/A'}% | Mean Score=${totals.automaticMeanScoreExecuted ?? 'N/A'} (count=${totals.verificationBreakdown.automatically_verified})`,
    `- **Heuristic-Based Layer**: Pass Rate=${totals.heuristicPassRateExecuted ?? 'N/A'}% | Mean Score=${totals.heuristicMeanScoreExecuted ?? 'N/A'} (count=${totals.verificationBreakdown.heuristic_based})`,
    `- **Rubric-Based Layer**: Pass Rate=${totals.rubricPassRateExecuted ?? 'N/A'}% | Mean Score=${totals.rubricMeanScoreExecuted ?? 'N/A'} (count=${totals.verificationBreakdown.rubric_based})`,
    `- **Human-Reviewed**: ${totals.verificationBreakdown.human_reviewed} | **Unverified (Blocked/Not Executed)**: ${totals.verificationBreakdown.unverified}`,
    ``,
    `### Evaluator Verification Boundary`,
    `- **Automatically Verified (` + '`[Auto]`' + `)**: Proves answer-key sealing (no leaked keys/answers/markingCriteria), format adherence (objective vs theory), question bounds, option-to-key index alignment, numeric/arithmetic grading consistency, and prohibition of banned strings.`,
    `- **Heuristic / Rubric (` + '`[Heuristic]`' + `, ` + '`[Rubric]`' + `)**: Checks required concept pattern coverage (` + '`allOfPatterns`' + ` / ` + '`anyOfPatterns`' + `), distractor length parity, cross-domain intrusion rules, and causal syntax (e.g., connectives without pseudo-causal tautology, distractor affirmation, or internal polarity contradiction). Heuristics catch structural/logical defects but cannot substitute for human academic review of domain truth.`,
    ``,
    `## Feature-Level Scores (Separated by Verification Kind)`,
    ``,
    `| Feature | Total | Passed | Failed | Blocked | Executed Pass Rate | Auto Score | Heuristic Score | Rubric Score | Blended Mean |`,
    `| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |`,
    ...report.features.map(
      (f) =>
        `| ${f.label} | ${f.total} | ${f.passed} | ${f.failed} | ${f.blocked} | ${f.passRateExecuted}% | ${f.automaticAverageScore ?? 'N/A'} | ${f.heuristicAverageScore ?? 'N/A'} | ${f.rubricAverageScore ?? 'N/A'} | ${f.averageScore} |`
    ),
    ``,
    `## Category-Level Breakdown`,
    ``,
    `| Feature | Category | Passed / Executed (Blocked) | Mean Score | Verification Layers |`,
    `| --- | --- | --- | ---: | --- |`,
    ...report.categories.map(
      (c) =>
        `| ${c.feature} | ${c.category} | ${c.passed}/${c.executedCount}${c.blocked > 0 ? ` (${c.blocked} blocked)` : ''} | ${c.averageScore} | auto=${c.verificationBreakdown.automatically_verified}, heuristic=${c.verificationBreakdown.heuristic_based ?? 0}, rubric=${c.verificationBreakdown.rubric_based}, unverified=${c.verificationBreakdown.unverified} |`
    ),
    ``,
    `## Failure Taxonomy Counts`,
    ``,
  ];

  const taxEntries = Object.entries(report.failureTaxonomy);
  if (taxEntries.length === 0) {
    lines.push(`- No executed test failures recorded in this run.`);
  } else {
    for (const [cat, count] of taxEntries.sort((a, b) => (b[1] || 0) - (a[1] || 0))) {
      lines.push(`- \`${cat}\`: ${count}`);
    }
  }

  lines.push(``, `## Evidence-Based Weaknesses & Blockers Identified`, ``);
  if (report.weaknesses.length === 0) {
    lines.push(`- None recorded.`);
  } else {
    for (const w of report.weaknesses) {
      lines.push(
        `### [${w.severity.toUpperCase()}] ${w.id} — ${w.title}`,
        `- **Feature**: \`${w.feature}\` | **Category**: \`${w.failureCategory}\``,
        `- **Affected Tests**: ${w.affectedTestIds.join(', ')}`,
        `- **Evidence**: ${w.evidenceSummary}`,
        ``
      );
    }
  }

  lines.push(`## Failed & Blocked Tests (Detailed Evidence)`, ``);
  const notable = report.results.filter((r) => r.status === 'failed' || r.status === 'blocked');
  if (notable.length === 0) {
    lines.push(`- None.`);
  } else {
    for (const r of notable) {
      const ls = r.layerScores;
      const layerText = ls
        ? `auto=${ls.automaticScore ?? 'n/a'}, heuristic=${ls.heuristicScore ?? 'n/a'}, rubric=${ls.rubricScore ?? 'n/a'}`
        : 'n/a';
      lines.push(
        `### ${r.testId} [${r.status.toUpperCase()}] — ${r.title}`,
        `- **Feature / Category**: \`${r.feature}\` / \`${r.category}\` | **Score**: ${r.score}/100 (${layerText}) | **Verification**: \`${r.verificationKind}\``,
        `- **Endpoint**: \`${r.trace.endpoint}\` (HTTP ${r.trace.httpStatus ?? 'N/A'}, Provider: \`${r.trace.provider ?? 'none'}\`)`,
        `- **Expected**: ${r.expectedSummary}`,
        r.blockedReason
          ? `- **Blocked Reason**: ${r.blockedReason}`
          : `- **Failure Category**: \`${r.failureCategory}\`\n- **Failure Explanation**: ${r.failureExplanation}`,
      );
      if (r.actualStructuredOutputs?.quiz) {
        const qo = r.actualStructuredOutputs.quiz;
        lines.push(
          `- **Structured Quiz Summary**: generated=${qo.generatedCount}/${qo.requestedCount}, format=${qo.requestedFormat}, distractorsClean=${qo.distractorPassCount}/${qo.generatedCount}, explanationsClean=${qo.explanationPassCount}/${qo.generatedCount}, insufficientNote=${qo.insufficientSourceNote ?? 'null'}`,
          ``
        );
        for (const q of qo.questions) {
          lines.push(...formatQuestionEvidenceBlock(q));
        }
      } else {
        lines.push(
          `- **Actual Output Preview**:`,
          `\`\`\``,
          r.actualOutputPreview || '(empty)',
          `\`\`\``,
          ``
        );
      }
    }
  }

  const quizResults = report.results.filter((r) => r.feature === 'quiz_maker' && r.actualStructuredOutputs?.quiz);
  if (quizResults.length > 0) {
    lines.push(`## Quiz & Exam Maker — Complete Structured Question Audit`, ``);
    for (const qr of quizResults) {
      const qo = qr.actualStructuredOutputs!.quiz!;
      lines.push(
        `### ${qr.testId} [${qr.status.toUpperCase()} | ${qr.score}/100 | ${qr.verificationKind}] — ${qr.title}`,
        `- **Requested / Generated**: ${qo.requestedCount} -> ${qo.generatedCount} | **Distractors Clean**: ${qo.distractorPassCount}/${qo.generatedCount} | **Explanations Clean**: ${qo.explanationPassCount}/${qo.generatedCount} | **Provider**: \`${qr.trace.provider || 'n/a'}\``,
        qo.insufficientSourceNote ? `- **Insufficient Source Note**: ${qo.insufficientSourceNote}` : `- **Insufficient Source Note**: None`,
        ``
      );
      for (const q of qo.questions) {
        lines.push(...formatQuestionEvidenceBlock(q));
      }
    }
  }

  lines.push(
    `## All Test Results Summary`,
    ``,
    `| ID | Feature | Category | Status | Score | Layers (A/H/R) | Verification | Provider | Duration |`,
    `| --- | --- | --- | --- | ---: | --- | --- | --- | ---: |`
  );
  for (const r of report.results) {
    const ls = r.layerScores;
    const layerCol = ls
      ? `${ls.automaticScore ?? '-'}/${ls.heuristicScore ?? '-'}/${ls.rubricScore ?? '-'}`
      : '-';
    lines.push(
      `| ${r.testId} | ${r.feature} | ${r.category} | ${r.status.toUpperCase()} | ${r.score} | ${layerCol} | ${r.verificationKind} | ${r.trace.provider || 'n/a'} | ${r.durationMs}ms |`
    );
  }

  return lines.join('\n');
}

export function writeBieReportsToDisk(
  report: BieRunReport,
  outputDir: string,
  options?: { reportName?: string }
): {
  latestJsonPath: string;
  latestMarkdownPath: string;
  archivedJsonPath: string;
} {
  fs.mkdirSync(outputDir, { recursive: true });
  const historyDir = path.join(outputDir, 'history');
  fs.mkdirSync(historyDir, { recursive: true });

  const safeName = (options?.reportName || 'latest-report-v2')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/\.json$|\.md$/i, '');

  const latestJsonPath = path.join(outputDir, `${safeName}.json`);
  const latestMarkdownPath = path.join(outputDir, `${safeName}.md`);
  const archivedJsonPath = path.join(historyDir, `${report.runId}.json`);

  // Hard safeguard: NEVER overwrite the immutable original v1 baseline report files
  const immutableJson = path.resolve(outputDir, 'baseline-report.json');
  const immutableMd = path.resolve(outputDir, 'baseline-report.md');
  if (
    (path.resolve(latestJsonPath) === immutableJson && fs.existsSync(immutableJson)) ||
    (path.resolve(latestMarkdownPath) === immutableMd && fs.existsSync(immutableMd))
  ) {
    throw new Error(
      'Refusing to overwrite immutable original baseline-report.json / baseline-report.md. Pass a distinct --report-name.'
    );
  }

  const jsonBody = JSON.stringify(report, null, 2);
  const mdBody = renderBieMarkdownReport(report);

  fs.writeFileSync(latestJsonPath, jsonBody, 'utf8');
  fs.writeFileSync(latestMarkdownPath, mdBody, 'utf8');
  fs.writeFileSync(archivedJsonPath, jsonBody, 'utf8');

  return { latestJsonPath, latestMarkdownPath, archivedJsonPath };
}
