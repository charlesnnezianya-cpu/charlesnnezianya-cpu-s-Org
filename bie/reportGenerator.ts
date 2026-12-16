import fs from 'node:fs';
import path from 'node:path';
import type {
  BieCategorySummary,
  BieFailureCategory,
  BieFeatureId,
  BieFeatureSummary,
  BieRunReport,
  BieTestResult,
  BieVerificationKind,
  BieWeaknessFinding,
} from './types.ts';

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

  // Group real observed failures by (feature, failureCategory)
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
        .map((i) => `${i.testId} (${i.title}): ${i.failureExplanation || 'Failed deterministic/rubric check'}`)
        .join(' | '),
      affectedTestIds: items.map((i) => i.testId),
      failureCategory: category,
    });
  }

  // Also flag observed environment/infrastructure blockers if any tests were blocked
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
      automaticAverageScore:
        autoItems.length > 0
          ? Number((autoItems.reduce((s, r) => s + r.score, 0) / autoItems.length).toFixed(2))
          : null,
      rubricAverageScore:
        rubricItems.length > 0
          ? Number((rubricItems.reduce((s, r) => s + r.score, 0) / rubricItems.length).toFixed(2))
          : null,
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

  return {
    runId: params.runId,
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

export function renderBieMarkdownReport(report: BieRunReport): string {
  const { totals, configuration } = report;
  const lines: string[] = [
    `# Brainstine Intelligence Evaluation (BIE) — Baseline Report`,
    ``,
    `## Run Metadata`,
    `- **Run ID**: \`${report.runId}\``,
    `- **Dataset Version**: \`${report.datasetVersion}\``,
    `- **Executed At**: ${report.executedAt}`,
    `- **Total Duration**: ${(report.totalDurationMs / 1000).toFixed(2)}s`,
    `- **Environment**: Node ${configuration.nodeVersion} (${configuration.platform})`,
    `- **Configured Credentials**: Gemini=${configuration.credentialsConfigured.gemini}, GroqKeys=[${configuration.credentialsConfigured.groqKey1},${configuration.credentialsConfigured.groqKey2},${configuration.credentialsConfigured.groqKey3}], Supabase=${configuration.credentialsConfigured.supabaseUrl && configuration.credentialsConfigured.supabaseAnonKey}`,
    `- **Observed AI Providers**: ${configuration.providersObserved.join(', ') || 'None'}`,
    ``,
    `## Executive Totals`,
    `- **Total Tests**: ${totals.totalTests}`,
    `- **Passed**: ${totals.passed}`,
    `- **Failed**: ${totals.failed}`,
    `- **Blocked**: ${totals.blocked}`,
    `- **Not Executed**: ${totals.notExecuted}`,
    `- **Executed Pass Rate**: ${totals.overallPassRateExecuted}% (${totals.passed}/${totals.passed + totals.failed})`,
    `- **Executed Mean Score**: ${totals.overallAverageScoreExecuted} / 100`,
    ``,
    `### Verification Breakdown`,
    `- **Automatically Verified**: ${totals.verificationBreakdown.automatically_verified}`,
    `- **Rubric-Based**: ${totals.verificationBreakdown.rubric_based}`,
    `- **Human-Reviewed**: ${totals.verificationBreakdown.human_reviewed}`,
    `- **Unverified (Blocked / Not Executed)**: ${totals.verificationBreakdown.unverified}`,
    ``,
    `## Feature-Level Baseline Scores`,
    ``,
    `| Feature | Total | Passed | Failed | Blocked | Executed Pass Rate | Mean Score | Auto Score | Rubric Score |`,
    `| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |`,
    ...report.features.map(
      (f) =>
        `| ${f.label} | ${f.total} | ${f.passed} | ${f.failed} | ${f.blocked} | ${f.passRateExecuted}% | ${f.averageScore} | ${f.automaticAverageScore ?? 'N/A'} | ${f.rubricAverageScore ?? 'N/A'} |`
    ),
    ``,
    `## Category-Level Breakdown`,
    ``,
    `| Feature | Category | Passed / Executed (Blocked) | Mean Score | Verification |`,
    `| --- | --- | --- | ---: | --- |`,
    ...report.categories.map(
      (c) =>
        `| ${c.feature} | ${c.category} | ${c.passed}/${c.executedCount}${c.blocked > 0 ? ` (${c.blocked} blocked)` : ''} | ${c.averageScore} | auto=${c.verificationBreakdown.automatically_verified}, rubric=${c.verificationBreakdown.rubric_based}, unverified=${c.verificationBreakdown.unverified} |`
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
      lines.push(
        `### ${r.testId} [${r.status.toUpperCase()}] — ${r.title}`,
        `- **Feature / Category**: \`${r.feature}\` / \`${r.category}\` | **Score**: ${r.score}/100 | **Verification**: \`${r.verificationKind}\``,
        `- **Endpoint**: \`${r.trace.endpoint}\` (HTTP ${r.trace.httpStatus ?? 'N/A'}, Provider: \`${r.trace.provider ?? 'none'}\`)`,
        `- **Expected**: ${r.expectedSummary}`,
        r.blockedReason
          ? `- **Blocked Reason**: ${r.blockedReason}`
          : `- **Failure Category**: \`${r.failureCategory}\`\n- **Failure Explanation**: ${r.failureExplanation}`,
        `- **Actual Output Preview**:`,
        `\`\`\``,
        r.actualOutputPreview || '(empty)',
        `\`\`\``,
        ``
      );
    }
  }

  lines.push(`## All Test Results Summary`, ``, `| ID | Feature | Category | Status | Score | Verification | Provider | Duration |`, `| --- | --- | --- | --- | ---: | --- | --- | ---: |`);
  for (const r of report.results) {
    lines.push(
      `| ${r.testId} | ${r.feature} | ${r.category} | ${r.status.toUpperCase()} | ${r.score} | ${r.verificationKind} | ${r.trace.provider || 'n/a'} | ${r.durationMs}ms |`
    );
  }

  return lines.join('\n');
}

export function writeBieReportsToDisk(report: BieRunReport, outputDir: string): {
  latestJsonPath: string;
  latestMarkdownPath: string;
  archivedJsonPath: string;
} {
  fs.mkdirSync(outputDir, { recursive: true });
  const historyDir = path.join(outputDir, 'history');
  fs.mkdirSync(historyDir, { recursive: true });

  const latestJsonPath = path.join(outputDir, 'baseline-report.json');
  const latestMarkdownPath = path.join(outputDir, 'baseline-report.md');
  const archivedJsonPath = path.join(historyDir, `${report.runId}.json`);

  const jsonBody = JSON.stringify(report, null, 2);
  const mdBody = renderBieMarkdownReport(report);

  fs.writeFileSync(latestJsonPath, jsonBody, 'utf8');
  fs.writeFileSync(latestMarkdownPath, mdBody, 'utf8');
  fs.writeFileSync(archivedJsonPath, jsonBody, 'utf8');

  return { latestJsonPath, latestMarkdownPath, archivedJsonPath };
}
