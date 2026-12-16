# Brainstine Intelligence Evaluation (BIE)

`bie/` is a standalone, reproducible evaluation suite measuring Brainstine's actual intelligence across its four core features without modifying production intelligence code:

1. **Chatbot** (`/api/ai/chat`) — 17 tests (`CB-01`..`CB-17`)
2. **AI Tutor** (`/api/ai/tutor`) — 11 tests (`TU-01`..`TU-11`)
3. **AI Summarizer** (`/api/materials/extract` & `/api/summaries/extractive`) — 12 tests (`SU-01`..`SU-12`)
4. **Quiz & Exam Maker** (`/api/quizzes/generate`, `/api/quizzes/sessions/start`, `/api/quizzes/answer`, `/api/quizzes/grade`) — 12 tests (`QZ-01`..`QZ-12`)

## Architecture & Files

- `bie/types.ts` — Shared TypeScript schemas for datasets, verification modes (`automatically_verified`, `rubric_based`, `human_reviewed`, `unverified`), failure taxonomy, reports, and baseline comparisons.
- `bie/dataset.v1.ts` — Versioned evaluation dataset (`bie-dataset-v1.0.0`, 52 tests across real academic scenarios and multi-chapter/vision/pipeline tasks).
- `bie/scoring.ts` — Deterministic assertions (numeric extraction, prose completeness, concept/polarity matching, distractor & answer-key integrity, copy-overlap & duplicate-stem metrics), explicit tutor/explanation rubrics, and evidence-based failure classifier.
- `bie/runBieEvaluation.ts` — Live evaluation runner that boots `createApiApp()` locally, checks credentials cleanly (blocking tests whose required services are unconfigured instead of mocking), executes HTTP endpoints end-to-end, and writes reports.
- `bie/reportGenerator.ts` — Secret-sanitized JSON & Markdown report generator writing `bie/reports/baseline-report.json`, `bie/reports/baseline-report.md`, and timestamped history snapshots under `bie/reports/history/`.
- `bie/compareReports.ts` — Before/after baseline comparison utility (`npx tsx bie/compareReports.ts <baseline.json> <candidate.json>`).

## Commands

Run the full live evaluation:
```bash
npm run eval:bie
```

Filter to a single feature or specific test IDs during targeted inspection:
```bash
npx tsx bie/runBieEvaluation.ts --feature=summarizer
npx tsx bie/runBieEvaluation.ts --ids=CB-01,SU-08,QZ-11
```

Compare two saved JSON reports:
```bash
npx tsx bie/compareReports.ts bie/reports/history/<baseline>.json bie/reports/baseline-report.json
```
