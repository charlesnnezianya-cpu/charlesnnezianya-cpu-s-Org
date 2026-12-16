import fs from 'node:fs';
import path from 'node:path';
import type { BieBaselineComparison, BieFeatureId, BieRunReport } from './types.ts';

export function compareBieReports(
  baseline: BieRunReport,
  candidate: BieRunReport
): BieBaselineComparison {
  const features: BieFeatureId[] = ['chatbot', 'tutor', 'summarizer', 'quiz_maker'];
  const featureDeltas = features.map((f) => {
    const baseF = baseline.features.find((x) => x.feature === f);
    const candF = candidate.features.find((x) => x.feature === f);
    const bScore = baseF?.averageScore ?? 0;
    const cScore = candF?.averageScore ?? 0;
    return {
      feature: f,
      baselineScore: bScore,
      candidateScore: cScore,
      scoreDelta: Number((cScore - bScore).toFixed(2)),
      baselinePassed: baseF?.passed ?? 0,
      candidatePassed: candF?.passed ?? 0,
    };
  });

  const baseById = new Map(baseline.results.map((r) => [r.testId, r]));
  const newlyPassedTestIds: string[] = [];
  const regressedTestIds: string[] = [];
  const persistingFailureTestIds: string[] = [];

  for (const cand of candidate.results) {
    const prev = baseById.get(cand.testId);
    if (!prev) continue;
    if (prev.status === 'failed' && cand.status === 'passed') {
      newlyPassedTestIds.push(cand.testId);
    } else if (prev.status === 'passed' && cand.status === 'failed') {
      regressedTestIds.push(cand.testId);
    } else if (prev.status === 'failed' && cand.status === 'failed') {
      persistingFailureTestIds.push(cand.testId);
    }
  }

  return {
    baselineRunId: baseline.runId,
    candidateRunId: candidate.runId,
    datasetVersionMatch: baseline.datasetVersion === candidate.datasetVersion,
    overallScoreDelta: Number(
      (
        candidate.totals.overallAverageScoreExecuted -
        baseline.totals.overallAverageScoreExecuted
      ).toFixed(2)
    ),
    overallPassRateDelta: Number(
      (
        candidate.totals.overallPassRateExecuted -
        baseline.totals.overallPassRateExecuted
      ).toFixed(2)
    ),
    featureDeltas,
    newlyPassedTestIds,
    regressedTestIds,
    persistingFailureTestIds,
  };
}

export function formatComparisonMarkdown(diff: BieBaselineComparison): string {
  const lines: string[] = [
    `# Brainstine Intelligence Evaluation (BIE) — Comparison Report`,
    ``,
    `- **Baseline Run**: \`${diff.baselineRunId}\``,
    `- **Candidate Run**: \`${diff.candidateRunId}\``,
    `- **Dataset Match**: ${diff.datasetVersionMatch ? 'Yes' : 'No (dataset versions differ)'}`,
    `- **Overall Executed Score Delta**: ${diff.overallScoreDelta >= 0 ? '+' : ''}${diff.overallScoreDelta} pts`,
    `- **Overall Executed Pass Rate Delta**: ${diff.overallPassRateDelta >= 0 ? '+' : ''}${diff.overallPassRateDelta}%`,
    ``,
    `## Feature Score Deltas`,
    ``,
    `| Feature | Baseline Score | Candidate Score | Score Delta | Baseline Passed | Candidate Passed |`,
    `| --- | ---: | ---: | ---: | ---: | ---: |`,
    ...diff.featureDeltas.map(
      (fd) =>
        `| ${fd.feature} | ${fd.baselineScore} | ${fd.candidateScore} | ${fd.scoreDelta >= 0 ? '+' : ''}${fd.scoreDelta} | ${fd.baselinePassed} | ${fd.candidatePassed} |`
    ),
    ``,
    `- **Newly Passed (${diff.newlyPassedTestIds.length})**: ${diff.newlyPassedTestIds.join(', ') || 'None'}`,
    `- **Regressed (${diff.regressedTestIds.length})**: ${diff.regressedTestIds.join(', ') || 'None'}`,
    `- **Persisting Failures (${diff.persistingFailureTestIds.length})**: ${diff.persistingFailureTestIds.join(', ') || 'None'}`,
  ];
  return lines.join('\n');
}

// CLI entry: npx tsx bie/compareReports.ts <baseline.json> <candidate.json>
if (process.argv[1] && process.argv[1].endsWith('compareReports.ts')) {
  const [baseArg, candArg] = process.argv.slice(2);
  if (!baseArg || !candArg) {
    console.error('Usage: npx tsx bie/compareReports.ts <baseline-report.json> <candidate-report.json>');
    process.exit(1);
  }
  const baseReport = JSON.parse(fs.readFileSync(path.resolve(baseArg), 'utf8')) as BieRunReport;
  const candReport = JSON.parse(fs.readFileSync(path.resolve(candArg), 'utf8')) as BieRunReport;
  const comparison = compareBieReports(baseReport, candReport);
  console.log(formatComparisonMarkdown(comparison));
}
