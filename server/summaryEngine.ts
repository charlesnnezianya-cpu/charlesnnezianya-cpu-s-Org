import {
  analyzeDocumentIntelligence,
  buildSectionClusterHeading,
  contentTokens,
  isRedundantAgainstPool,
  normalizedFingerprint,
  normalizeText,
  stripBoilerplatePrefix,
  tokenSimilarity,
  type AnalyzedUnit,
  type DocumentIntelligenceProfile,
  type ExtractedDefinition,
} from './documentEngine.ts';
import {
  buildPlainLanguageExplanation,
  composeDocumentOverview,
  composeFinalRecap,
  computeRenderedSummaryWordCount,
  condenseAcademicSentence,
  fuseRelatedUnits,
  reconstructKnowledgeHierarchy,
  selectDistributedSections,
  simplifyAcademicLanguage,
  synthesizeAcademicParagraphs,
  type KnowledgeTopicNode,
} from './condensationEngine.ts';
import { formatScientificText, stripUnsupportedDisplaySymbols } from '../src/lib/scientificFormatter.ts';
import {
  sanitizeStructuredSummary,
  stripSourceFilenameFromTitle,
  stripSummarySourceAndPageRefs,
} from '../src/lib/summarySanitizer.ts';
import { evaluateVisualLearningNeeds } from '../src/lib/visualLearningEngine.ts';
import { HybridVisualEngine } from './universalVisualEngine.ts';
import { executeHybridSummaryGeneration } from './hybridIntelligenceEngine.ts';
import type {
  ClassificationGroup,
  ClassificationTypeEntry,
  ComparisonTable,
  DefinitionTerm,
  DifficultConceptExplanation,
  DistinctionItem,
  FormulaOrFramework,
  MainConceptSection,
  ProcessMechanismGroup,
  RelevantExample,
  StructuredCharacteristicItem,
  StructuredSummary,
  SummaryLevel,
  SummaryValidationReport,
  SummaryVisualAid,
} from '../src/types/brainstine.ts';

export const MISSING_TYPE_EXPLANATION =
  'Named in the source document without a separate detailed explanation.';

export function isMissingTypeExplanation(text?: string | null): boolean {
  if (!text) return true;
  return /without a separate detailed explanation/i.test(text);
}

function sanitizeSummaryText(text: string): string {
  const cleanedSymbols = stripUnsupportedDisplaySymbols(text);
  if (!cleanedSymbols) return '';
  return stripSummarySourceAndPageRefs(cleanedSymbols);
}

export function buildDocumentSummaryMarkdown(
  summary: Omit<StructuredSummary, 'markdown'>
): string {
  const levelLabel =
    summary.summaryLevel === 'short'
      ? 'Short Summary'
      : summary.summaryLevel === 'simple'
        ? 'Simple Summary'
        : summary.summaryLevel === 'detailed'
          ? 'Detailed Summary'
          : 'Comprehensive Study Notes';

  const cleanTitle = stripSourceFilenameFromTitle(summary.title);
  const lines: string[] = [
    `# ${cleanTitle}`,
    `**Subject:** ${summary.subjectArea} | **Format:** ${levelLabel} | **Length:** ${summary.wordCount.toLocaleString()} words`,
    '',
  ];

  if (summary.sourceNotice) {
    lines.push(`> ${summary.sourceNotice}`);
    lines.push('');
  }

  // A. Topic Overview
  if (summary.topicOverview) {
    lines.push('## Topic Overview', summary.topicOverview, '');
  }

  // B. Main Concepts (Natural academic essay prose under headings & subheadings)
  if (summary.mainConcepts.length > 0) {
    lines.push('## Main Concepts');
    for (const item of summary.mainConcepts) {
      lines.push(`### ${item.heading}`);
      for (const para of item.sourcePoints) {
        if (para.trim()) lines.push(para.trim(), '');
      }
      if (item.aiClarification && item.aiClarification.trim()) {
        lines.push(item.aiClarification.trim(), '');
      }
      if (item.subsections && item.subsections.length > 0) {
        for (const sub of item.subsections) {
          lines.push(`#### ${sub.heading}`);
          for (const subPara of sub.points) {
            if (subPara.trim()) lines.push(subPara.trim(), '');
          }
          if (sub.nestedSubsections && sub.nestedSubsections.length > 0) {
            for (const nest of sub.nestedSubsections) {
              lines.push(`##### ${nest.heading}`);
              for (const nestPara of nest.points) {
                if (nestPara.trim()) lines.push(nestPara.trim(), '');
              }
            }
          }
        }
      }
      if (item.examples && item.examples.length > 0) {
        lines.push('**Examples:**');
        for (const ex of item.examples) {
          lines.push(`- ${ex}`);
        }
        lines.push('');
      }
    }
  }

  // C. Definitions
  if (summary.importantDefinitions.length > 0) {
    lines.push('## Definitions');
    for (const def of summary.importantDefinitions) {
      lines.push(`- **${def.term}** — ${def.definition}`);
    }
    lines.push('');
  }

  // D. Classifications and Types
  if (summary.classificationsAndTypes && summary.classificationsAndTypes.length > 0) {
    lines.push('## Classifications and Types');
    for (const cls of summary.classificationsAndTypes) {
      lines.push(`### ${cls.topic}`);
      lines.push(cls.overviewStatement);
      cls.types.forEach((t, idx) => {
        lines.push(`${idx + 1}. **${t.name}:** ${t.explanation}`);
        if (t.characteristics && t.characteristics.length > 0) {
          for (const ch of t.characteristics) {
            lines.push(`   - Characteristic: ${ch}`);
          }
        }
        if (t.examples && t.examples.length > 0) {
          for (const ex of t.examples) {
            lines.push(`   - Example: ${ex}`);
          }
        }
      });
      if (cls.comparisonNote) {
        lines.push(`- **Comparison:** ${cls.comparisonNote}`);
      }
      lines.push('');
    }
  }

  // E. Characteristics, Advantages/Disadvantages, Processes, and Formulas
  if (
    summary.characteristicsAndExplanations &&
    summary.characteristicsAndExplanations.length > 0
  ) {
    lines.push('## Characteristics and Explanations');
    for (const grp of summary.characteristicsAndExplanations) {
      if (
        summary.characteristicsAndExplanations.length > 1 ||
        /advantages|disadvantages|limitations/i.test(grp.topic)
      ) {
        lines.push(`### ${grp.topic}`);
      }
      if (grp.points.length > 0) {
        const hasAdvDisPoints = grp.points.some((pt) =>
          /^(?:Advantages?|Disadvantages?|Limitations?)\s*:/i.test(pt)
        );
        if (hasAdvDisPoints) {
          for (const pt of grp.points) {
            lines.push(`- ${pt}`);
          }
          lines.push('');
        } else {
          lines.push(grp.points.join(' '), '');
        }
      }
    }
  }

  if (summary.processesAndMechanisms && summary.processesAndMechanisms.length > 0) {
    lines.push('## Processes & Mechanisms');
    for (const proc of summary.processesAndMechanisms) {
      lines.push(`### ${proc.heading}`);
      proc.steps.forEach((step, idx) => {
        lines.push(`${idx + 1}. ${step}`);
      });
      lines.push('');
    }
  }

  if (summary.formulasOrFrameworks.length > 0) {
    lines.push('## Formulas & Equations');
    for (const f of summary.formulasOrFrameworks) {
      const exprFp = normalizedFingerprint(f.expressionOrStructure);
      const usageFp = normalizedFingerprint(f.usage);
      const sameAsHeader =
        !f.usage ||
        usageFp === normalizedFingerprint(`${f.name} ${f.expressionOrStructure}`) ||
        usageFp === normalizedFingerprint(f.name) ||
        usageFp === exprFp ||
        (exprFp.length >= 16 && usageFp.includes(exprFp));
      lines.push(
        sameAsHeader
          ? `- **${f.name}:** ${f.expressionOrStructure}`
          : `- **${f.name}:** ${f.expressionOrStructure} — ${f.usage}`
      );
      if (f.variables && f.variables.length > 0) {
        lines.push(
          `  - Variables: ${f.variables.map((v) => `${v.symbol} = ${v.meaning}`).join('; ')}`
        );
      }
    }
    lines.push('');
  }

  if (summary.importantFacts.length > 0) {
    lines.push('## Additional Key Details');
    lines.push(summary.importantFacts.join(' '), '');
  }

  // F. Examples
  if (summary.relevantExamples.length > 0) {
    lines.push('## Examples');
    for (const ex of summary.relevantExamples) {
      lines.push(`- **${ex.title}:** ${ex.example}`);
    }
    lines.push('');
  }

  // G. Comparisons
  if (summary.comparisonTables && summary.comparisonTables.length > 0) {
    lines.push('## Comparisons');
    for (const table of summary.comparisonTables) {
      lines.push(`### ${table.title}`);
      lines.push(`| ${table.criterionHeader || 'Criterion'} | ${table.headers.join(' | ')} |`);
      lines.push(`| --- | ${table.headers.map(() => '---').join(' | ')} |`);
      for (const row of table.rows) {
        lines.push(`| ${row.criterion} | ${row.values.join(' | ')} |`);
      }
      lines.push('');
    }
  }

  if (summary.importantDistinctions && summary.importantDistinctions.length > 0) {
    if (!summary.comparisonTables || summary.comparisonTables.length === 0) {
      lines.push('## Comparisons');
    } else {
      lines.push('### Key Distinctions');
    }
    for (const dist of summary.importantDistinctions) {
      lines.push(`- **${dist.pairTitle}:** ${dist.comparison}`);
    }
    lines.push('');
  }

  if (summary.difficultConceptExplanations.length > 0) {
    lines.push('## Concept Clarifications');
    for (const item of summary.difficultConceptExplanations) {
      lines.push(`- **${item.concept}:** ${item.sourceContext}`);
      if (item.plainExplanation) {
        lines.push(`  - Clarification: ${item.plainExplanation}`);
      }
    }
    lines.push('');
  }

  if (summary.keyTerminology.length > 0) {
    lines.push('## Key Terminology');
    lines.push(summary.keyTerminology.join(' · '));
    lines.push('');
  }

  if (summary.revisionNotes.length > 0) {
    lines.push('## Cause & Formula Checks');
    for (const note of summary.revisionNotes) {
      lines.push(`- ${note}`);
    }
    lines.push('');
  }

  // H. Key Takeaways
  if (summary.keyTakeaways.length > 0) {
    lines.push('## Key Takeaways');
    for (const kt of summary.keyTakeaways) {
      lines.push(`- ${kt}`);
    }
    lines.push('');
  }

  // I. Final Recap
  if (summary.finalRecap && summary.finalRecap.length > 0) {
    lines.push('## Final Recap');
    for (const recap of summary.finalRecap) {
      if (recap.trim()) lines.push(recap.trim(), '');
    }
  }

  return stripSummarySourceAndPageRefs(lines.join('\n').trim());
}

function buildDeterministicComparisonTables(
  profile: DocumentIntelligenceProfile,
  classificationsAndTypes: ClassificationGroup[],
  maxTables: number
): ComparisonTable[] {
  if (maxTables <= 0) return [];
  const tables: ComparisonTable[] = [];

  const cleanCell = (val: string) => formatScientificText(sanitizeSummaryText(val));

  // 0. Preserve extracted Markdown / TSV / Columnar source tables first
  for (const srcTable of profile.tables) {
    if (tables.length >= maxTables) break;
    if (srcTable.headers.length < 2 || srcTable.rows.length < 1) continue;
    const colHeaders = srcTable.headers.slice(1).map(cleanCell).filter(Boolean);
    if (colHeaders.length === 0) continue;

    const rows = srcTable.rows
      .map((r) => {
        const crit = cleanCell(r[0] || '');
        const vals = colHeaders.map((_, idx) => cleanCell(r[idx + 1] || '—') || '—');
        return { criterion: crit || 'Item', values: vals };
      })
      .filter((r) => r.criterion.length > 0 && r.values.some((v) => v !== '—'));

    if (rows.length >= 1) {
      const col0Header = cleanCell(srcTable.headers[0]);
      const baseTitle = cleanCell(srcTable.title) || 'Structured Comparison';
      const fullTitle =
        col0Header && !baseTitle.toLowerCase().includes(col0Header.toLowerCase()) && /^(?:Structured|Tabular)/i.test(baseTitle)
          ? `${baseTitle} (${col0Header})`
          : baseTitle;
      tables.push({
        title: fullTitle,
        ...(col0Header && !/^criterion$/i.test(col0Header) ? { criterionHeader: col0Header } : {}),
        headers: colHeaders,
        rows,
        ...(col0Header && !/^criterion$/i.test(col0Header) ? { caption: `Grouped by ${col0Header}` } : {}),
      });
    }
  }

  // 1. Pairwise distinctions tables from grounded contrast statements (all distinct entity pairs up to maxTables)
  const paired = profile.distinctions.filter((d) => d.subjectA && d.subjectB);
  const seenPairKeys = new Set<string>();
  for (const primary of paired) {
    if (tables.length >= maxTables) break;
    if (!primary.subjectA || !primary.subjectB) continue;
    const pairKey = [primary.subjectA.toLowerCase(), primary.subjectB.toLowerCase()].sort().join('|');
    if (seenPairKeys.has(pairKey)) continue;
    seenPairKeys.add(pairKey);

    const rows = paired
      .filter(
        (d) =>
          (d.subjectA === primary.subjectA && d.subjectB === primary.subjectB) ||
          (d.subjectA === primary.subjectB && d.subjectB === primary.subjectA)
      )
      .slice(0, 6)
      .map((d, idx) => {
        const comp = cleanCell(d.comparison);
        const whereasSplit = comp.split(/\bwhereas\b|\bin contrast,?\b|\bunlike\b|\bwhile\b|\brather than\b|\bdiffers from\b/i);
        if (whereasSplit.length < 2) return null;
        const valA = cleanCell(whereasSplit[0].replace(/^(?:unlike|while)\s+[^,]+,\s*/i, ''));
        const valB = cleanCell(whereasSplit.slice(1).join('; '));
        if (!valA || !valB) return null;
        return {
          criterion: cleanCell(d.sectionHeading || `Aspect ${idx + 1}`),
          values: [valA, valB],
        };
      })
      .filter((row): row is { criterion: string; values: [string, string] } => Boolean(row));

    if (rows.length >= 2) {
      tables.push({
        title: cleanCell(`${primary.subjectA} vs. ${primary.subjectB}`),
        criterionHeader: 'Aspect',
        headers: [cleanCell(primary.subjectA), cleanCell(primary.subjectB)],
        rows,
      });
    }
  }

  // 2. Side-by-side comparison across types within a classification when grounded details exist
  for (const cls of classificationsAndTypes) {
    if (tables.length >= maxTables) break;
    if (cls.types.length < 2 || cls.types.length > 5) continue;

    // Avoid duplicating a pairwise table covering the exact same pair
    const typeNamesLower = cls.types.map((t) => t.name.toLowerCase());
    const alreadyCovered = tables.some((t) =>
      t.headers.every((h) =>
        typeNamesLower.some((n) => n.includes(h.toLowerCase()) || h.toLowerCase().includes(n))
      )
    );
    if (alreadyCovered) continue;

    const rows: ComparisonTable['rows'] = [];
    const explainedCount = cls.types.filter(
      (t) => t.explanation && !isMissingTypeExplanation(t.explanation)
    ).length;

    if (explainedCount >= 2) {
      rows.push({
        criterion: 'Core Description',
        values: cls.types.map((t) =>
          isMissingTypeExplanation(t.explanation)
            ? 'Not separately detailed in the material'
            : cleanCell(t.explanation)
        ),
      });
    }

    const withChars = cls.types.filter((t) => t.characteristics && t.characteristics.length > 0).length;
    if (withChars >= 2) {
      rows.push({
        criterion: 'Characteristics',
        values: cls.types.map((t) =>
          t.characteristics && t.characteristics.length > 0
            ? cleanCell(t.characteristics.slice(0, 2).join('; '))
            : '—'
        ),
      });
    }

    const withExamples = cls.types.filter((t) => t.examples && t.examples.length > 0).length;
    if (withExamples >= 2) {
      rows.push({
        criterion: 'Examples',
        values: cls.types.map((t) =>
          t.examples && t.examples.length > 0 ? cleanCell(t.examples[0]) : '—'
        ),
      });
    }

    // Only emit a classification comparison table when it adds multi-attribute comparison beyond repeating Core Description
    if (rows.length >= 2) {
      tables.push({
        title: cleanCell(`Comparison of ${cls.topic}`),
        headers: cls.types.map((t) => cleanCell(t.name)),
        rows,
      });
    }
  }

  return tables.slice(0, maxTables);
}

function buildSectionPointsAndSubsections(
  selectedUnits: AnalyzedUnit[],
  summaryLevel: SummaryLevel,
  definitions: ExtractedDefinition[],
  maxPoints: number,
  sanitizeProseFn: (s: string) => string,
  sanitizeLabelFn: (s: string) => string,
  topicNode?: KnowledgeTopicNode
): {
  sourcePoints: string[];
  subsections: Array<{
    heading: string;
    points: string[];
    nestedSubsections?: Array<{ heading: string; points: string[] }>;
  }>;
} {
  const ordered = [...selectedUnits].sort((a, b) => a.orderIndex - b.orderIndex);
  const hasExplicitSubheadings =
    ordered.some((u) => Boolean(u.subheading)) ||
    Boolean(topicNode?.subtopics.some((s) => s.isExplicit && Boolean(s.heading)));

  // If topicNode derived clean internal subtopics for sprawling un-subheaded sections (>= 8 units), use them across all levels
  if (
    !hasExplicitSubheadings &&
    topicNode &&
    topicNode.subtopics.length >= 2 &&
    topicNode.subtopics.some((s) => !s.isExplicit && s.heading) &&
    ordered.length >= 8
  ) {
    const selectedSet = new Set(ordered.map((u) => u.fingerprint));
    const subSentenceCap = summaryLevel === 'comprehensive' ? 5 : summaryLevel === 'detailed' ? 3 : 2;
    const subParaCap = summaryLevel === 'comprehensive' ? 2 : 1;
    const subsections = topicNode.subtopics
      .map((sub) => {
        const subUnits = sub.units.filter((u) => selectedSet.has(u.fingerprint));
        if (subUnits.length === 0) return null;
        return {
          heading: sanitizeLabelFn(sub.heading),
          points: synthesizeAcademicParagraphs(subUnits, summaryLevel, {
            maxSentences: subSentenceCap,
            maxParagraphs: subParaCap,
            definitions,
            sanitizeFn: sanitizeProseFn,
          }),
        };
      })
      .filter(
        (sub): sub is { heading: string; points: string[] } =>
          Boolean(sub && sub.heading && sub.points.length > 0)
      );

    if (subsections.length >= 2) {
      if (summaryLevel === 'short') {
        const compactLead = synthesizeAcademicParagraphs(ordered, 'short', {
          maxSentences: 2,
          maxParagraphs: 1,
          definitions,
          sanitizeFn: sanitizeProseFn,
        });
        return {
          sourcePoints: compactLead,
          subsections: [],
        };
      }
      const firstLead = subsections[0]?.points[0];
      return {
        sourcePoints: firstLead ? [firstLead] : [],
        subsections: subsections
          .map((sub, idx) => (idx === 0 ? { ...sub, points: sub.points.slice(1) } : sub))
          .filter((sub) => sub.points.length > 0),
      };
    }
  }

  if (!hasExplicitSubheadings) {
    const paragraphs = synthesizeAcademicParagraphs(ordered, summaryLevel, {
      maxSentences: summaryLevel === 'short' ? 1 : maxPoints,
      maxParagraphs: summaryLevel === 'short' ? 1 : summaryLevel === 'comprehensive' ? 4 : 2,
      definitions,
      sanitizeFn: sanitizeProseFn,
    });
    return {
      sourcePoints: paragraphs,
      subsections: [],
    };
  }

  const topUnits: AnalyzedUnit[] = [];
  const subMap = new Map<string, AnalyzedUnit[]>();
  for (const u of ordered) {
    if (u.subheading) {
      const arr = subMap.get(u.subheading) || [];
      arr.push(u);
      subMap.set(u.subheading, arr);
    } else {
      topUnits.push(u);
    }
  }

  // Ensure explicit hierarchical subtopics (Depth 2 & Depth 3) from topicNode aren't starved out across all summary levels
  if (topicNode) {
    for (const sub of topicNode.subtopics) {
      if (!sub.isExplicit || !sub.heading || sub.units.length === 0) continue;
      if (!subMap.has(sub.heading)) {
        const topSubUnits = [...sub.units]
          .sort((a, b) => b.score - a.score)
          .slice(0, summaryLevel === 'comprehensive' ? 5 : summaryLevel === 'detailed' ? 3 : 2)
          .sort((a, b) => a.orderIndex - b.orderIndex);
        subMap.set(sub.heading, topSubUnits);
      }
      if (sub.subtopics && sub.subtopics.length > 0) {
        const existingSubUnits = subMap.get(sub.heading) || [];
        const existingNestedSet = new Set(
          existingSubUnits
            .map((u) => u.subSubheading?.toLowerCase())
            .filter((h): h is string => Boolean(h))
        );
        for (const nested of sub.subtopics) {
          if (!nested.isExplicit || !nested.heading || nested.units.length === 0) continue;
          if (!existingNestedSet.has(nested.heading.toLowerCase())) {
            const topNestedUnits = [...nested.units]
              .sort((a, b) => b.score - a.score)
              .slice(0, summaryLevel === 'comprehensive' ? 3 : summaryLevel === 'detailed' ? 2 : 1)
              .sort((a, b) => a.orderIndex - b.orderIndex);
            existingSubUnits.push(...topNestedUnits);
            existingNestedSet.add(nested.heading.toLowerCase());
          }
        }
        subMap.set(sub.heading, existingSubUnits);
      }
    }
  }

  const topPoints = synthesizeAcademicParagraphs(topUnits, summaryLevel, {
    maxSentences: summaryLevel === 'short' ? 1 : Math.max(1, maxPoints),
    maxParagraphs: summaryLevel === 'short' ? 1 : summaryLevel === 'comprehensive' ? 3 : 2,
    definitions,
    sanitizeFn: sanitizeProseFn,
  });

  if (summaryLevel === 'short') {
    const shortPool = topPoints.length > 0
      ? topPoints
      : synthesizeAcademicParagraphs(ordered, 'short', {
          maxSentences: 1,
          maxParagraphs: 1,
          definitions,
          sanitizeFn: sanitizeProseFn,
        });
    return {
      sourcePoints: shortPool.slice(0, 1),
      subsections: [],
    };
  }

  const subLimitPerGroup = summaryLevel === 'detailed' ? 3 : 6;
  const subParaLimit = summaryLevel === 'detailed' ? 1 : 2;
  const nestedLimit = summaryLevel === 'detailed' ? 2 : 4;

  const subsections = Array.from(subMap.entries())
    .map(([heading, units]) => {
      const hasDepth3 = units.some((u) => Boolean(u.subSubheading));
      if (!hasDepth3) {
        const points = synthesizeAcademicParagraphs(units, summaryLevel, {
          maxSentences: subLimitPerGroup,
          maxParagraphs: subParaLimit,
          definitions,
          sanitizeFn: sanitizeProseFn,
        });
        return {
          heading: sanitizeLabelFn(heading),
          points,
        };
      }

      const directUnits = units.filter((u) => !u.subSubheading);
      const nestedMap = new Map<string, AnalyzedUnit[]>();
      for (const u of units) {
        if (!u.subSubheading) continue;
        const arr = nestedMap.get(u.subSubheading) || [];
        arr.push(u);
        nestedMap.set(u.subSubheading, arr);
      }

      const points = synthesizeAcademicParagraphs(directUnits, summaryLevel, {
        maxSentences: subLimitPerGroup,
        maxParagraphs: subParaLimit,
        definitions,
        sanitizeFn: sanitizeProseFn,
      });

      const nestedSubsections = Array.from(nestedMap.entries())
        .map(([nestedHeading, nestedUnits]) => ({
          heading: sanitizeLabelFn(nestedHeading),
          points: synthesizeAcademicParagraphs(nestedUnits, summaryLevel, {
            maxSentences: nestedLimit,
            maxParagraphs: summaryLevel === 'comprehensive' ? 2 : 1,
            definitions,
            sanitizeFn: sanitizeProseFn,
          }),
        }))
        .filter((nest) => nest.heading && nest.points.length > 0);

      return {
        heading: sanitizeLabelFn(heading),
        points,
        ...(nestedSubsections.length > 0 ? { nestedSubsections } : {}),
      };
    })
    .filter(
      (sub) =>
        sub.heading &&
        (sub.points.length > 0 || (sub.nestedSubsections?.length ?? 0) > 0)
    );

  return {
    sourcePoints: topPoints,
    subsections,
  };
}

/**
 * Generates an intelligent, deterministic, document-only structured summary without generative AI APIs,
 * powered directly by the shared Document Intelligence Engine in /server/documentEngine.ts.
 */
export function generateExtractiveSummary(
  title: string,
  subjectArea: string,
  extractedText: string,
  summaryLevel: SummaryLevel = 'detailed'
): Omit<StructuredSummary, 'id' | 'userId' | 'materialId' | 'createdAt' | 'updatedAt'> {
  const normalized = normalizeText(extractedText);
  const alphaWordCount = (normalized.match(/[a-zA-Z]{2,}/g) || []).length;

  if (!normalized || normalized.length < 20 || alphaWordCount < 3) {
    const safeTitle = stripSourceFilenameFromTitle(
      stripUnsupportedDisplaySymbols(title) || 'Document Summary'
    );
    return {
      title: safeTitle,
      subjectArea: subjectArea || 'General Studies',
      summaryLevel,
      topicOverview:
        'The provided material contains insufficient text to generate a summary.',
      sourceNotice:
        'Provide readable study notes or paste at least a few complete sentences to generate structured notes.',
      mainConcepts: [],
      importantDefinitions: [],
      classificationsAndTypes: [],
      characteristicsAndExplanations: [],
      keyTerminology: [],
      difficultConceptExplanations: [],
      importantFacts: [],
      relevantExamples: [],
      formulasOrFrameworks: [],
      processesAndMechanisms: [],
      importantDistinctions: [],
      finalRecap: [],
      comparisonTables: [],
      visualDiagrams: [],
      visualAids: [],
      revisionNotes: [],
      keyTakeaways: [],
      wordCount: 0,
      chunkCount: 0,
      generatedAt: new Date().toISOString(),
      generationMode: 'extractive',
      markdown: `# ${safeTitle}\n\n*Insufficient readable text available for summarization.*`,
    };
  }

  const profile = analyzeDocumentIntelligence(extractedText, {
    title: (title || '').trim(),
    subjectArea,
  });
  const resolvedTitle = stripSourceFilenameFromTitle(
    stripUnsupportedDisplaySymbols((profile.title || title || 'Document Summary').trim())
  );

  // Explicit Hierarchical Knowledge Reconstruction BEFORE note prose generation
  const hierarchy = reconstructKnowledgeHierarchy(profile);

  const dedupedUnits = profile.units;

  const sanitizeLabel = (text: string) =>
    formatScientificText(sanitizeSummaryText(text)).replace(/[.]+$/, '').trim();

  const sanitizeOut = (text: string) => {
    const base = formatScientificText(sanitizeSummaryText(text));
    if (summaryLevel === 'simple') {
      return simplifyAcademicLanguage(base, profile.definitions);
    }
    return summaryLevel === 'short'
      ? simplifyAcademicLanguage(base, profile.definitions)
      : base;
  };

  const condenseAndSanitize = (
    text: string,
    opts?: { preserveContrast?: boolean; preserveFormula?: boolean }
  ) => sanitizeOut(condenseAcademicSentence(text, summaryLevel, opts));

  const totalSections = Math.max(1, hierarchy.topics.length || profile.sections.length);
  const isLargeDoc = profile.units.length >= 28;
  const isVeryLargeDoc = profile.units.length >= 50;

  const isShort = summaryLevel === 'short';
  const isSimple = summaryLevel === 'simple';
  const isComprehensive = summaryLevel === 'comprehensive';

  // Complexity-adaptive capacities: scale with real substantive source elements instead of arbitrary rigid caps
  const limits = isShort
    ? {
        overview: 1,
        concepts: Math.min(totalSections, 4),
        pointsPerConcept: 1,
        defs: Math.min(2, profile.definitions.length),
        clsGroups: Math.min(1, profile.classifications.length),
        charsPerType: 0,
        exPerType: 0,
        charTopics: 0,
        charPoints: 0,
        procGroups: profile.processes.length > 0 ? 1 : 0,
        procSteps: 2,
        formulas: Math.min(1, profile.formulas.length),
        facts: 0,
        examples: 0,
        distinctions: 0,
        terms: Math.min(4, profile.keyTerminology.length),
        difficult: 0,
        tables: 0,
        revision: 0,
        takeaways: 2,
      }
    : isSimple
      ? {
          // Simple mode: accessible student-friendly language covering all key topics, full ordered steps, core pros/cons & tables cleanly
          overview: 1,
          concepts: totalSections,
          pointsPerConcept: 1,
          defs: Math.min(profile.definitions.length, isLargeDoc ? 10 : 6),
          clsGroups: profile.classifications.length,
          charsPerType: 1,
          exPerType: 1,
          charTopics: Math.max(4, totalSections + 2),
          charPoints: 4,
          procGroups: profile.processes.length,
          procSteps: 28,
          formulas: profile.formulas.length,
          facts: isLargeDoc ? 2 : 1,
          examples: Math.min(Math.max(4, Math.ceil(totalSections * 0.5)), profile.examples.length),
          distinctions: Math.min(6, profile.distinctions.length),
          terms: Math.min(8, profile.keyTerminology.length),
          difficult: Math.min(2, profile.difficultConcepts.length),
          tables: profile.tables.length > 0 ? profile.tables.length + 2 : 0,
          revision: Math.min(2, profile.sectionRelationships.length + hierarchy.causalChains.length),
          takeaways: Math.min(3, Math.max(2, Math.ceil(totalSections / 3))),
        }
      : isComprehensive
        ? {
            overview: 3,
            concepts: totalSections,
            pointsPerConcept: isVeryLargeDoc ? 8 : 6,
            defs: profile.definitions.length,
            clsGroups: profile.classifications.length,
            charsPerType: 6,
            exPerType: 4,
            charTopics: Math.max(12, totalSections + 6),
            charPoints: 8,
            procGroups: profile.processes.length,
            procSteps: 36,
            formulas: profile.formulas.length,
            facts: isVeryLargeDoc ? 8 : isLargeDoc ? 5 : 4,
            examples: profile.examples.length,
            distinctions: profile.distinctions.length,
            terms: Math.max(12, Math.min(28, profile.keyTerminology.length)),
            difficult: isLargeDoc
              ? Math.max(2, Math.min(8, profile.difficultConcepts.length))
              : Math.min(1, profile.difficultConcepts.length),
            tables: profile.tables.length + 6,
            revision: !isLargeDoc
              ? Math.min(2, profile.sectionRelationships.length + hierarchy.causalChains.length)
              : Math.max(
                  4,
                  Math.min(
                    12,
                    profile.sectionRelationships.length +
                      hierarchy.causalChains.length +
                      profile.causeEffects.length +
                      2
                  )
                ),
            takeaways: isVeryLargeDoc ? 6 : isLargeDoc ? 4 : 3,
          }
        : isLargeDoc
          ? {
              // Detailed on large academic documents — full topic/process/table/advantage coverage
              overview: 2,
              concepts: totalSections,
              pointsPerConcept: isVeryLargeDoc ? 4 : 3,
              defs: Math.max(4, Math.min(18, profile.definitions.length)),
              clsGroups: profile.classifications.length,
              charsPerType: 2,
              exPerType: 1,
              charTopics: (profile.advantagesDisadvantages?.length ?? 0) > 0 ? Math.max(6, totalSections + 4) : 2,
              charPoints: (profile.advantagesDisadvantages?.length ?? 0) > 0 ? 4 : 2,
              procGroups: profile.processes.length,
              procSteps: 30,
              formulas: profile.formulas.length,
              facts: 2,
              examples: Math.min(Math.max(4, totalSections), profile.examples.length),
              distinctions: Math.min(6, profile.distinctions.length),
              terms: Math.max(6, Math.min(14, profile.keyTerminology.length)),
              difficult: Math.min(2, profile.difficultConcepts.length),
              tables: profile.tables.length > 0 ? profile.tables.length + 2 : 1,
              revision: Math.min(3, profile.sectionRelationships.length + hierarchy.causalChains.length),
              takeaways: Math.min(4, Math.max(2, Math.ceil(totalSections / 3))),
            }
          : {
              // Detailed on compact/medium documents — keep strong condensation while preserving 100% of structure & pros/cons
              overview: 1,
              concepts: totalSections,
              pointsPerConcept: 2,
              defs: Math.min(profile.definitions.length, 6),
              clsGroups: profile.classifications.length,
              charsPerType: 1,
              exPerType: 1,
              charTopics: Math.max(2, (profile.advantagesDisadvantages?.length ?? 0) > 0 ? totalSections + 2 : 1),
              charPoints: (profile.advantagesDisadvantages?.length ?? 0) > 0 ? 4 : 2,
              procGroups: profile.processes.length,
              procSteps: 28,
              formulas: profile.formulas.length,
              facts: 1,
              examples: Math.min(2, profile.examples.length),
              distinctions: Math.min(2, profile.distinctions.length),
              terms: Math.max(4, Math.min(8, profile.keyTerminology.length)),
              difficult: Math.min(1, profile.difficultConcepts.length),
              tables: profile.tables.length > 0 ? profile.tables.length + 1 : 0,
              revision: 1,
              takeaways: 2,
            };

  const usedPool: Array<{ fp: string; tokens: Set<string> }> = [];
  const markUsed = (text: string, tokens?: Set<string>) => {
    const clean = stripUnsupportedDisplaySymbols(text);
    const t = tokens ?? contentTokens(clean);
    usedPool.push({ fp: normalizedFingerprint(clean), tokens: t });
  };

  // --------------------------------------------------------------------------
  // D (Pre-reserved first so definitions/main concepts don't duplicate types)
  // Classifications & Types
  // --------------------------------------------------------------------------
  const classificationsAndTypes: ClassificationGroup[] = [];
  const missingExplanationTypes: string[] = [];

  for (const cls of profile.classifications.slice(0, limits.clsGroups)) {
    const entries: ClassificationTypeEntry[] = cls.types.map((t) => {
      const isMissing = isMissingTypeExplanation(t.explanation);
      const rawExpl = isMissing ? MISSING_TYPE_EXPLANATION : (t.explanation || MISSING_TYPE_EXPLANATION);
      if (isMissing) {
        missingExplanationTypes.push(t.name);
      } else {
        markUsed(rawExpl);
      }

      const trimmedChars = t.characteristics
        .slice(0, limits.charsPerType)
        .map((c) => condenseAndSanitize(c));
      trimmedChars.forEach((c) => markUsed(c));

      const trimmedExamples = t.examples
        .slice(0, limits.exPerType)
        .map((ex) => condenseAndSanitize(ex));
      trimmedExamples.forEach((ex) => markUsed(ex));

      return {
        name: sanitizeLabel(t.name),
        explanation: isMissing
          ? MISSING_TYPE_EXPLANATION
          : condenseAndSanitize(rawExpl),
        ...(trimmedChars.length > 0 ? { characteristics: trimmedChars } : {}),
        ...(trimmedExamples.length > 0 ? { examples: trimmedExamples } : {}),
      };
    });

    markUsed(cls.statement);
    if (cls.comparisonNote) {
      markUsed(cls.comparisonNote);
    }

    classificationsAndTypes.push({
      topic: sanitizeLabel(
        cls.category.charAt(0).toUpperCase() + cls.category.slice(1)
      ),
      overviewStatement: condenseAndSanitize(cls.overviewStatement),
      types: entries,
      ...(cls.comparisonNote
        ? {
            comparisonNote: condenseAndSanitize(cls.comparisonNote, {
              preserveContrast: true,
            }),
          }
        : {}),
    });
  }

  // --------------------------------------------------------------------------
  // C. Definitions (Important Definitions — separated cleanly from Main Concepts)
  // --------------------------------------------------------------------------
  const importantDefinitions: DefinitionTerm[] = [];
  for (const d of profile.definitions) {
    if (importantDefinitions.length >= limits.defs) break;
    if (
      isRedundantAgainstPool(
        d.sourceText,
        contentTokens(d.sourceText),
        usedPool,
        0.65,
        0.82
      )
    ) {
      continue;
    }
    importantDefinitions.push({
      term: sanitizeLabel(d.term),
      definition: condenseAndSanitize(d.definition),
      origin: d.origin,
    });
    markUsed(d.sourceText);
    markUsed(`${d.term} ${d.rawDefinition}`);
  }

  // Reserve formulas before Processes & Main Concepts so equations/reactions appear cleanly in Formulas & Equations
  const formulasOrFrameworks: FormulaOrFramework[] = profile.formulas
    .slice(0, limits.formulas)
    .map((f) => {
      markUsed(f.sourceText);
      markUsed(`${f.name} ${f.expressionOrStructure}`);
      if (f.variables.length > 0) {
        const idx = dedupedUnits.findIndex((u) => u.formattedText === f.sourceText);
        const nextU = idx >= 0 ? dedupedUnits[idx + 1] : undefined;
        if (
          nextU &&
          /^(?:here|where|in this equation|in the (?:formula|equation) above)\b/i.test(
            nextU.formattedText
          )
        ) {
          markUsed(nextU.formattedText, nextU.tokens);
        }
      }
      const usageCondensed = condenseAndSanitize(f.usage, { preserveFormula: true });
      const nameClean = sanitizeLabel(f.name);
      const exprClean = sanitizeLabel(f.expressionOrStructure);
      const usageFp = normalizedFingerprint(usageCondensed);
      const exprFp = normalizedFingerprint(exprClean);
      const isUsageRedundant =
        !usageCondensed ||
        usageFp === normalizedFingerprint(nameClean) ||
        usageFp === exprFp ||
        usageFp === normalizedFingerprint(`${nameClean} ${exprClean}`) ||
        (exprFp.length >= 10 && usageFp.includes(exprFp) && usageCondensed.length <= exprClean.length + nameClean.length + 6);
      return {
        name: nameClean,
        expressionOrStructure: exprClean,
        usage: isUsageRedundant ? '' : usageCondensed,
        ...(f.variables.length > 0
          ? {
              variables: f.variables.map((v) => ({
                symbol: sanitizeLabel(v.symbol),
                meaning: sanitizeLabel(v.meaning),
              })),
            }
          : {}),
      };
    });

  // Reserve ordered process steps before Main Concepts so multi-step pathways keep complete contiguous step numbering
  const clsTextsForProcGuard = classificationsAndTypes.flatMap((c) => [
    c.topic,
    ...c.types.map((t) => `${t.name} ${t.explanation}`),
  ]);
  const clsPoolForProcGuard = clsTextsForProcGuard.map((t) => ({
    fp: normalizedFingerprint(t),
    tokens: contentTokens(t),
  }));

  const processesAndMechanisms: ProcessMechanismGroup[] = [];
  for (const proc of profile.processes) {
    if (processesAndMechanisms.length >= limits.procGroups) break;
    if (proc.steps.length === 0) continue;
    const redundantStepsCount = proc.steps.filter((s) =>
      isRedundantAgainstPool(
        s.rawText,
        contentTokens(s.rawText),
        usedPool,
        0.78,
        0.9,
        summaryLevel === 'short' ? Infinity : 2
      )
    ).length;
    const overlapsClsCount = proc.steps.filter((s) =>
      isRedundantAgainstPool(s.rawText, contentTokens(s.rawText), clsPoolForProcGuard, 0.55, 0.72)
    ).length;
    // Skip whole process if already covered in classificationsAndTypes or nearly all steps are covered
    if (
      redundantStepsCount === proc.steps.length ||
      (proc.steps.length >= 3 && overlapsClsCount / proc.steps.length >= 0.5) ||
      (proc.steps.length >= 3 && redundantStepsCount / proc.steps.length >= 0.85)
    ) {
      continue;
    }
    const chosen = isShort ? proc.steps.slice(0, limits.procSteps) : proc.steps.slice(0, Math.max(limits.procSteps, proc.steps.length));
    if (chosen.length >= 2 || (chosen.length === 1 && proc.steps.length === 1)) {
      processesAndMechanisms.push({
        heading: sanitizeLabel(proc.heading),
        steps: chosen.map((s) => condenseAndSanitize(s.text, { preserveFormula: true })),
      });
      for (const s of chosen) markUsed(s.rawText);
    }
  }

  // Reserve explicit Comparison Tables & Distinctions before Main Concepts consume prose units
  const comparisonTables = buildDeterministicComparisonTables(
    profile,
    classificationsAndTypes,
    limits.tables
  );

  const tableFingerprints = new Set<string>();
  for (const table of comparisonTables) {
    for (const row of table.rows) {
      for (const val of row.values) {
        tableFingerprints.add(normalizedFingerprint(val));
      }
    }
  }
  for (const cls of classificationsAndTypes) {
    if (cls.comparisonNote) {
      tableFingerprints.add(normalizedFingerprint(cls.comparisonNote));
    }
  }

  const importantDistinctions: DistinctionItem[] = [];
  for (const dist of profile.distinctions) {
    if (importantDistinctions.length >= limits.distinctions) break;
    const distTokens = contentTokens(dist.sourceText);
    const rawFp = normalizedFingerprint(dist.sourceText);
    if (
      tableFingerprints.has(rawFp) ||
      isRedundantAgainstPool(dist.sourceText, distTokens, usedPool, 0.56, 0.76)
    ) {
      continue;
    }
    importantDistinctions.push({
      pairTitle: sanitizeLabel(dist.pairTitle),
      comparison: condenseAndSanitize(dist.comparison, { preserveContrast: true }),
    });
    markUsed(dist.sourceText, distTokens);
  }

  // --------------------------------------------------------------------------
  // A. Topic Overview (Document-wide synthesis built AFTER full-document comprehension)
  // --------------------------------------------------------------------------
  const classificationFingerprints = new Set<string>();
  for (const cls of profile.classifications) {
    for (const fp of cls.sourceFingerprints) {
      classificationFingerprints.add(fp);
    }
  }

  const rankedByScore = [...dedupedUnits].sort((a, b) => b.score - a.score);
  const { overview: topicOverview, usedFingerprints: overviewFingerprints } =
    composeDocumentOverview(profile, summaryLevel, sanitizeOut);

  for (const fp of overviewFingerprints) {
    const matched = dedupedUnits.find((u) => u.fingerprint === fp);
    if (matched) {
      markUsed(matched.formattedText, matched.tokens);
    }
  }

  // --------------------------------------------------------------------------
  // B. Main Concepts (Distributed across whole document + fused/condensed + cross-page synthesis)
  // --------------------------------------------------------------------------
  const mainConcepts: MainConceptSection[] = [];
  const attachedExampleIndices = new Set<number>();
  const renderedExampleFps = new Set<string>();
  const alreadyCoveredHeadings = new Set<string>();

  const attachExamplesToHeading = (
    heading: string,
    sectionUnits: AnalyzedUnit[],
    renderedSectionPoints: string[] = []
  ): string[] => {
    const attached: string[] = [];
    const maxPerSection = isShort ? 0 : isSimple ? 1 : isComprehensive ? 4 : (profile.programmingConcepts?.length ?? 0) > 0 ? 2 : 1;
    if (maxPerSection === 0) return attached;

    const sectionRenderedPool = renderedSectionPoints.map((pt) => ({
      fp: normalizedFingerprint(pt),
      tokens: contentTokens(pt),
    }));

    const headingTokens = contentTokens(heading);
    const secTokenUnion = new Set<string>(headingTokens);
    for (const u of sectionUnits) {
      for (const tok of u.tokens) secTokenUnion.add(tok);
    }

    profile.examples.forEach((ex, idx) => {
      if (attached.length >= maxPerSection || attachedExampleIndices.has(idx)) return;
      const sameSection =
        ex.sectionHeading &&
        ex.sectionHeading.toLowerCase() === heading.toLowerCase();
      const exTokens = contentTokens(ex.example);
      const { containment } = tokenSimilarity(exTokens, secTokenUnion);
      const matchesSection = ex.sectionHeading
        ? sameSection
        : containment >= 0.45;
      const exFp = normalizedFingerprint(ex.example);
      if (
        matchesSection &&
        !renderedExampleFps.has(exFp) &&
        !isRedundantAgainstPool(ex.example, exTokens, sectionRenderedPool, 0.72, 0.88) &&
        !isRedundantAgainstPool(ex.example, exTokens, usedPool, 0.72, 0.88)
      ) {
        const rendered = condenseAndSanitize(ex.example);
        if (rendered) {
          attached.push(rendered);
          attachedExampleIndices.add(idx);
          renderedExampleFps.add(exFp);
          renderedExampleFps.add(normalizedFingerprint(rendered));
          markUsed(ex.example, exTokens);
        }
      }
    });

    if (attached.length < maxPerSection && (profile.programmingConcepts?.length ?? 0) > 0) {
      for (const pc of profile.programmingConcepts) {
        if (attached.length >= maxPerSection) break;
        const sameSection =
          pc.sectionHeading &&
          pc.sectionHeading.toLowerCase() === heading.toLowerCase();
        if (!sameSection || !pc.codeOrExpression) continue;
        const pcFp = normalizedFingerprint(pc.explanation);
        if (renderedExampleFps.has(pcFp)) continue;
        const pcTokens = contentTokens(pc.explanation);
        if (
          !isRedundantAgainstPool(pc.explanation, pcTokens, sectionRenderedPool, 0.78, 0.90) &&
          !isRedundantAgainstPool(pc.explanation, pcTokens, usedPool, 0.78, 0.90, 2)
        ) {
          const rendered = condenseAndSanitize(pc.explanation, { preserveFormula: true });
          if (rendered) {
            attached.push(rendered);
            renderedExampleFps.add(pcFp);
            renderedExampleFps.add(normalizedFingerprint(rendered));
            markUsed(pc.explanation, pcTokens);
          }
        }
      }
    }
    return attached;
  };

  const novelOverride = summaryLevel === 'short' ? Infinity : 3;

  if (hierarchy.topics.length > 0) {
    const processHeadingsSet = new Set(
      processesAndMechanisms.map((p) => p.heading.toLowerCase())
    );
    const substantiveTopics = hierarchy.topics.filter((topic) => {
      const lowerHeading = topic.heading.toLowerCase();
      const isClassificationSection = classificationsAndTypes.some(
        (c) =>
          c.topic.toLowerCase() === lowerHeading ||
          `types of ${c.topic.toLowerCase()}` === lowerHeading ||
          `categories of ${c.topic.toLowerCase()}` === lowerHeading
      );
      if (isClassificationSection || processHeadingsSet.has(lowerHeading)) {
        alreadyCoveredHeadings.add(lowerHeading);
      }
      const nonRedundant = topic.units.filter(
        (u) => !isRedundantAgainstPool(u.formattedText, u.tokens, usedPool, 0.58, 0.78, novelOverride)
      );
      if (nonRedundant.length > 0) return true;

      // Preserve explicit hierarchical topics even when definitions were extracted cleanly
      const nonOverviewUnits = topic.units.filter(
        (u) => !overviewFingerprints.includes(u.fingerprint) && !classificationFingerprints.has(u.fingerprint)
      );
      if (!isClassificationSection && !processHeadingsSet.has(lowerHeading) && nonOverviewUnits.length > 0) {
        return true;
      }
      alreadyCoveredHeadings.add(lowerHeading);
      return false;
    });

    // Stratified selection ensures beginning, middle, AND ending parent topics are represented
    const chosenTopics = selectDistributedSections(substantiveTopics, limits.concepts);

    for (const topicNode of chosenTopics) {
      const sec = topicNode;
      const nonRedundantUnits = sec.units.filter(
        (u) => !isRedundantAgainstPool(u.formattedText, u.tokens, usedPool, 0.58, 0.78, novelOverride)
      );
      const fallbackTopUnits =
        nonRedundantUnits.length > 0
          ? nonRedundantUnits
          : sec.units
              .filter(
                (u) =>
                  !overviewFingerprints.includes(u.fingerprint) &&
                  !classificationFingerprints.has(u.fingerprint)
              )
              .slice(0, 1);
      if (fallbackTopUnits.length === 0) continue;

      const explicitSubCount = topicNode.subtopics.filter((s) => s.isExplicit && Boolean(s.heading)).length;
      const secPointsBudget =
        summaryLevel === 'comprehensive'
          ? Math.max(limits.pointsPerConcept, Math.min(18, fallbackTopUnits.length))
          : explicitSubCount >= 2 && summaryLevel === 'detailed'
            ? Math.max(limits.pointsPerConcept, Math.min(12, fallbackTopUnits.length))
            : limits.pointsPerConcept;

      // Pick top-scored candidate pool (broad enough to preserve every explicit child subtopic cleanly)
      const poolSliceLimit =
        explicitSubCount >= 2
          ? Math.max(secPointsBudget + 5, explicitSubCount * 3)
          : nonRedundantUnits.length > 0
            ? secPointsBudget + 3
            : 1;
      const candidateGroup = [...fallbackTopUnits]
        .sort((a, b) => b.score - a.score)
        .slice(0, poolSliceLimit)
        .sort((a, b) => a.orderIndex - b.orderIndex);

      const chosenHeadingSet = new Set(chosenTopics.map((s) => s.heading.toLowerCase()));
      const allTopicHeadingSet = new Set(hierarchy.topics.map((s) => s.heading.toLowerCase()));
      if (topicNode && topicNode.distantRelatedUnits.length > 0) {
        for (const distU of topicNode.distantRelatedUnits) {
          if (candidateGroup.length >= secPointsBudget + 4) break;
          if (
            distU.sectionHeading &&
            (chosenHeadingSet.has(distU.sectionHeading.toLowerCase()) ||
              allTopicHeadingSet.has(distU.sectionHeading.toLowerCase()))
          ) {
            continue;
          }
          if (
            !candidateGroup.includes(distU) &&
            !isRedundantAgainstPool(distU.formattedText, distU.tokens, usedPool, 0.56, 0.76, novelOverride)
          ) {
            candidateGroup.push(
              distU.subheading || distU.subSubheading
                ? { ...distU, subheading: null, subSubheading: null }
                : distU
            );
          }
        }
      }
      if (profile.conceptClusters.length > 0) {
        const secToks = contentTokens(sec.heading);
        for (const cluster of profile.conceptClusters) {
          if (cluster.sectionHeadings.length < 2) continue;
          const touchesSection = cluster.sectionHeadings.some(
            (h) => h.toLowerCase() === sec.heading.toLowerCase()
          );
          const matchesHeading = cluster.coreTokens.some((t) => secToks.has(t));
          if (touchesSection || matchesHeading) {
            const foreignUnit = dedupedUnits.find(
              (u) =>
                cluster.unitIndices.includes(u.orderIndex) &&
                u.sectionHeading !== sec.heading &&
                (!u.sectionHeading ||
                  (!chosenHeadingSet.has(u.sectionHeading.toLowerCase()) &&
                    !allTopicHeadingSet.has(u.sectionHeading.toLowerCase()))) &&
                !isRedundantAgainstPool(u.formattedText, u.tokens, usedPool, 0.56, 0.76, novelOverride) &&
                !candidateGroup.includes(u)
            );
            if (foreignUnit && candidateGroup.length < secPointsBudget + 4) {
              candidateGroup.push(
                foreignUnit.subheading || foreignUnit.subSubheading
                  ? { ...foreignUnit, subheading: null, subSubheading: null }
                  : foreignUnit
              );
              break;
            }
          }
        }
      }

      const { sourcePoints, subsections } = buildSectionPointsAndSubsections(
        candidateGroup,
        summaryLevel,
        profile.definitions,
        secPointsBudget,
        sanitizeOut,
        sanitizeLabel,
        topicNode
      );
      if (sourcePoints.length === 0 && subsections.length === 0) continue;

      for (const u of candidateGroup) {
        markUsed(u.formattedText, u.tokens);
      }
      sourcePoints.forEach((pt) => markUsed(pt));
      for (const sub of subsections) {
        sub.points.forEach((pt) => markUsed(pt));
        sub.nestedSubsections?.forEach((nest) => nest.points.forEach((pt) => markUsed(pt)));
      }

      const sectionFlatText = [
        ...sourcePoints,
        ...subsections.flatMap((s) => [
          ...s.points,
          ...(s.nestedSubsections?.flatMap((n) => n.points) ?? []),
        ]),
      ];
      const attachedExamples = attachExamplesToHeading(sec.heading, candidateGroup, sectionFlatText);

      mainConcepts.push({
        heading: sanitizeLabel(sec.heading),
        sourcePoints,
        aiClarification: '',
        ...(subsections.length > 0
          ? {
              subsections,
            }
          : {}),
        ...(attachedExamples.length > 0 ? { examples: attachedExamples } : {}),
      });
    }
  } else {
    // Fallback clustering if no sections were formed
    const remainingUnits = dedupedUnits.filter(
      (u) => !isRedundantAgainstPool(u.formattedText, u.tokens, usedPool, 0.58, 0.78, novelOverride)
    );
    const pool =
      remainingUnits.length >= 2 || dedupedUnits.length < 4
        ? remainingUnits
        : dedupedUnits.filter((u) => !overviewFingerprints.includes(u.fingerprint));

    const clusters: AnalyzedUnit[][] = [];
    for (const unit of pool) {
      let bestCluster: AnalyzedUnit[] | null = null;
      let bestSim = 0;
      for (const cluster of clusters) {
        if (cluster.length >= limits.pointsPerConcept + 3) continue;
        const sim = tokenSimilarity(unit.tokens, cluster[0].tokens).jaccard;
        if (sim > bestSim && sim >= 0.14) {
          bestSim = sim;
          bestCluster = cluster;
        }
      }
      if (bestCluster) {
        bestCluster.push(unit);
      } else {
        clusters.push([unit]);
      }
    }

    clusters.sort(
      (a, b) =>
        Math.min(...a.map((u) => u.orderIndex)) - Math.min(...b.map((u) => u.orderIndex))
    );

    const distributedClusters = selectDistributedSections(clusters, limits.concepts);

    distributedClusters.forEach((cluster, idx) => {
      const topInCluster = [...cluster]
        .sort((a, b) => b.score - a.score)
        .slice(0, limits.pointsPerConcept + 2)
        .sort((a, b) => a.orderIndex - b.orderIndex);
      const heading = buildSectionClusterHeading(topInCluster, idx);
      const fusedPoints = synthesizeAcademicParagraphs(topInCluster, summaryLevel, {
        maxSentences: summaryLevel === 'short' ? 1 : limits.pointsPerConcept,
        maxParagraphs: summaryLevel === 'short' ? 1 : summaryLevel === 'comprehensive' ? 3 : 2,
        definitions: profile.definitions,
        sanitizeFn: sanitizeOut,
      });

      if (fusedPoints.length === 0) return;
      for (const u of topInCluster) markUsed(u.formattedText, u.tokens);
      fusedPoints.forEach((pt) => markUsed(pt));

      const attachedExamples =
        summaryLevel !== 'short' ? attachExamplesToHeading(heading, topInCluster) : [];

      mainConcepts.push({
        heading: sanitizeLabel(heading),
        sourcePoints: fusedPoints,
        aiClarification: '',
        ...(attachedExamples.length > 0 ? { examples: attachedExamples } : {}),
      });
    });
  }

  // --------------------------------------------------------------------------
  // E. Characteristics, Advantages & Disadvantages, Processes & Formulas
  // --------------------------------------------------------------------------
  const characteristicsByTopic = new Map<string, string[]>();

  // First preserve structured Advantages & Disadvantages cleanly with polarity labels (never truncated or suppressed across polarities)
  if (!isShort && (profile.advantagesDisadvantages?.length ?? 0) > 0) {
    const groupedAdvDis = new Map<string, { advantages: string[]; disadvantages: string[] }>();
    for (const item of profile.advantagesDisadvantages) {
      const topicKey = sanitizeLabel(`${item.topic} — Advantages & Disadvantages`);
      let entry = groupedAdvDis.get(topicKey);
      if (!entry) {
        entry = { advantages: [], disadvantages: [] };
        groupedAdvDis.set(topicKey, entry);
      }
      const cleanStmt = condenseAndSanitize(item.statement, { preserveContrast: true });
      if (!cleanStmt) continue;
      const targetArr = item.kind === 'advantage' ? entry.advantages : entry.disadvantages;
      const stmtFp = normalizedFingerprint(cleanStmt);
      if (!targetArr.some((prev) => normalizedFingerprint(prev) === stmtFp)) {
        targetArr.push(cleanStmt);
      }
      markUsed(item.sourceText, contentTokens(item.sourceText));
    }

    for (const [topicKey, grp] of groupedAdvDis.entries()) {
      const points: string[] = [];
      for (const adv of grp.advantages) {
        const stripped = adv.replace(/^advantages?\s+(?:of\s+[^:]+?\s+(?:include|are)\s+|include\s+|are\s+|:\s*)/i, '').trim();
        const normalizedAdv = stripped ? stripped.charAt(0).toUpperCase() + stripped.slice(1) : adv;
        points.push(`Advantages: ${normalizedAdv}`);
      }
      for (const dis of grp.disadvantages) {
        const stripped = dis.replace(/^disadvantages?\s+(?:of\s+[^:]+?\s+(?:include|are)\s+|include\s+|are\s+|:\s*)/i, '').trim();
        const normalizedDis = stripped ? stripped.charAt(0).toUpperCase() + stripped.slice(1) : dis;
        points.push(`Disadvantages: ${normalizedDis}`);
      }
      if (points.length > 0) {
        characteristicsByTopic.set(topicKey, points);
      }
    }
  }

  for (const ch of profile.characteristics) {
    if (characteristicsByTopic.size >= limits.charTopics && !characteristicsByTopic.has(ch.topic)) {
      continue;
    }
    const chTokens = contentTokens(ch.sourceText);
    if (isRedundantAgainstPool(ch.sourceText, chTokens, usedPool, 0.58, 0.78, novelOverride)) continue;

    const list = characteristicsByTopic.get(ch.topic) || [];
    if (list.length >= limits.charPoints) continue;
    const condensed = condenseAndSanitize(ch.statement);
    if (!condensed) continue;
    list.push(condensed);
    characteristicsByTopic.set(ch.topic, list);
    markUsed(ch.sourceText, chTokens);
  }

  const characteristicsAndExplanations: StructuredCharacteristicItem[] = Array.from(
    characteristicsByTopic.entries()
  ).map(([topic, points]) => ({
    topic: sanitizeLabel(topic),
    points,
  }));

  // Remaining distinct quantitative or causal facts not covered above
  const importantFacts: string[] = [];
  const factCandidates = rankedByScore
    .filter((u) => !isRedundantAgainstPool(u.formattedText, u.tokens, usedPool, 0.54, 0.75, novelOverride))
    .sort((a, b) => {
      const aQuant =
        a.quantitiesUnits.length > 0 ||
        /\d|%|°|mol|kg|km|nm|atm|pH|ATP|DNA|RNA/i.test(a.formattedText)
          ? 1.28
          : 1;
      const bQuant =
        b.quantitiesUnits.length > 0 ||
        /\d|%|°|mol|kg|km|nm|atm|pH|ATP|DNA|RNA/i.test(b.formattedText)
          ? 1.28
          : 1;
      return b.score * bQuant - a.score * aQuant;
    });

  for (const cand of factCandidates) {
    if (importantFacts.length >= limits.facts) break;
    const condensed = condenseAndSanitize(cand.formattedText);
    if (!condensed) continue;
    importantFacts.push(condensed);
    markUsed(cand.formattedText, cand.tokens);
  }

  // --------------------------------------------------------------------------
  // F. Standalone Examples (excluding examples already tucked under concepts/types)
  // --------------------------------------------------------------------------
  const relevantExamples: RelevantExample[] = [];
  profile.examples.forEach((ex, idx) => {
    if (relevantExamples.length >= limits.examples || attachedExampleIndices.has(idx)) return;
    const exFp = normalizedFingerprint(ex.example);
    if (renderedExampleFps.has(exFp)) return;
    const exTokens = contentTokens(ex.example);
    if (isRedundantAgainstPool(ex.example, exTokens, usedPool, 0.62, 0.82)) return;
    const rendered = condenseAndSanitize(ex.example);
    if (!rendered || renderedExampleFps.has(normalizedFingerprint(rendered))) return;
    relevantExamples.push({
      title: sanitizeLabel(ex.title),
      example: rendered,
      origin: ex.origin,
    });
    renderedExampleFps.add(exFp);
    renderedExampleFps.add(normalizedFingerprint(rendered));
    markUsed(ex.example, exTokens);
  });
  if (summaryLevel !== 'short' && (profile.programmingConcepts?.length ?? 0) > 0) {
    const progCap = summaryLevel === 'comprehensive' ? limits.examples + 6 : Math.max(limits.examples, 5);
    for (const pc of profile.programmingConcepts) {
      if (relevantExamples.length >= progCap) break;
      const pcFp = normalizedFingerprint(pc.explanation);
      if (renderedExampleFps.has(pcFp)) continue;
      const pcTokens = contentTokens(pc.explanation);
      if (isRedundantAgainstPool(pc.explanation, pcTokens, usedPool, 0.72, 0.86, 2)) continue;
      const rendered = condenseAndSanitize(pc.explanation, { preserveFormula: true });
      if (!rendered || renderedExampleFps.has(normalizedFingerprint(rendered))) continue;
      relevantExamples.push({
        title: sanitizeLabel(pc.concept),
        example: rendered,
        origin: 'source',
      });
      renderedExampleFps.add(pcFp);
      renderedExampleFps.add(normalizedFingerprint(rendered));
      markUsed(pc.explanation, pcTokens);
    }
  }

  // Key terminology (prose-only tokens + RAKE academic phrases)
  const keyTerminology = Array.from(
    new Set([...profile.keyTerminology, ...profile.keyPhrases].map(sanitizeLabel))
  )
    .filter(Boolean)
    .slice(0, limits.terms);

  // Concept clarifications (formula variables & plain-language breakdowns of dense concepts — never truncated mid-sentence)
  const difficultConceptExplanations: DifficultConceptExplanation[] = [];
  if (limits.difficult > 0) {
    for (const d of profile.difficultConcepts) {
      if (difficultConceptExplanations.length >= limits.difficult) break;
      const isFormulaVarNote = /^Variables:/i.test(d.plainExplanation);
      if (
        isFormulaVarNote &&
        formulasOrFrameworks.some(
          (f) => f.name.toLowerCase() === d.concept.toLowerCase() && (f.variables?.length ?? 0) > 0
        )
      ) {
        continue;
      }
      const renderedContext = sanitizeOut(condenseAcademicSentence(d.sourceContext, summaryLevel));
      const builtPlain = isFormulaVarNote
        ? sanitizeOut(d.plainExplanation)
        : sanitizeOut(buildPlainLanguageExplanation(d.sourceContext, profile.definitions));
      const condensedRawPlain =
        !isFormulaVarNote && d.plainExplanation
          ? sanitizeOut(
              /^(?:Here,|Variables:)/i.test(d.plainExplanation)
                ? d.plainExplanation
                : condenseAcademicSentence(d.plainExplanation, 'short')
            )
          : '';
      const fallbackPlain =
        !isFormulaVarNote &&
        condensedRawPlain &&
        normalizedFingerprint(condensedRawPlain) !== normalizedFingerprint(renderedContext)
          ? condensedRawPlain
          : '';
      const simplifiedPlain = builtPlain || fallbackPlain;
      if (!simplifiedPlain) continue;
      if (
        !isFormulaVarNote &&
        normalizedFingerprint(simplifiedPlain) === normalizedFingerprint(renderedContext)
      ) {
        continue;
      }
      if (
        !isFormulaVarNote &&
        simplifiedPlain.split(/\s+/).length > renderedContext.split(/\s+/).length + 2 &&
        !/\brefers to\b|\bBy contrast,\b|\bthis happens because\b/i.test(simplifiedPlain)
      ) {
        continue;
      }

      difficultConceptExplanations.push({
        concept: sanitizeLabel(d.concept),
        sourceContext: renderedContext,
        plainExplanation: simplifiedPlain,
      });
    }
  }

  // Detailed & Comprehensive multi-step causal chains, concept relationships, cause-effect links & formula checks
  const revisionNotes: string[] = [];
  if (limits.revision > 0) {
    for (const chain of hierarchy.causalChains) {
      if (revisionNotes.length >= limits.revision) break;
      const condensedStages = chain.stages
        .map((st) => condenseAcademicSentence(st, summaryLevel).replace(/\.$/, ''))
        .filter(Boolean);
      if (condensedStages.length >= 3) {
        const line = sanitizeOut(`Causal Chain: ${condensedStages.join(' → ')}.`);
        const lineFp = normalizedFingerprint(line);
        if (
          line &&
          !revisionNotes.some(
            (existing) =>
              normalizedFingerprint(existing) === lineFp ||
              tokenSimilarity(contentTokens(existing), contentTokens(line)).jaccard >= 0.72
          )
        ) {
          revisionNotes.push(line);
          markUsed(line);
        }
      }
    }
    for (const rel of profile.sectionRelationships) {
      if (revisionNotes.length >= limits.revision) break;
      const line = sanitizeOut(rel.connectionNote);
      if (line && !revisionNotes.includes(line)) {
        revisionNotes.push(line);
      }
    }
    for (const ce of profile.causeEffects) {
      if (revisionNotes.length >= limits.revision) break;
      const condensedCause = condenseAcademicSentence(ce.cause, summaryLevel).replace(/\.$/, '');
      const condensedEffect = condenseAcademicSentence(ce.effect, summaryLevel).replace(/\.$/, '');
      const line = sanitizeOut(`Cause & Effect: ${condensedCause} → ${condensedEffect}.`);
      if (!isRedundantAgainstPool(line, contentTokens(line), usedPool, 0.65, 0.82)) {
        revisionNotes.push(line);
        markUsed(line);
      }
    }
    if (summaryLevel === 'comprehensive') {
      for (const f of formulasOrFrameworks) {
        if (revisionNotes.length >= limits.revision) break;
        const line = sanitizeOut(
          `Equation check — ${f.name}: ${f.expressionOrStructure}`
        );
        if (!revisionNotes.includes(line)) revisionNotes.push(line);
      }
    }
  }

  // --------------------------------------------------------------------------
  // H. Key Takeaways (concise exam-ready anchor rules)
  // --------------------------------------------------------------------------
  const keyTakeaways: string[] = [];
  if (classificationsAndTypes.length > 0 && keyTakeaways.length < limits.takeaways) {
    const firstCls = classificationsAndTypes[0];
    keyTakeaways.push(
      sanitizeOut(
        `${firstCls.topic} divides into ${firstCls.types.length} key ${
          firstCls.types.length === 1 ? 'category' : 'categories'
        }: ${firstCls.types.map((t) => t.name).join(', ')}.`
      )
    );
  }
  if (
    importantDefinitions.length >= (summaryLevel === 'short' ? 1 : 2) &&
    keyTakeaways.length < limits.takeaways
  ) {
    keyTakeaways.push(
      sanitizeOut(
        `Core terms to master: ${importantDefinitions
          .slice(0, 4)
          .map((d) => d.term)
          .join(', ')}.`
      )
    );
  }
  if (formulasOrFrameworks.length > 0 && keyTakeaways.length < limits.takeaways) {
    keyTakeaways.push(
      sanitizeOut(
        `Key equations: ${formulasOrFrameworks
          .slice(0, 3)
          .map((f) => `${f.name} (${f.expressionOrStructure})`)
          .join('; ')}.`
      )
    );
  }
  if (
    importantDistinctions.length > 0 &&
    (summaryLevel === 'short' || isLargeDoc) &&
    keyTakeaways.length < limits.takeaways
  ) {
    keyTakeaways.push(
      sanitizeOut(
        `Important contrasts: ${importantDistinctions
          .slice(0, 2)
          .map((d) => d.pairTitle)
          .join(', ')}.`
      )
    );
  }
  for (const ce of profile.causeEffects) {
    if (keyTakeaways.length >= limits.takeaways) break;
    const summaryLine = condenseAndSanitize(`${ce.cause} → ${ce.effect}.`);
    if (
      summaryLine &&
      !isRedundantAgainstPool(summaryLine, contentTokens(summaryLine), usedPool, 0.56, 0.72) &&
      !keyTakeaways.some((kt) => normalizedFingerprint(kt) === normalizedFingerprint(summaryLine))
    ) {
      keyTakeaways.push(summaryLine);
    }
  }
  for (const unit of rankedByScore) {
    if (keyTakeaways.length >= Math.min(2, limits.takeaways)) break;
    const candidate = condenseAndSanitize(unit.formattedText);
    if (candidate && !isRedundantAgainstPool(candidate, unit.tokens, usedPool, 0.72, 0.85)) {
      keyTakeaways.push(candidate);
    }
  }

  // Holistic Final Recap — completely distinct from keyTakeaways, revisionNotes & already-rendered concepts
  const finalRecap = composeFinalRecap(
    profile,
    keyTakeaways,
    summaryLevel,
    sanitizeOut,
    [
      topicOverview,
      ...revisionNotes,
      ...importantDistinctions.map((d) => d.comparison),
      ...mainConcepts.flatMap((c) => c.sourcePoints),
      ...processesAndMechanisms.flatMap((p) => p.steps),
    ]
  );

  // --------------------------------------------------------------------------
  // ITERATIVE COMPLETENESS VERIFICATION & AUTO-REPAIR PIPELINE
  // Independently checks reconstructed knowledge hierarchy vs generated summary
  // across classifications, sections/subtopics, definitions, formulas, processes,
  // cross-section clusters, repetition & groundedness, then re-validates!
  // --------------------------------------------------------------------------
  const validationNotes: string[] = [];

  // Pass 0: Classification & Category Completeness Repair + Count Audit
  const remainingMissingCategories: string[] = [];
  for (const cls of classificationsAndTypes) {
    const ovFp = normalizedFingerprint(cls.overviewStatement);
    for (const t of cls.types) {
      if (!isMissingTypeExplanation(t.explanation)) continue;
      const escaped = t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const nameRx = new RegExp(`\\b${escaped}\\b`, 'i');

      // Search definitions, characteristics, examples, and full document units for grounded explanation
      let repaired: string | null = null;
      const defMatch = profile.definitions.find(
        (d) => d.term.toLowerCase() === t.name.toLowerCase() || nameRx.test(d.term)
      );
      if (defMatch && defMatch.rawDefinition.length >= 20) {
        repaired = condenseAndSanitize(`${defMatch.term} is ${defMatch.rawDefinition}`);
      }
      if (!repaired) {
        const unitMatch = dedupedUnits.find(
          (u) =>
            nameRx.test(u.formattedText) &&
            u.formattedText.length >= 32 &&
            normalizedFingerprint(u.formattedText) !== ovFp &&
            !/^\s*(?:there are|the main types|types include|categories include)\b/i.test(u.formattedText)
        );
        if (unitMatch) {
          repaired = condenseAndSanitize(unitMatch.formattedText);
          markUsed(unitMatch.formattedText, unitMatch.tokens);
        }
      }

      if (repaired) {
        t.explanation = repaired;
        markUsed(repaired);
        validationNotes.push(`Recovered explanation for category "${t.name}" under ${cls.topic}`);
      } else {
        remainingMissingCategories.push(t.name);
      }
    }

    // Check explicit stated count in overviewStatement (e.g., "three main types")
    const numWordMap: Record<string, number> = {
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
    };
    const countMatch = cls.overviewStatement.match(
      /\b(two|three|four|five|six|seven|\d+)\s+(?:main\s+|major\s+|primary\s+|distinct\s+|key\s+)?(?:types|kinds|classes|categories|forms|stages|branches|elements|pillars)\b/i
    );
    if (countMatch) {
      const rawNum = countMatch[1].toLowerCase();
      const expectedCount = numWordMap[rawNum] ?? parseInt(rawNum, 10);
      if (!Number.isNaN(expectedCount) && expectedCount > cls.types.length) {
        validationNotes.push(
          `Classification "${cls.topic}" references ${expectedCount} categories (${cls.types.length} itemized in source).`
        );
      }
    }
  }

  // Pass 1: Hierarchy-Aware Topic & Subtopic Completeness Audit and Auto-Recovery
  const coveredSectionTitles = new Set<string>([
    ...Array.from(alreadyCoveredHeadings),
    ...mainConcepts.map((c) => c.heading.toLowerCase()),
    ...classificationsAndTypes.map((c) => c.topic.toLowerCase()),
    ...processesAndMechanisms.map((p) => p.heading.toLowerCase()),
  ]);

  let substantiveSectionsConsidered = 0;
  if (hierarchy.topics.length > 0) {
    for (const topicNode of hierarchy.topics) {
      if (topicNode.units.length === 0) continue;
      substantiveSectionsConsidered++;
      const lowerHeading = topicNode.heading.toLowerCase();
      const allUnitsAlreadyCovered = topicNode.units.every(
        (u) =>
          classificationFingerprints.has(u.fingerprint) ||
          isRedundantAgainstPool(u.formattedText, u.tokens, usedPool, 0.6, 0.8)
      );

      const isCovered =
        coveredSectionTitles.has(lowerHeading) ||
        allUnitsAlreadyCovered ||
        classificationsAndTypes.some(
          (c) =>
            lowerHeading.includes(c.topic.toLowerCase()) ||
            c.types.some((t) => lowerHeading.includes(t.name.toLowerCase()))
        );

      if (isCovered) {
        coveredSectionTitles.add(lowerHeading);
      } else {
        const shouldRecoverShort =
          summaryLevel === 'short' && topicNode.units.length >= 3 && mainConcepts.length < 3;
        if (summaryLevel !== 'short' || shouldRecoverShort) {
          const recoverBudget =
            summaryLevel === 'comprehensive' ? 6 : summaryLevel === 'detailed' ? 3 : 1;
          const topRecover = [...topicNode.units]
            .filter((u) => !isRedundantAgainstPool(u.formattedText, u.tokens, usedPool, 0.72, 0.86, 2))
            .sort((a, b) => b.score - a.score)
            .slice(0, recoverBudget)
            .sort((a, b) => a.orderIndex - b.orderIndex);
          const { sourcePoints: recPoints, subsections: recSubsections } =
            buildSectionPointsAndSubsections(
              topRecover,
              summaryLevel,
              profile.definitions,
              recoverBudget,
              sanitizeOut,
              sanitizeLabel,
              topicNode
            );

          if (recPoints.length > 0 || recSubsections.length > 0) {
            mainConcepts.push({
              heading: sanitizeLabel(topicNode.heading),
              sourcePoints: recPoints,
              aiClarification: '',
              ...(recSubsections.length > 0 ? { subsections: recSubsections } : {}),
            });
            coveredSectionTitles.add(lowerHeading);
            for (const u of topRecover) markUsed(u.formattedText, u.tokens);
            validationNotes.push(`Recovered hierarchical topic during completeness check: ${topicNode.heading}`);
          }
        }
      }

      // Verify explicit Depth 2 & Depth 3 subtopics under this parent topic stay nested inside parent (never orphaned)
      if (summaryLevel !== 'short') {
        const parentConcept = mainConcepts.find(
          (mc) => mc.heading.toLowerCase() === lowerHeading
        );
        if (parentConcept) {
          parentConcept.subsections = parentConcept.subsections || [];
          const existingSubMap = new Map(
            parentConcept.subsections.map((s) => [s.heading.toLowerCase(), s])
          );
          for (const sub of topicNode.subtopics) {
            if (!sub.isExplicit || !sub.heading || sub.units.length === 0) continue;
            const subLower = sanitizeLabel(sub.heading).toLowerCase();
            const existingSub = existingSubMap.get(subLower);
            if (existingSub) {
              // Ensure explicit Depth 3 children nested inside this Depth 2 subtopic are not dropped
              if (sub.subtopics && sub.subtopics.length > 0) {
                const existingNestedSet = new Set(
                  (existingSub.nestedSubsections || []).map((n) => n.heading.toLowerCase())
                );
                for (const nested of sub.subtopics) {
                  if (!nested.isExplicit || !nested.heading || nested.units.length === 0) continue;
                  const nestLower = sanitizeLabel(nested.heading).toLowerCase();
                  if (existingNestedSet.has(nestLower)) continue;
                  const recNestedBudget = summaryLevel === 'comprehensive' ? 3 : 1;
                  const topNestedUnits = [...nested.units]
                    .sort((a, b) => b.score - a.score)
                    .slice(0, recNestedBudget)
                    .sort((a, b) => a.orderIndex - b.orderIndex);
                  const nestedPts = synthesizeAcademicParagraphs(topNestedUnits, summaryLevel, {
                    maxSentences: recNestedBudget,
                    maxParagraphs: summaryLevel === 'comprehensive' ? 2 : 1,
                    definitions: profile.definitions,
                    sanitizeFn: sanitizeOut,
                  });
                  if (nestedPts.length > 0) {
                    existingSub.nestedSubsections = existingSub.nestedSubsections || [];
                    existingSub.nestedSubsections.push({
                      heading: sanitizeLabel(nested.heading),
                      points: nestedPts,
                    });
                    existingNestedSet.add(nestLower);
                    topNestedUnits.forEach((u) => markUsed(u.formattedText, u.tokens));
                    validationNotes.push(
                      `Preserved nested Depth-3 subtopic "${nested.heading}" under "${sub.heading}"`
                    );
                  }
                }
              }
              continue;
            }
            const recSubBudget = summaryLevel === 'comprehensive' ? 4 : 2;
            const topSubUnits = [...sub.units]
              .sort((a, b) => b.score - a.score)
              .slice(0, Math.max(recSubBudget, (sub.subtopics?.length || 0) * 2))
              .sort((a, b) => a.orderIndex - b.orderIndex);
            const builtSub = buildSectionPointsAndSubsections(
              topSubUnits,
              summaryLevel,
              profile.definitions,
              recSubBudget,
              sanitizeOut,
              sanitizeLabel
            );
            const recoveredEntry =
              builtSub.subsections.find((s) => s.heading.toLowerCase() === subLower) ||
              builtSub.subsections[0];
            const recoveredPoints =
              recoveredEntry?.points ||
              synthesizeAcademicParagraphs(topSubUnits, summaryLevel, {
                maxSentences: recSubBudget,
                maxParagraphs: summaryLevel === 'comprehensive' ? 2 : 1,
                definitions: profile.definitions,
                sanitizeFn: sanitizeOut,
              });
            if (recoveredPoints.length > 0 || (recoveredEntry?.nestedSubsections?.length ?? 0) > 0) {
              const newEntry = {
                heading: sanitizeLabel(sub.heading),
                points: recoveredPoints,
                ...(recoveredEntry?.nestedSubsections?.length
                  ? { nestedSubsections: recoveredEntry.nestedSubsections }
                  : {}),
              };
              parentConcept.subsections.push(newEntry);
              existingSubMap.set(subLower, newEntry);
              topSubUnits.forEach((u) => markUsed(u.formattedText, u.tokens));
              validationNotes.push(
                `Nested missing subtopic "${sub.heading}" under parent "${topicNode.heading}"`
              );
            }
          }
        }
      }
    }
  }

  // Pass 2: Omitted Essential Definitions, Formulas & Process Verification (Detailed/Comprehensive)
  if (summaryLevel !== 'short') {
    const renderedTermsLower = new Set(importantDefinitions.map((d) => d.term.toLowerCase()));
    for (const def of profile.definitions) {
      if (def.salience < 1.25) continue;
      if (renderedTermsLower.has(def.term.toLowerCase())) continue;
      const inPool = isRedundantAgainstPool(
        `${def.term} ${def.rawDefinition}`,
        contentTokens(`${def.term} ${def.rawDefinition}`),
        usedPool,
        0.65,
        0.82
      );
      if (!inPool) {
        importantDefinitions.push({
          term: sanitizeLabel(def.term),
          definition: condenseAndSanitize(def.definition),
          origin: def.origin,
        });
        renderedTermsLower.add(def.term.toLowerCase());
        markUsed(def.sourceText);
        validationNotes.push(`Recovered omitted definition: ${def.term}`);
      }
    }

    const renderedExprs = new Set(formulasOrFrameworks.map((f) => f.expressionOrStructure.toLowerCase()));
    for (const f of profile.formulas) {
      const exprClean = sanitizeLabel(f.expressionOrStructure);
      if (!exprClean || renderedExprs.has(exprClean.toLowerCase())) continue;
      formulasOrFrameworks.push({
        name: sanitizeLabel(f.name),
        expressionOrStructure: exprClean,
        usage: condenseAndSanitize(f.usage, { preserveFormula: true }),
        ...(f.variables.length > 0
          ? {
              variables: f.variables.map((v) => ({
                symbol: sanitizeLabel(v.symbol),
                meaning: sanitizeLabel(v.meaning),
              })),
            }
          : {}),
      });
      renderedExprs.add(exprClean.toLowerCase());
      validationNotes.push(`Recovered omitted formula/principle: ${f.name}`);
    }

    // Also recover omitted programming operators/constructs in Pass 2 without duplicating already-rendered examples
    if ((profile.programmingConcepts?.length ?? 0) > 0) {
      const renderedTextSoFar = [
        ...mainConcepts.flatMap((c) => [
          ...c.sourcePoints,
          ...(c.examples || []),
          ...(c.subsections?.flatMap((s) => s.points) || []),
        ]),
        ...relevantExamples.map((e) => e.example),
        ...importantDefinitions.map((d) => `${d.term} ${d.definition}`),
      ]
        .join(' ')
        .toLowerCase();
      for (const pc of profile.programmingConcepts) {
        const pcFp = normalizedFingerprint(pc.explanation);
        if (renderedExampleFps.has(pcFp)) continue;
        const exprToken = (pc.codeOrExpression || pc.concept).toLowerCase();
        if (exprToken.length >= 2 && renderedTextSoFar.includes(exprToken)) continue;
        const targetConcept = mainConcepts.find(
          (mc) => pc.sectionHeading && mc.heading.toLowerCase() === pc.sectionHeading.toLowerCase()
        );
        const line = condenseAndSanitize(pc.explanation, { preserveFormula: true });
        if (!line || renderedExampleFps.has(normalizedFingerprint(line))) continue;
        if (
          isRedundantAgainstPool(
            pc.explanation,
            contentTokens(pc.explanation),
            usedPool,
            0.65,
            0.82
          )
        ) {
          continue;
        }
        if (targetConcept && targetConcept.sourcePoints.length < 8) {
          const alreadyInSection = targetConcept.sourcePoints.some(
            (sp) =>
              normalizedFingerprint(sp).includes(pcFp) ||
              tokenSimilarity(contentTokens(pc.explanation), contentTokens(sp)).containment >= 0.78
          );
          if (alreadyInSection) continue;
          targetConcept.sourcePoints.push(line);
          renderedExampleFps.add(pcFp);
          renderedExampleFps.add(normalizedFingerprint(line));
          markUsed(pc.explanation);
          validationNotes.push(`Preserved programming concept: ${pc.concept}`);
        } else if (relevantExamples.length < 12) {
          relevantExamples.push({
            title: sanitizeLabel(pc.concept),
            example: line,
            origin: 'source',
          });
          renderedExampleFps.add(pcFp);
          renderedExampleFps.add(normalizedFingerprint(line));
          markUsed(pc.explanation);
          validationNotes.push(`Preserved programming construct: ${pc.concept}`);
        }
      }
    }
  }

  // Pass 3: Recurring concept-cluster verification
  if (summaryLevel !== 'short') {
    const renderedCorpusTokens = contentTokens(
      [
        topicOverview,
        ...mainConcepts.flatMap((c) => [
          c.heading,
          ...c.sourcePoints,
          ...(c.subsections?.flatMap((s) => [
            s.heading,
            ...s.points,
            ...(s.nestedSubsections?.flatMap((n) => [n.heading, ...n.points]) ?? []),
          ]) ?? []),
        ]),
        ...importantDefinitions.map((d) => `${d.term} ${d.definition}`),
        ...classificationsAndTypes.flatMap((c) => [c.topic, ...c.types.map((t) => `${t.name} ${t.explanation}`)]),
        ...processesAndMechanisms.flatMap((p) => p.steps),
        ...formulasOrFrameworks.map((f) => `${f.name} ${f.expressionOrStructure} ${f.usage}`),
        ...importantFacts,
      ].join(' ')
    );

    for (const cluster of profile.conceptClusters) {
      if (cluster.coreTokens.length < 2) continue;
      if (/^(?:change|system|process|value|rate|level|form|type|part|work|study|studies|effect|factor|aspect)$/i.test(cluster.conceptLabel)) {
        continue;
      }
      const coveredTokens = cluster.coreTokens.filter((t) => renderedCorpusTokens.has(t)).length;
      if (coveredTokens >= Math.min(2, cluster.coreTokens.length)) continue;

      const bestClusterUnits = dedupedUnits
        .filter(
          (u) =>
            cluster.unitIndices.includes(u.orderIndex) &&
            !isRedundantAgainstPool(u.formattedText, u.tokens, usedPool, 0.58, 0.78, 2)
        )
        .sort((a, b) => b.score - a.score)
        .slice(0, summaryLevel === 'comprehensive' ? 3 : 2)
        .sort((a, b) => a.orderIndex - b.orderIndex);

      if (bestClusterUnits.length === 0) continue;

      const synthesized = synthesizeAcademicParagraphs(bestClusterUnits, summaryLevel, {
        maxSentences: summaryLevel === 'comprehensive' ? 3 : 2,
        maxParagraphs: 1,
        definitions: profile.definitions,
        sanitizeFn: sanitizeOut,
      });

      if (synthesized.length > 0) {
        const homeHeading = bestClusterUnits[0]?.sectionHeading;
        const targetConcept = mainConcepts.find((mc) =>
          homeHeading
            ? mc.heading.toLowerCase() === homeHeading.toLowerCase()
            : cluster.sectionHeadings.some((sh) => sh.toLowerCase() === mc.heading.toLowerCase())
        );
        if (targetConcept) {
          for (const s of synthesized) {
            if (!targetConcept.sourcePoints.includes(s)) {
              targetConcept.sourcePoints.push(s);
            }
          }
        } else {
          mainConcepts.push({
            heading: sanitizeLabel(cluster.conceptLabel),
            sourcePoints: synthesized,
            aiClarification: '',
          });
        }
        bestClusterUnits.forEach((u) => markUsed(u.formattedText, u.tokens));
        cluster.coreTokens.forEach((t) => renderedCorpusTokens.add(t));
        validationNotes.push(`Added omitted core concept: ${cluster.conceptLabel}`);
      }
    }
  }

  // Pass 4: Deduplication Cleanup + Post-Repair Final Re-Validation
  const dedupeList = (items: string[]): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of items) {
      const fp = normalizedFingerprint(item);
      if (!fp || seen.has(fp)) continue;
      seen.add(fp);
      out.push(item);
    }
    return out;
  };
  for (const mc of mainConcepts) {
    mc.sourcePoints = dedupeList(mc.sourcePoints);
  }
  const dedupedFacts = dedupeList(importantFacts);
  importantFacts.splice(0, importantFacts.length, ...dedupedFacts);
  const dedupedRev = dedupeList(revisionNotes);
  revisionNotes.splice(0, revisionNotes.length, ...dedupedRev);

  // Re-evaluate post-repair missing topics strictly across counted substantive topics (guarantee covered <= considered)
  const postRepairMissingTopics: string[] = [];
  const renderedHeadingLookup = new Set<string>([
    ...Array.from(coveredSectionTitles),
    ...mainConcepts.map((c) => c.heading.toLowerCase()),
    ...classificationsAndTypes.map((c) => c.topic.toLowerCase()),
    ...processesAndMechanisms.map((p) => p.heading.toLowerCase()),
  ]);
  const coveredSubstantiveTopics = new Set<string>();
  for (const topicNode of hierarchy.topics) {
    if (topicNode.units.length < 2) continue;
    const lowerHeading = topicNode.heading.toLowerCase();
    const allUnitsNowCovered = topicNode.units.every(
      (u) =>
        classificationFingerprints.has(u.fingerprint) ||
        isRedundantAgainstPool(u.formattedText, u.tokens, usedPool, 0.6, 0.8)
    );
    const covered =
      renderedHeadingLookup.has(lowerHeading) ||
      allUnitsNowCovered ||
      classificationsAndTypes.some(
        (c) =>
          lowerHeading.includes(c.topic.toLowerCase()) ||
          c.types.some((t) => lowerHeading.includes(t.name.toLowerCase()))
      );
    if (!covered) {
      postRepairMissingTopics.push(topicNode.heading);
    } else {
      coveredSubstantiveTopics.add(lowerHeading);
    }
  }

  // Filter out false missing categories if they received an explanation via definition or concept synthesis
  const trulyMissingCategories = remainingMissingCategories.filter((catName) => {
    const catLower = catName.toLowerCase();
    const explainedInCls = classificationsAndTypes.some((c) =>
      c.types.some((t) => t.name.toLowerCase() === catLower && !isMissingTypeExplanation(t.explanation))
    );
    const explainedInDefs = importantDefinitions.some((d) => d.term.toLowerCase() === catLower);
    return !explainedInCls && !explainedInDefs;
  });

  // Honest completeness notices (non-contradictory, without filenames or page numbers)
  const noticeParts: string[] = [];
  if (profile.quality.isBrief) {
    noticeParts.push(
      'This material is brief, so only directly supported sections are shown.'
    );
  } else if (profile.quality.lowClarity && mainConcepts.length === 0) {
    noticeParts.push(
      'Parts of the material contain irregular formatting or fragments; only clearly readable statements were included.'
    );
  }
  if (trulyMissingCategories.length > 0) {
    const listed = trulyMissingCategories.slice(0, 4).join(', ');
    noticeParts.push(
      `The study notes briefly name ${listed} without providing a separate detailed explanation.`
    );
    validationNotes.push(
      `Unexplained named categories: ${trulyMissingCategories.join(', ')}`
    );
  }

  const sourceNotice = noticeParts.length > 0 ? noticeParts.join(' ') : undefined;

  const preRepairSummary: Omit<StructuredSummary, 'markdown' | 'wordCount'> = {
    title: resolvedTitle,
    subjectArea: profile.subjectArea,
    summaryLevel,
    topicOverview,
    mainConcepts,
    importantDefinitions,
    classificationsAndTypes,
    characteristicsAndExplanations,
    keyTerminology,
    difficultConceptExplanations,
    importantFacts,
    relevantExamples,
    formulasOrFrameworks,
    processesAndMechanisms,
    importantDistinctions,
    finalRecap,
    ...(sourceNotice ? { sourceNotice } : {}),
    comparisonTables,
    visualDiagrams: [],
    visualAids: [],
    revisionNotes,
    keyTakeaways,
    validationReport: {
      isComplete: postRepairMissingTopics.length === 0 && trulyMissingCategories.length === 0,
      sectionsConsidered: substantiveSectionsConsidered,
      sectionsCovered: Math.min(substantiveSectionsConsidered, coveredSubstantiveTopics.size),
      classificationsCovered: classificationsAndTypes.reduce(
        (sum, c) => sum + c.types.length,
        0
      ),
      missingTopics: postRepairMissingTopics,
      notes: validationNotes,
    },
    chunkCount: profile.chunks.length,
    generatedAt: new Date().toISOString(),
    generationMode: 'extractive',
  };

  const basePreCount = verifyAndRepairStructuredSummary(profile, preRepairSummary, {
    extraNotes: validationNotes,
    sectionsConsideredFloor: substantiveSectionsConsidered,
    sectionsCoveredFloor: coveredSubstantiveTopics.size,
  });

  const condensedWordCount = computeRenderedSummaryWordCount(basePreCount);

  const baseSummary: Omit<StructuredSummary, 'markdown'> = {
    ...basePreCount,
    wordCount: condensedWordCount,
  };

  const { visualAids, visualDiagrams } = evaluateVisualLearningNeeds(baseSummary);

  const combinedVisualAids = [...visualAids];
  const hasCuratedOrRasterImage = combinedVisualAids.some(
    (v) => Boolean(v.imageDataUrl) && v.imageDataUrl.length > 0
  );

  if ((!hasCuratedOrRasterImage || combinedVisualAids.length === 0) && baseSummary.mainConcepts.length > 0 && baseSummary.wordCount >= 40) {
    const textCorpus = [
      baseSummary.title,
      baseSummary.topicOverview,
      ...baseSummary.mainConcepts.map((c) => c.heading),
      ...baseSummary.importantDefinitions.map((d) => d.term),
    ].join('\n');

    const bundle = HybridVisualEngine.generateVisualBundleSync(textCorpus, baseSummary.subjectArea, 2);
    for (const rendered of bundle) {
      if (!rendered.imageUrl) continue;
      // Avoid duplicating an image already added by evaluateVisualLearningNeeds
      const alreadyIncluded = combinedVisualAids.some(
        (existing) =>
          (existing.imageDataUrl && existing.imageDataUrl === rendered.imageUrl) ||
          existing.conceptTitle.toLowerCase() === rendered.title.toLowerCase()
      );
      if (alreadyIncluded) continue;

      const visualTypeMapped: SummaryVisualAid['visualType'] =
        rendered.visualType === 'process_flowchart'
          ? 'process_sequence'
          : rendered.visualType === 'historical_scene'
            ? 'timeline'
            : rendered.visualType === 'business_economic_visualization' ||
                rendered.visualType === 'mathematical_graph' ||
                rendered.visualType === 'statistical_chart'
              ? 'chart'
              : rendered.modality === 'photography'
                ? 'illustration'
                : 'diagram';

      const newAid: SummaryVisualAid = {
        id: `universal-aid-${combinedVisualAids.length}-${rendered.visualType}`,
        targetSection: combinedVisualAids.some((v) => v.targetSection === 'overview') ? 'concepts' : 'overview',
        targetIndex: 0,
        conceptTitle: rendered.title,
        subjectDiscipline: rendered.specification.discipline.replace(/_/g, ' '),
        visualType: visualTypeMapped,
        necessityReason: rendered.specification.educationalObjective,
        visualScore: Math.round(rendered.specification.confidence * 100),
        caption: rendered.caption,
        generationPrompt: rendered.specification.educationalObjective,
        verifiedLabels:
          rendered.labelDetails && rendered.labelDetails.length > 0
            ? rendered.labelDetails
            : rendered.specification.requiredLabels.map((lbl) => ({
                label: lbl,
                detail: 'Core academic component',
              })),
        aspectRatio: '16:9',
        imageDataUrl: rendered.imageUrl,
        resolution: '1K',
        exactResolution: rendered.exactResolution || (rendered.modality === 'photography' ? '1376x768' : '1024x1024'),
        modelUsed: 'Brainstine Universal Visual Learning Engine',
        generatedAt: rendered.generatedAt,
        license: rendered.license || 'Open Academic Curriculum Asset',
        attribution: rendered.attribution || 'Brainstine Educational Visual Engine',
        modality: rendered.modality === 'photography' ? 'photography' : 'diagram',
      };

      if (rendered.modality === 'photography') {
        combinedVisualAids.unshift(newAid);
      } else {
        combinedVisualAids.push(newAid);
      }
      if (combinedVisualAids.length >= 4) break;
    }
  }

  return sanitizeStructuredSummary({
    ...baseSummary,
    visualDiagrams,
    visualAids: combinedVisualAids,
    markdown: buildDocumentSummaryMarkdown(baseSummary),
  });
}

function detectSentenceContradictions(
  summaryText: string,
  profile: DocumentIntelligenceProfile
): string[] {
  const contradictions: string[] = [];
  const sentences = summaryText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 24 && !/\b(?:whereas|while|unlike|contrast|except|alternatively)\b/i.test(s));

  const antonymPairs: Array<[RegExp, RegExp, string]> = [
    [/\b(?:increase|increases|increased|increasing|elevate|elevates|elevated|raises|higher)\b/i, /\b(?:decrease|decreases|decreased|decreasing|reduce|reduces|reduced|lowers|lower)\b/i, 'directionality (increase vs decrease)'],
    [/\b(?:require|requires|required|depends on|dependent on)\b/i, /\b(?:does not require|do not require|independent of|without requiring|unnecessary)\b/i, 'dependency requirement'],
    [/\b(?:can never|cannot|impossible|prohibited|inhibits|blocks|prevents)\b/i, /\b(?:enables|allows|always|promotes|triggers)\b/i, 'causal polarity'],
    [/\b(?:is defined as|is)\s+(?:a|the)\s+[^.]*\b(?:passive|reversible|isothermal|chemical)\b/i, /\b(?:active|irreversible|adiabatic|electrical)\b/i, 'categorical property'],
  ];

  const negationPhraseRx =
    /\b(?:cannot|can never|can not|does not|do not|is not|are not|unable to|fails to|never)\s+([a-z]{4,})\b/g;

  for (const sSent of sentences) {
    if (contradictions.length >= 4) break;
    const sLower = sSent.toLowerCase();
    const sToks = contentTokens(sLower);
    if (sToks.size < 3) continue;

    for (const unit of profile.units) {
      const uLower = unit.formattedText.toLowerCase();
      if (/\b(?:whereas|while|unlike|contrast|except)\b/i.test(uLower)) continue;
      const uToks = unit.tokens;
      let sharedSpecific = 0;
      for (const tok of sToks) {
        if (tok.length >= 5 && uToks.has(tok)) sharedSpecific++;
      }
      if (sharedSpecific < 3) continue;

      const sim = tokenSimilarity(sToks, uToks);
      if (sim.jaccard < 0.28) continue;

      let flagged = false;
      for (const [rxA, rxB, label] of antonymPairs) {
        const sHasA = rxA.test(sLower) && !rxB.test(sLower);
        const sHasB = rxB.test(sLower) && !rxA.test(sLower);
        const uHasA = rxA.test(uLower) && !rxB.test(uLower);
        const uHasB = rxB.test(uLower) && !rxA.test(uLower);
        if ((sHasA && uHasB) || (sHasB && uHasA)) {
          contradictions.push(
            `Potential ${label} conflict with source: "${sSent.slice(0, 90)}"`
          );
          flagged = true;
          break;
        }
      }

      if (!flagged) {
        for (const match of sLower.matchAll(negationPhraseRx)) {
          const targetVerb = match[1];
          const escapedVerb = targetVerb.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const affirmativeInSource = new RegExp(`\\b${escapedVerb}\\b`, 'i').test(uLower);
          const negatedInSource = new RegExp(
            `\\b(?:cannot|can never|can not|does not|do not|is not|are not|unable to|fails to|never)\\s+${escapedVerb}\\b`,
            'i'
          ).test(uLower);
          if (affirmativeInSource && !negatedInSource) {
            contradictions.push(
              `Potential negation polarity conflict with source: "${sSent.slice(0, 90)}"`
            );
            flagged = true;
            break;
          }
        }
      }

      if (!flagged) {
        for (const match of uLower.matchAll(negationPhraseRx)) {
          const targetVerb = match[1];
          const escapedVerb = targetVerb.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const affirmativeInSummary = new RegExp(`\\b${escapedVerb}\\b`, 'i').test(sLower);
          const negatedInSummary = new RegExp(
            `\\b(?:cannot|can never|can not|does not|do not|is not|are not|unable to|fails to|never)\\s+${escapedVerb}\\b`,
            'i'
          ).test(sLower);
          if (affirmativeInSummary && !negatedInSummary) {
            contradictions.push(
              `Potential negation polarity conflict with source: "${sSent.slice(0, 90)}"`
            );
            break;
          }
        }
      }
    }
  }
  return Array.from(new Set(contradictions));
}

export function isBrokenOrIncompleteSentence(rawText: string): boolean {
  const text = (rawText || '').trim();
  if (!text) return false;
  if (text.length < 10) return false;

  // Dangling trailing continuation punctuation or mid-word hyphenation cut
  if (/[,;:\-–—(]\s*$/.test(text) && !/\*\*|\-\-$/.test(text)) {
    return true;
  }

  // Unbalanced parentheses or square brackets
  const openParens = (text.match(/\(/g) || []).length;
  const closeParens = (text.match(/\)/g) || []).length;
  if (openParens !== closeParens) return true;
  const openBrackets = (text.match(/\[/g) || []).length;
  const closeBrackets = (text.match(/\]/g) || []).length;
  if (openBrackets !== closeBrackets) return true;

  // Trailing ellipsis cut off mid-thought
  if (/\.\.\.\s*$/.test(text)) return true;

  // Dangling incomplete clause word at end of sentence (ignoring math assignments like "a = b + c")
  const withoutTrailingDot = text.replace(/[.!?]+\s*$/, '').trim();
  if (!withoutTrailingDot) return false;

  const endsInMathVar = /(?:=|->|=>|\+|\*|\*\*|\/\/|%)\s*[a-z]\s*$/i.test(withoutTrailingDot);
  const endsInValidEqualTo = /\bequal\s+to\s*$/i.test(withoutTrailingDot);
  if (!endsInMathVar && !endsInValidEqualTo) {
    if (
      /\b(?:and|or|but|of|the|an|as|to|for|with|in|on|by|from|into|than|whereas|because|since|which|that|such|including|using|called|known|defined|where|while|when|via|between|among)\s*$/i.test(
        withoutTrailingDot
      )
    ) {
      return true;
    }
    if (/\s+a\s*$/i.test(withoutTrailingDot) && !/\b(?:Option|Type|Class|Grade|Vitamin)\s+a\s*$/i.test(withoutTrailingDot)) {
      return true;
    }
  }

  return false;
}

export function repairSentenceFromProfile(
  brokenText: string,
  profile: DocumentIntelligenceProfile,
  sanitizeOutFn: (text: string) => string
): string | null {
  const cleanedRaw = (brokenText || '').trim();
  if (!cleanedRaw) return null;

  const prefixNorm = cleanedRaw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
  const brokenTokens = contentTokens(cleanedRaw);

  let bestUnit: AnalyzedUnit | null = null;
  let bestScore = 0;

  for (const unit of profile.units) {
    const uNorm = unit.formattedText
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    let score = 0;
    if (prefixNorm.length >= 16 && uNorm.startsWith(prefixNorm)) {
      score = 1.0;
    } else if (brokenTokens.size >= 2) {
      const sim = tokenSimilarity(brokenTokens, unit.tokens);
      score = sim.containment * 0.65 + sim.jaccard * 0.35;
    }
    if (score > bestScore) {
      bestScore = score;
      bestUnit = unit;
    }
  }

  if (bestUnit && bestScore >= 0.45) {
    const candidate = sanitizeOutFn(bestUnit.formattedText);
    if (candidate && !isBrokenOrIncompleteSentence(candidate)) {
      return candidate;
    }
  }

  // Fallback clause recovery: close balanced parens or trim trailing dangling connector cleanly
  let patched = cleanedRaw.replace(/[,;:\-–—(\[]+\s*$/, '').trim();
  patched = patched.replace(
    /\s+\b(?:and|or|but|of|the|a|an|as|to|for|with|in|on|by|from|into|than|whereas|because|since|which|that|such|including|using|called|known|defined|where|while|when|via|between|among)\s*\.?\s*$/i,
    ''
  ).trim();
  if (patched.length >= 18 && !/[.!?]$/.test(patched)) {
    patched = `${patched}.`;
  }
  if (patched && patched.length >= 18 && !isBrokenOrIncompleteSentence(patched)) {
    return patched;
  }

  return null;
}

export function verifyAndRepairStructuredSummary<
  T extends Omit<StructuredSummary, 'id' | 'userId' | 'materialId' | 'markdown' | 'createdAt' | 'updatedAt' | 'wordCount'> & {
    wordCount?: number;
    markdown?: string;
  }
>(
  profile: DocumentIntelligenceProfile,
  summary: T,
  options?: {
    extraNotes?: string[];
    sectionsConsideredFloor?: number;
    sectionsCoveredFloor?: number;
  }
): T {
  const summaryLevel = summary.summaryLevel;
  const isShort = summaryLevel === 'short';
  const hierarchy = reconstructKnowledgeHierarchy(profile);

  const sanitizeLabel = (text: string) =>
    formatScientificText(sanitizeSummaryText(text)).replace(/[.]+$/, '').trim();
  const sanitizeOut = (text: string) => {
    const base = formatScientificText(sanitizeSummaryText(text));
    return summaryLevel === 'simple' || summaryLevel === 'short'
      ? simplifyAcademicLanguage(base, profile.definitions)
      : base;
  };
  const condenseAndSanitize = (
    text: string,
    opts?: { preserveContrast?: boolean; preserveFormula?: boolean }
  ) => sanitizeOut(condenseAcademicSentence(text, summaryLevel, opts));

  const cleanCell = (val: string) => formatScientificText(sanitizeSummaryText(val));

  const mainConcepts = (summary.mainConcepts || []).map((c) => ({
    ...c,
    sourcePoints: [...(c.sourcePoints || [])],
    ...(c.examples ? { examples: [...c.examples] } : {}),
    ...(c.subsections
      ? {
          subsections: c.subsections.map((s) => ({
            ...s,
            points: [...(s.points || [])],
            ...(s.nestedSubsections
              ? {
                  nestedSubsections: s.nestedSubsections.map((n) => ({
                    ...n,
                    points: [...(n.points || [])],
                  })),
                }
              : {}),
          })),
        }
      : {}),
  }));
  const importantDefinitions = (summary.importantDefinitions || []).map((d) => ({ ...d }));
  const classificationsAndTypes = (summary.classificationsAndTypes || []).map((g) => ({
    ...g,
    types: g.types.map((t) => ({ ...t })),
  }));
  const characteristicsAndExplanations = (summary.characteristicsAndExplanations || []).map((ch) => ({
    ...ch,
    points: [...ch.points],
  }));
  const processesAndMechanisms = (summary.processesAndMechanisms || []).map((p) => ({
    ...p,
    steps: [...p.steps],
  }));
  const comparisonTables = (summary.comparisonTables || []).map((tbl) => ({
    ...tbl,
    headers: [...tbl.headers],
    rows: tbl.rows.map((r) => ({ criterion: r.criterion, values: [...r.values] })),
  }));
  const relevantExamples = (summary.relevantExamples || []).map((e) => ({ ...e }));
  const importantFacts = [...(summary.importantFacts || [])];
  const importantDistinctions = (summary.importantDistinctions || []).map((d) => ({ ...d }));
  const keyTakeaways = [...(summary.keyTakeaways || [])];
  const finalRecap = [...(summary.finalRecap || [])];
  let topicOverview = summary.topicOverview || '';

  const repairNotes: string[] = [...(options?.extraNotes || [])];

  if (!isShort) {
    // 1. Repair missing substantive topics & explicit Depth 2/3 subtopics from KnowledgeHierarchy
    const coveredHeadingsLower = new Set([
      ...mainConcepts.map((c) => c.heading.toLowerCase()),
      ...classificationsAndTypes.map((c) => c.topic.toLowerCase()),
      ...processesAndMechanisms.map((p) => p.heading.toLowerCase()),
    ]);
    for (const topicNode of hierarchy.topics) {
      if (topicNode.units.length < 2) continue;
      const lowerHeading = sanitizeLabel(topicNode.heading).toLowerCase();
      const parentConcept = mainConcepts.find(
        (mc) =>
          mc.heading.toLowerCase() === lowerHeading ||
          mc.heading.toLowerCase().includes(lowerHeading) ||
          lowerHeading.includes(mc.heading.toLowerCase())
      );
      const coveredElsewhere =
        coveredHeadingsLower.has(lowerHeading) ||
        Array.from(coveredHeadingsLower).some(
          (h) => h.includes(lowerHeading) || lowerHeading.includes(h)
        );

      if (!parentConcept && !coveredElsewhere) {
        const recBudget = summaryLevel === 'comprehensive' ? 5 : summaryLevel === 'simple' ? 2 : 3;
        const topRecUnits = [...topicNode.units]
          .sort((a, b) => b.score - a.score)
          .slice(0, Math.max(recBudget, topicNode.subtopics.length * 2))
          .sort((a, b) => a.orderIndex - b.orderIndex);
        const built = buildSectionPointsAndSubsections(
          topRecUnits,
          summaryLevel,
          profile.definitions,
          recBudget,
          sanitizeOut,
          sanitizeLabel,
          topicNode
        );
        if (built.sourcePoints.length > 0 || built.subsections.length > 0) {
          mainConcepts.push({
            heading: sanitizeLabel(topicNode.heading),
            sourcePoints: built.sourcePoints,
            aiClarification: '',
            ...(built.subsections.length > 0 ? { subsections: built.subsections } : {}),
          });
          coveredHeadingsLower.add(lowerHeading);
          repairNotes.push(`Repaired omitted topic: ${topicNode.heading}`);
        }
      } else if (parentConcept) {
        // Check omitted explicit subtopics under this existing topic
        for (const sub of topicNode.subtopics) {
          if (!sub.isExplicit || !sub.heading || sub.units.length === 0) continue;
          const subLabel = sanitizeLabel(sub.heading);
          const subLower = subLabel.toLowerCase();
          parentConcept.subsections = parentConcept.subsections || [];
          const hasSub = parentConcept.subsections.some(
            (s) => s.heading.toLowerCase() === subLower || s.heading.toLowerCase().includes(subLower)
          );
          if (!hasSub) {
            const pts = synthesizeAcademicParagraphs(sub.units.slice(0, summaryLevel === 'comprehensive' ? 4 : 2), summaryLevel, {
              maxSentences: summaryLevel === 'comprehensive' ? 4 : 2,
              maxParagraphs: summaryLevel === 'comprehensive' ? 2 : 1,
              definitions: profile.definitions,
              sanitizeFn: sanitizeOut,
            });
            if (pts.length > 0) {
              parentConcept.subsections.push({ heading: subLabel, points: pts });
              repairNotes.push(`Repaired omitted subtopic "${subLabel}" under "${parentConcept.heading}"`);
            }
          }
        }
      }
    }

    // 2. Repair omitted or step-truncated ordered processes (skipring non-process classification lists already rendered in classificationsAndTypes)
    const repairClsPool = classificationsAndTypes.flatMap((c) =>
      c.types.map((t) => ({ fp: normalizedFingerprint(t.explanation), tokens: contentTokens(`${t.name} ${t.explanation}`) }))
    );
    for (const proc of profile.processes) {
      if (proc.steps.length < 2) continue;
      const clsOverlapCount = proc.steps.filter((s) =>
        isRedundantAgainstPool(s.rawText, contentTokens(s.rawText), repairClsPool, 0.55, 0.72)
      ).length;
      if (proc.steps.length >= 3 && clsOverlapCount / proc.steps.length >= 0.5) continue;

      const procTitle = sanitizeLabel(proc.heading);
      const procLower = procTitle.toLowerCase();
      const firstStepTokens = contentTokens(proc.steps[0]?.text || '');

      const matchIdx = processesAndMechanisms.findIndex((p) => {
        const pLower = p.heading.toLowerCase();
        if (pLower === procLower || pLower.includes(procLower) || procLower.includes(pLower)) return true;
        if (p.steps.length > 0 && firstStepTokens.size >= 2) {
          const sim = tokenSimilarity(firstStepTokens, contentTokens(p.steps[0]));
          return sim.jaccard >= 0.45 || sim.containment >= 0.65;
        }
        return false;
      });

      if (matchIdx === -1) {
        processesAndMechanisms.push({
          heading: procTitle,
          steps: proc.steps.map((s) => condenseAndSanitize(s.text, { preserveFormula: true })),
        });
        repairNotes.push(`Restored omitted process "${procTitle}" (${proc.steps.length} steps)`);
      } else if (processesAndMechanisms[matchIdx].steps.length < proc.steps.length) {
        processesAndMechanisms[matchIdx] = {
          heading: processesAndMechanisms[matchIdx].heading || procTitle,
          steps: proc.steps.map((s) => condenseAndSanitize(s.text, { preserveFormula: true })),
        };
        repairNotes.push(
          `Restored complete ${proc.steps.length}-step sequence for "${procTitle}"`
        );
      }
    }

    // 3. Repair missing or row/column-damaged source comparison tables
    for (const srcTable of profile.tables) {
      if (srcTable.headers.length < 2 || srcTable.rows.length < 1) continue;
      const colHeaders = srcTable.headers.slice(1).map(cleanCell).filter(Boolean);
      if (colHeaders.length === 0) continue;

      const canonicalRows = srcTable.rows
        .map((r) => {
          const crit = cleanCell(r[0] || '');
          const vals = colHeaders.map((_, idx) => cleanCell(r[idx + 1] || '—') || '—');
          return { criterion: crit || 'Item', values: vals };
        })
        .filter((r) => r.criterion.length > 0 && r.values.some((v) => v !== '—'));

      if (canonicalRows.length === 0) continue;

      const col0Header = cleanCell(srcTable.headers[0]);
      const baseTitle = cleanCell(srcTable.title) || 'Structured Comparison';
      const canonicalTable: ComparisonTable = {
        title:
          col0Header && !baseTitle.toLowerCase().includes(col0Header.toLowerCase()) && /^(?:Structured|Tabular)/i.test(baseTitle)
            ? `${baseTitle} (${col0Header})`
            : baseTitle,
        ...(col0Header && !/^criterion$/i.test(col0Header) ? { criterionHeader: col0Header } : {}),
        headers: colHeaders,
        rows: canonicalRows,
        ...(col0Header && !/^criterion$/i.test(col0Header) ? { caption: `Grouped by ${col0Header}` } : {}),
      };

      const existingIdx = comparisonTables.findIndex((t) => {
        const headersMatch =
          t.headers.length >= colHeaders.length &&
          colHeaders.every((ch) =>
            t.headers.some((th) => th.toLowerCase().includes(ch.toLowerCase()) || ch.toLowerCase().includes(th.toLowerCase()))
          );
        const titleMatch =
          t.title.toLowerCase() === canonicalTable.title.toLowerCase() ||
          t.title.toLowerCase().includes(colHeaders.join(' ').toLowerCase());
        return headersMatch || titleMatch;
      });

      if (existingIdx === -1) {
        comparisonTables.unshift(canonicalTable);
        repairNotes.push(`Restored omitted comparison table: ${canonicalTable.title}`);
      } else {
        const existingTbl = comparisonTables[existingIdx];
        const rowTruncated = existingTbl.rows.length < canonicalRows.length;
        const headerDamaged = existingTbl.headers.length < colHeaders.length;
        const cellDamaged = existingTbl.rows.some(
          (r) => !r.criterion || r.values.length < colHeaders.length || r.values.some((v) => !v.trim())
        );
        if (rowTruncated || headerDamaged || cellDamaged) {
          comparisonTables[existingIdx] = canonicalTable;
          repairNotes.push(
            `Repaired truncated/damaged comparison table "${canonicalTable.title}" (${canonicalRows.length} rows)`
          );
        }
      }
    }

    // 4. Repair dropped Advantages & Disadvantages polarities
    if ((profile.advantagesDisadvantages?.length ?? 0) > 0) {
      for (const item of profile.advantagesDisadvantages) {
        const topicClean = sanitizeLabel(item.topic);
        const polarityWord = item.kind === 'advantage' ? 'advantage' : 'disadvantage';
        const prefixLabel = item.kind === 'advantage' ? 'Advantages:' : 'Disadvantages:';
        const itemFp = normalizedFingerprint(item.statement);
        const topicTokens = contentTokens(topicClean);

        const targetGroupIdx = characteristicsAndExplanations.findIndex((grp) => {
          const gLower = grp.topic.toLowerCase();
          if (gLower.includes(topicClean.toLowerCase()) || topicClean.toLowerCase().includes(gLower.replace(/\s*—\s*advantages.*$/i, ''))) {
            return true;
          }
          if (topicTokens.size >= 1) {
            return Array.from(topicTokens).every((tok) => gLower.includes(tok));
          }
          return false;
        });

        const hasPolarityInGroup =
          targetGroupIdx >= 0 &&
          characteristicsAndExplanations[targetGroupIdx].points.some(
            (pt) =>
              new RegExp(`^${polarityWord}s?\\s*:`, 'i').test(pt) ||
              normalizedFingerprint(pt) === itemFp ||
              tokenSimilarity(contentTokens(item.statement), contentTokens(pt)).containment >= 0.72
          );

        if (!hasPolarityInGroup) {
          const cleanStmt = condenseAndSanitize(item.statement, { preserveContrast: true });
          if (cleanStmt) {
            const stripPrefixRx =
              item.kind === 'advantage'
                ? /^advantages?\s+(?:of\s+[^:]+?\s+(?:include|are)\s+|include\s+|are\s+|:\s*)/i
                : /^disadvantages?\s+(?:of\s+[^:]+?\s+(?:include|are)\s+|include\s+|are\s+|:\s*)/i;
            const stripped = cleanStmt.replace(stripPrefixRx, '').trim();
            const normalizedBody = stripped
              ? stripped.charAt(0).toUpperCase() + stripped.slice(1)
              : cleanStmt;
            const formattedPoint = `${prefixLabel} ${normalizedBody}`;
            if (targetGroupIdx >= 0) {
              characteristicsAndExplanations[targetGroupIdx].points.push(formattedPoint);
            } else {
              characteristicsAndExplanations.push({
                topic: `${topicClean} — Advantages & Disadvantages`,
                points: [formattedPoint],
              });
            }
            repairNotes.push(`Restored omitted ${polarityWord} for "${topicClean}"`);
          }
        }
      }
    }

    // 5. Repair omitted high-salience definitions and unexplained classification members
    const existingTermsLower = new Set(importantDefinitions.map((d) => d.term.toLowerCase()));
    for (const def of profile.definitions) {
      if (def.salience < 1.35 || def.term.length < 3) continue;
      if (existingTermsLower.has(def.term.toLowerCase())) continue;
      const termRx = new RegExp(`\\b${def.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      const alreadyMentioned =
        termRx.test(topicOverview) ||
        mainConcepts.some((c) => c.sourcePoints.some((p) => termRx.test(p)));
      if (!alreadyMentioned) {
        importantDefinitions.push({
          term: sanitizeLabel(def.term),
          definition: condenseAndSanitize(def.definition),
          origin: def.origin,
        });
        existingTermsLower.add(def.term.toLowerCase());
        repairNotes.push(`Restored omitted essential definition: ${def.term}`);
      }
    }

    for (const grp of classificationsAndTypes) {
      for (const t of grp.types) {
        if (!isMissingTypeExplanation(t.explanation)) continue;
        const escaped = t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const unitMatch = profile.units.find(
          (u) =>
            new RegExp(`\\b${escaped}\\b`, 'i').test(u.formattedText) &&
            u.formattedText.length >= t.name.length + 20 &&
            !/\btypes of\b|\bare divided into\b|\bcan be classified as\b/i.test(u.formattedText)
        );
        if (unitMatch) {
          t.explanation = condenseAndSanitize(unitMatch.formattedText);
          repairNotes.push(`Repaired unexplained category "${t.name}" from source explanation`);
        }
      }
    }

    // 6. Deduplicate identical/overlapping examples across mainConcepts.sourcePoints, mainConcepts.examples & relevantExamples
    const seenExampleFps = new Set<string>();
    const seenExampleTokens: Array<{ tokens: Set<string> }> = [];
    for (const mc of mainConcepts) {
      for (const pt of mc.sourcePoints) {
        const fp = normalizedFingerprint(pt);
        if (fp) seenExampleFps.add(fp);
        seenExampleTokens.push({ tokens: contentTokens(pt) });
      }
      if (mc.examples && mc.examples.length > 0) {
        const uniqueSectionExamples: string[] = [];
        for (const ex of mc.examples) {
          const exFp = normalizedFingerprint(ex);
          const exToks = contentTokens(ex);
          const isDupInSectionProse =
            seenExampleFps.has(exFp) ||
            seenExampleTokens.some(
              (s) =>
                exToks.size >= 4 &&
                tokenSimilarity(exToks, s.tokens).containment >= 0.84
            );
          if (isDupInSectionProse) {
            repairNotes.push(`Removed duplicate section example under "${mc.heading}"`);
            continue;
          }
          uniqueSectionExamples.push(ex);
          if (exFp) seenExampleFps.add(exFp);
          seenExampleTokens.push({ tokens: exToks });
        }
        mc.examples = uniqueSectionExamples;
      }
    }

    const dedupedRelevantExamples: RelevantExample[] = [];
    for (const ex of relevantExamples) {
      const exFp = normalizedFingerprint(ex.example);
      const exToks = contentTokens(ex.example);
      const isDuplicate =
        seenExampleFps.has(exFp) ||
        seenExampleTokens.some(
          (s) =>
            exToks.size >= 4 &&
            tokenSimilarity(exToks, s.tokens).containment >= 0.84
        );
      if (isDuplicate) {
        repairNotes.push(`Removed duplicate standalone example: "${ex.title}"`);
        continue;
      }
      dedupedRelevantExamples.push(ex);
      if (exFp) seenExampleFps.add(exFp);
      seenExampleTokens.push({ tokens: exToks });
    }
    relevantExamples.splice(0, relevantExamples.length, ...dedupedRelevantExamples);

    // Ensure programming concepts in profile aren't completely missing from summary
    if ((profile.programmingConcepts?.length ?? 0) > 0) {
      const currentTextLower = [
        topicOverview,
        ...mainConcepts.flatMap((c) => [...c.sourcePoints, ...(c.examples || [])]),
        ...relevantExamples.map((e) => e.example),
      ]
        .join(' ')
        .toLowerCase();
      for (const pc of profile.programmingConcepts) {
        const tokenToCheck = (pc.codeOrExpression || pc.concept).toLowerCase();
        if (tokenToCheck.length >= 2 && currentTextLower.includes(tokenToCheck)) continue;
        const pcFp = normalizedFingerprint(pc.explanation);
        if (seenExampleFps.has(pcFp)) continue;
        const line = condenseAndSanitize(pc.explanation, { preserveFormula: true });
        if (!line) continue;
        const targetConcept = mainConcepts.find(
          (mc) => pc.sectionHeading && mc.heading.toLowerCase() === pc.sectionHeading.toLowerCase()
        );
        if (targetConcept && targetConcept.sourcePoints.length < 10) {
          targetConcept.sourcePoints.push(line);
        } else {
          relevantExamples.push({
            title: sanitizeLabel(pc.concept),
            example: line,
            origin: 'source',
          });
        }
        seenExampleFps.add(pcFp);
        repairNotes.push(`Restored omitted programming concept: ${pc.concept}`);
      }
    }
  }

  // 7. Broken / incomplete sentence scan & automatic repair across ALL modes (including 'short')
  const repairLineIfBroken = (text: string, label: string): string => {
    if (!isBrokenOrIncompleteSentence(text)) return text;
    const repaired = repairSentenceFromProfile(text, profile, sanitizeOut);
    if (repaired && !isBrokenOrIncompleteSentence(repaired)) {
      repairNotes.push(`Repaired broken sentence in ${label}`);
      return repaired;
    }
    return text;
  };

  if (topicOverview) {
    const overviewSents = topicOverview.split(/(?<=[.!?])\s+/);
    topicOverview = overviewSents.map((s) => repairLineIfBroken(s, 'Topic Overview')).join(' ').trim();
  }
  for (const mc of mainConcepts) {
    mc.sourcePoints = mc.sourcePoints.map((pt) => repairLineIfBroken(pt, `Main Concepts (${mc.heading})`));
    if (mc.examples) {
      mc.examples = mc.examples.map((ex) => repairLineIfBroken(ex, `Section Example (${mc.heading})`));
    }
    if (mc.subsections) {
      for (const sub of mc.subsections) {
        sub.points = sub.points.map((pt) => repairLineIfBroken(pt, `Subtopic (${sub.heading})`));
        if (sub.nestedSubsections) {
          for (const nest of sub.nestedSubsections) {
            nest.points = nest.points.map((pt) => repairLineIfBroken(pt, `Nested Subtopic (${nest.heading})`));
          }
        }
      }
    }
  }
  for (const def of importantDefinitions) {
    def.definition = repairLineIfBroken(def.definition, `Definition (${def.term})`);
  }
  for (const ch of characteristicsAndExplanations) {
    ch.points = ch.points.map((pt) => repairLineIfBroken(pt, `Characteristics (${ch.topic})`));
  }
  for (const proc of processesAndMechanisms) {
    proc.steps = proc.steps.map((st, i) => repairLineIfBroken(st, `Process ${proc.heading} Step ${i + 1}`));
  }
  for (const dist of importantDistinctions) {
    dist.comparison = repairLineIfBroken(dist.comparison, `Distinction (${dist.pairTitle})`);
  }
  for (let i = 0; i < importantFacts.length; i++) {
    importantFacts[i] = repairLineIfBroken(importantFacts[i], 'Important Facts');
  }
  for (const ex of relevantExamples) {
    ex.example = repairLineIfBroken(ex.example, `Example (${ex.title})`);
  }
  for (let i = 0; i < keyTakeaways.length; i++) {
    keyTakeaways[i] = repairLineIfBroken(keyTakeaways[i], 'Key Takeaways');
  }
  for (let i = 0; i < finalRecap.length; i++) {
    finalRecap[i] = repairLineIfBroken(finalRecap[i], 'Final Recap');
  }

  const repairedCandidate = {
    ...summary,
    topicOverview,
    mainConcepts,
    importantDefinitions,
    classificationsAndTypes,
    characteristicsAndExplanations,
    processesAndMechanisms,
    comparisonTables,
    relevantExamples,
    importantFacts,
    importantDistinctions,
    keyTakeaways,
    finalRecap,
  };

  const finalAudit = auditSummaryCompleteness(profile, repairedCandidate);
  const considered = Math.max(
    finalAudit.sectionsConsidered,
    options?.sectionsConsideredFloor ?? 0
  );
  const covered = Math.min(
    considered,
    Math.max(finalAudit.sectionsCovered, options?.sectionsCoveredFloor ?? 0)
  );
  const mergedNotes = Array.from(new Set([...repairNotes, ...(finalAudit.notes || [])]));

  const updatedValidation: SummaryValidationReport = {
    isComplete: finalAudit.isComplete,
    sectionsConsidered: considered,
    sectionsCovered: covered,
    classificationsCovered: finalAudit.classificationsCovered,
    missingTopics: finalAudit.missingTopics,
    ...(finalAudit.missingCategories.length > 0 ? { missingCategories: finalAudit.missingCategories } : {}),
    ...(finalAudit.missingSubtopics.length > 0 ? { missingSubtopics: finalAudit.missingSubtopics } : {}),
    ...(finalAudit.missingDefinitions.length > 0 ? { missingDefinitions: finalAudit.missingDefinitions } : {}),
    ...(finalAudit.missingFormulas.length > 0 ? { missingFormulas: finalAudit.missingFormulas } : {}),
    ...(finalAudit.missingRelationships.length > 0 ? { missingRelationships: finalAudit.missingRelationships } : {}),
    ...(finalAudit.inventedClassifications.length > 0
      ? { inventedClassifications: finalAudit.inventedClassifications }
      : {}),
    ...(finalAudit.groupingErrors.length > 0 ? { groupingErrors: finalAudit.groupingErrors } : {}),
    ...(finalAudit.contradictions.length > 0 ? { contradictions: finalAudit.contradictions } : {}),
    notes: mergedNotes,
  };

  return {
    ...repairedCandidate,
    validationReport: updatedValidation,
  };
}

/**
 * Standalone completeness & integrity auditor comparing a generated (or edited) StructuredSummary
 * against the source DocumentIntelligenceProfile & reconstructed KnowledgeHierarchy.
 * Detects omitted topics, Depth 2/3 subtopics, classification members, definitions, formulas,
 * truncated processes, missing/damaged comparison tables, dropped advantages/disadvantages,
 * broken sentences, duplicate examples, cross-section relationships, invented classifications,
 * grouping errors, and contradictions.
 */
export function auditSummaryCompleteness(
  profile: DocumentIntelligenceProfile,
  summary: Pick<
    StructuredSummary,
    | 'summaryLevel'
    | 'topicOverview'
    | 'mainConcepts'
    | 'importantDefinitions'
    | 'classificationsAndTypes'
    | 'processesAndMechanisms'
    | 'formulasOrFrameworks'
    | 'importantFacts'
    | 'revisionNotes'
    | 'keyTakeaways'
  > &
    Partial<
      Pick<
        StructuredSummary,
        'comparisonTables' | 'characteristicsAndExplanations' | 'relevantExamples'
      >
    >
): SummaryValidationReport & {
  missingCategories: string[];
  missingSubtopics: string[];
  missingDefinitions: string[];
  missingFormulas: string[];
  missingRelationships: string[];
  missingTables: string[];
  missingAdvantagesDisadvantages: string[];
  brokenSentences: string[];
  duplicateExamples: string[];
  inventedClassifications: string[];
  groupingErrors: string[];
  contradictions: string[];
} {
  const hierarchy = reconstructKnowledgeHierarchy(profile);
  const notes: string[] = [];
  const missingTopics: string[] = [];
  const missingCategories: string[] = [];
  const missingSubtopics: string[] = [];
  const missingDefinitions: string[] = [];
  const missingFormulas: string[] = [];
  const missingRelationships: string[] = [];
  const missingTables: string[] = [];
  const missingAdvantagesDisadvantages: string[] = [];
  const brokenSentences: string[] = [];
  const duplicateExamples: string[] = [];
  const inventedClassifications: string[] = [];
  const groupingErrors: string[] = [];
  const isShort = summary.summaryLevel === 'short';

  const renderedSectionsText = [
    summary.topicOverview || '',
    ...(summary.mainConcepts || []).flatMap((c) => [
      c.heading,
      ...(c.sourcePoints || []),
      ...(c.examples || []),
      c.aiClarification || '',
      ...(c.subsections?.flatMap((s) => [
        s.heading,
        ...(s.points || []),
        ...(s.nestedSubsections?.flatMap((n) => [n.heading, ...(n.points || [])]) ?? []),
      ]) ?? []),
    ]),
    ...(summary.importantDefinitions || []).map((d) => `${d.term} ${d.definition}`),
    ...(summary.classificationsAndTypes || []).flatMap((c) => [
      c.topic,
      c.overviewStatement || '',
      ...c.types.map((t) => `${t.name} ${t.explanation}`),
    ]),
    ...(summary.characteristicsAndExplanations || []).flatMap((ch) => [ch.topic, ...ch.points]),
    ...(summary.processesAndMechanisms || []).flatMap((p) => [p.heading, ...p.steps]),
    ...(summary.comparisonTables || []).flatMap((t) => [
      t.title,
      ...t.headers,
      ...t.rows.flatMap((r) => [r.criterion, ...r.values]),
    ]),
    ...(summary.relevantExamples || []).map((e) => `${e.title} ${e.example}`),
    ...(summary.formulasOrFrameworks || []).map(
      (f) => `${f.name} ${f.expressionOrStructure} ${f.usage}`
    ),
    ...(summary.importantFacts || []),
    ...(summary.revisionNotes || []),
    ...(summary.keyTakeaways || []),
  ].join(' ');
  const renderedTextCorpus = renderedSectionsText.toLowerCase();

  const sourceFullCorpusLower = [
    ...profile.sections.map((s) => `${s.heading} ${s.units.map((u) => u.formattedText).join(' ')}`),
    ...profile.units.map((u) => u.formattedText),
    ...profile.classifications.flatMap((c) => [c.category, c.overviewStatement, ...c.members]),
  ]
    .join(' ')
    .toLowerCase();

  // 1. Audit classifications, omitted members, invented classifications & grouping errors
  let totalClassificationTypes = 0;
  const sourceMemberToCategory = new Map<string, string[]>();
  for (const cls of profile.classifications) {
    for (const member of cls.types) {
      const mLower = member.name.toLowerCase().trim();
      const arr = sourceMemberToCategory.get(mLower) || [];
      arr.push(cls.category.toLowerCase().trim());
      sourceMemberToCategory.set(mLower, arr);
    }

    const renderedGroup = (summary.classificationsAndTypes || []).find(
      (g) => g.topic.toLowerCase() === cls.category.toLowerCase()
    );
    for (const member of cls.types) {
      const escaped = member.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const memberRx = new RegExp(`\\b${escaped}\\b`, 'i');
      const renderedType = renderedGroup?.types.find(
        (t) => t.name.toLowerCase() === member.name.toLowerCase()
      );
      if (renderedType) {
        totalClassificationTypes++;
        if (isMissingTypeExplanation(renderedType.explanation)) {
          missingCategories.push(`Unexplained category: ${member.name}`);
          notes.push(`Category "${member.name}" lacks a substantive explanation.`);
        }
      } else if (renderedGroup) {
        missingCategories.push(`Missing classification member: ${member.name} (under ${cls.category})`);
        notes.push(`Omitted classification member "${member.name}" under "${cls.category}".`);
      } else if (!memberRx.test(renderedTextCorpus)) {
        missingCategories.push(`Missing classification member: ${member.name} (under ${cls.category})`);
        notes.push(`Omitted classification member "${member.name}" under "${cls.category}".`);
      }
    }
  }

  for (const grp of summary.classificationsAndTypes || []) {
    const grpLower = grp.topic.toLowerCase().trim();
    const grpGrounded =
      profile.classifications.some(
        (c) => c.category.toLowerCase().trim() === grpLower || grpLower.includes(c.category.toLowerCase()) || c.category.toLowerCase().includes(grpLower)
      ) || sourceFullCorpusLower.includes(grpLower);

    if (!grpGrounded && grp.topic.trim().length >= 4) {
      inventedClassifications.push(`Unverified classification category: ${grp.topic}`);
      notes.push(`Classification group "${grp.topic}" is not supported by the source material.`);
    }

    for (const t of grp.types) {
      if (
        isMissingTypeExplanation(t.explanation) &&
        !missingCategories.some((mc) => mc.toLowerCase().includes(t.name.toLowerCase()))
      ) {
        missingCategories.push(`Unexplained category: ${t.name}`);
        notes.push(`Category "${t.name}" under "${grp.topic}" is named without explanation.`);
      }

      const tLower = t.name.toLowerCase().trim();
      const escapedT = tLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const groundedInSource =
        sourceMemberToCategory.has(tLower) ||
        (tLower.length >= 3 && new RegExp(`\\b${escapedT}\\b`, 'i').test(sourceFullCorpusLower));
      if (!groundedInSource) {
        inventedClassifications.push(`Unverified classification member: ${t.name} (under ${grp.topic})`);
        notes.push(`Classification member "${t.name}" does not appear in the source document.`);
      }

      const expectedCategories = sourceMemberToCategory.get(tLower);
      if (
        expectedCategories &&
        expectedCategories.length > 0 &&
        !expectedCategories.some((cat) => grpLower === cat || grpLower.includes(cat) || cat.includes(grpLower))
      ) {
        groupingErrors.push(
          `Misplaced member "${t.name}" placed under "${grp.topic}" instead of "${expectedCategories[0]}"`
        );
        notes.push(
          `Grouping mismatch: "${t.name}" belongs under "${expectedCategories[0]}" rather than "${grp.topic}".`
        );
      }
    }
  }

  // 2. Audit substantive topics & Depth 2/3 subtopics in KnowledgeHierarchy
  const coveredHeadings = new Set<string>([
    ...(summary.mainConcepts || []).map((c) => c.heading.toLowerCase()),
    ...(summary.classificationsAndTypes || []).map((c) => c.topic.toLowerCase()),
    ...(summary.processesAndMechanisms || []).map((p) => p.heading.toLowerCase()),
  ]);

  const renderedCorpusTokens = contentTokens(renderedSectionsText);

  let sectionsConsidered = 0;
  let sectionsCovered = 0;
  for (const topicNode of hierarchy.topics) {
    if (topicNode.units.length === 0) continue;
    sectionsConsidered++;
    const lowerHeading = topicNode.heading.toLowerCase();
    const allTopicUnitsRendered = topicNode.units.every((u) => {
      if (u.tokens.size === 0) return true;
      let matched = 0;
      for (const tok of u.tokens) {
        if (renderedCorpusTokens.has(tok)) matched++;
      }
      return matched / u.tokens.size >= 0.72;
    });
    const isCovered =
      coveredHeadings.has(lowerHeading) ||
      Array.from(coveredHeadings).some((h) => h.includes(lowerHeading) || lowerHeading.includes(h)) ||
      allTopicUnitsRendered;

    if (isCovered) {
      sectionsCovered++;
    } else if (topicNode.units.length >= 2) {
      missingTopics.push(topicNode.heading);
      notes.push(`Missing substantive topic: ${topicNode.heading}`);
    }

    if (!isShort) {
      for (const sub of topicNode.subtopics) {
        if (!sub.isExplicit || !sub.heading || sub.units.length === 0) continue;
        const subLower = sub.heading.toLowerCase();
        if (!renderedTextCorpus.includes(subLower)) {
          missingSubtopics.push(`${topicNode.heading} -> ${sub.heading}`);
          notes.push(`Omitted subtopic "${sub.heading}" under "${topicNode.heading}".`);
        }
        for (const nest of sub.subtopics || []) {
          if (!nest.isExplicit || !nest.heading || nest.units.length === 0) continue;
          const nestLower = nest.heading.toLowerCase();
          if (!renderedTextCorpus.includes(nestLower)) {
            missingSubtopics.push(`${sub.heading} -> ${nest.heading}`);
            notes.push(`Omitted nested subtopic "${nest.heading}" under "${sub.heading}".`);
          }
        }
      }
    }
  }

  // 3. Audit essential definitions, formulas, FULL processes, tables, and advantages/disadvantages (!isShort)
  if (!isShort) {
    for (const def of profile.definitions) {
      if (def.salience < 1.35 || def.term.length < 3) continue;
      const escaped = def.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!new RegExp(`\\b${escaped}\\b`, 'i').test(renderedTextCorpus)) {
        missingDefinitions.push(def.term);
        notes.push(`Essential definition term "${def.term}" omitted from summary.`);
      }
    }
    for (const f of profile.formulas) {
      const exprLower = f.expressionOrStructure.toLowerCase();
      const nameLower = f.name.toLowerCase();
      if (!renderedTextCorpus.includes(exprLower) && !renderedTextCorpus.includes(nameLower)) {
        missingFormulas.push(`${f.name} (${f.expressionOrStructure})`);
        notes.push(`Essential formula "${f.name}" omitted from summary.`);
      }
    }
    for (const proc of profile.processes) {
      if (proc.steps.length < 2) continue;
      const firstStepTokens = contentTokens(proc.steps[0]?.text || '');
      const procLower = proc.heading.toLowerCase();
      const procMatched = (summary.processesAndMechanisms || []).find((p) => {
        const pLower = p.heading.toLowerCase();
        if (pLower === procLower || pLower.includes(procLower) || procLower.includes(pLower)) return true;
        if (p.steps.length > 0 && firstStepTokens.size >= 2) {
          const sim = tokenSimilarity(firstStepTokens, contentTokens(p.steps[0]));
          return sim.jaccard >= 0.45 || sim.containment >= 0.65;
        }
        return false;
      });
      if (!procMatched) {
        if (!renderedTextCorpus.includes(procLower)) {
          missingTopics.push(proc.heading);
          notes.push(`Ordered process "${proc.heading}" (${proc.steps.length} steps) omitted from summary.`);
        }
      } else if (procMatched.steps.length < proc.steps.length) {
        missingTopics.push(`${proc.heading} (${procMatched.steps.length}/${proc.steps.length} steps)`);
        notes.push(
          `Ordered process "${proc.heading}" was truncated to ${procMatched.steps.length}/${proc.steps.length} steps.`
        );
      }
    }

    for (const srcTable of profile.tables) {
      if (srcTable.headers.length < 2 || srcTable.rows.length < 1) continue;
      const colHeaders = srcTable.headers.slice(1).map((h) => h.trim().toLowerCase()).filter(Boolean);
      const renderedMatch = (summary.comparisonTables || []).find((t) => {
        const headerMatch = colHeaders.every((ch) =>
          t.headers.some((th) => th.toLowerCase().includes(ch) || ch.includes(th.toLowerCase()))
        );
        const titleMatch = t.title.toLowerCase() === srcTable.title.toLowerCase();
        return headerMatch || titleMatch;
      });
      if (!renderedMatch) {
        missingTables.push(srcTable.title);
        notes.push(`Source comparison table "${srcTable.title}" omitted from summary.`);
      } else if (renderedMatch.rows.length < srcTable.rows.length) {
        missingTables.push(`${srcTable.title} (${renderedMatch.rows.length}/${srcTable.rows.length} rows)`);
        notes.push(
          `Comparison table "${srcTable.title}" truncated (${renderedMatch.rows.length}/${srcTable.rows.length} rows).`
        );
      }
    }

    for (const advDis of profile.advantagesDisadvantages || []) {
      const topicLower = advDis.topic.toLowerCase();
      const polarityWord = advDis.kind === 'advantage' ? 'advantage' : 'disadvantage';
      const polarityRx =
        advDis.kind === 'advantage'
          ? /\b(?:advantage|strength|benefit|pro)s?\b/i
          : /\b(?:disadvantage|drawback|limitation|weakness|con)s?\b/i;
      const charMatch = (summary.characteristicsAndExplanations || []).some(
        (ch) =>
          ch.topic.toLowerCase().includes(topicLower) &&
          ch.points.some(
            (pt) =>
              new RegExp(`\\b${polarityWord}s?\\b`, 'i').test(pt) ||
              tokenSimilarity(contentTokens(advDis.statement), contentTokens(pt)).containment >= 0.72
          )
      );
      const corpusMatch =
        renderedTextCorpus.includes(topicLower) &&
        polarityRx.test(renderedTextCorpus) &&
        tokenSimilarity(contentTokens(advDis.statement), renderedCorpusTokens).containment >= 0.78;
      if (!charMatch && !corpusMatch) {
        const label = `${advDis.topic} (${polarityWord})`;
        if (!missingAdvantagesDisadvantages.includes(label)) {
          missingAdvantagesDisadvantages.push(label);
          notes.push(`Omitted ${polarityWord} for "${advDis.topic}".`);
        }
      }
    }
  }

  if (summary.summaryLevel === 'comprehensive') {
    for (const rel of profile.sectionRelationships.slice(0, 4)) {
      const fromLower = rel.fromSection.toLowerCase();
      const toLower = rel.toSection.toLowerCase();
      if (!renderedTextCorpus.includes(fromLower) || !renderedTextCorpus.includes(toLower)) {
        missingRelationships.push(`${rel.fromSection} <-> ${rel.toSection}`);
      }
    }
  }

  // 4. Audit broken sentences & duplicate examples
  const proseToCheck = [
    ...(summary.topicOverview ? summary.topicOverview.split(/(?<=[.!?])\s+/) : []),
    ...(summary.mainConcepts || []).flatMap((c) => [
      ...(c.sourcePoints || []),
      ...(c.examples || []),
      ...(c.subsections?.flatMap((s) => s.points || []) || []),
    ]),
    ...(summary.processesAndMechanisms || []).flatMap((p) => p.steps || []),
    ...(summary.characteristicsAndExplanations || []).flatMap((ch) => ch.points || []),
    ...(summary.relevantExamples || []).map((e) => e.example),
    ...(summary.keyTakeaways || []),
  ];
  for (const seg of proseToCheck) {
    if (isBrokenOrIncompleteSentence(seg)) {
      brokenSentences.push(seg.slice(0, 100));
      notes.push(`Incomplete/broken sentence detected: "${seg.slice(0, 80)}"`);
    }
  }

  const seenExampleTokenSets: Set<string>[] = [];
  const seenExampleFps = new Set<string>();
  for (const mc of summary.mainConcepts || []) {
    for (const pt of mc.sourcePoints || []) {
      const fp = normalizedFingerprint(pt);
      if (fp) seenExampleFps.add(fp);
      seenExampleTokenSets.push(contentTokens(pt));
    }
    for (const ex of mc.examples || []) {
      const fp = normalizedFingerprint(ex);
      if (fp) seenExampleFps.add(fp);
      seenExampleTokenSets.push(contentTokens(ex));
    }
  }
  for (const ex of summary.relevantExamples || []) {
    const fp = normalizedFingerprint(ex.example);
    const toks = contentTokens(ex.example);
    const overlaps =
      seenExampleFps.has(fp) ||
      seenExampleTokenSets.some(
        (prev) => toks.size >= 4 && tokenSimilarity(toks, prev).containment >= 0.84
      );
    if (overlaps) {
      duplicateExamples.push(ex.title || ex.example.slice(0, 60));
      notes.push(`Duplicate example detected across sections: "${ex.title || ex.example.slice(0, 50)}"`);
    }
  }

  // 5. Audit direct polarity contradictions against source material
  const contradictions = detectSentenceContradictions(renderedSectionsText, profile);
  for (const c of contradictions) {
    notes.push(c);
  }

  return {
    isComplete:
      missingTopics.length === 0 &&
      missingCategories.length === 0 &&
      missingSubtopics.length === 0 &&
      missingDefinitions.length === 0 &&
      missingFormulas.length === 0 &&
      missingTables.length === 0 &&
      missingAdvantagesDisadvantages.length === 0 &&
      brokenSentences.length === 0 &&
      duplicateExamples.length === 0 &&
      inventedClassifications.length === 0 &&
      groupingErrors.length === 0 &&
      contradictions.length === 0,
    sectionsConsidered,
    sectionsCovered,
    classificationsCovered: totalClassificationTypes,
    missingTopics,
    missingCategories,
    missingSubtopics,
    missingDefinitions,
    missingFormulas,
    missingRelationships,
    missingTables,
    missingAdvantagesDisadvantages,
    brokenSentences,
    duplicateExamples,
    inventedClassifications,
    groupingErrors,
    contradictions,
    notes,
  };
}

/**
 * 60/40 Hybrid Summarization Engine:
 * 60% Deterministic Document Engine controls full extraction, hierarchy, definitions, formulas,
 * classifications, processes, completeness repair, and anti-hallucination validation.
 * 40% AI Synthesis Layer enhances conceptual flow, cross-topic clarity, and academic takeaways
 * via shared /server/hybridIntelligenceEngine.ts with automatic extractive fallback.
 */
export async function generateHybridSummary(
  title: string,
  subjectArea: string,
  extractedText: string,
  summaryLevel: SummaryLevel = 'detailed'
): Promise<Omit<StructuredSummary, 'id' | 'userId' | 'materialId' | 'createdAt' | 'updatedAt'>> {
  let cachedProfile: DocumentIntelligenceProfile | null = null;
  const getProfile = () => {
    if (!cachedProfile) {
      cachedProfile = analyzeDocumentIntelligence(extractedText, {
        title: (title || '').trim(),
        subjectArea,
      });
    }
    return cachedProfile;
  };

  return executeHybridSummaryGeneration({
    title,
    subjectArea,
    extractedText,
    summaryLevel,
    buildDeterministicSummary: generateExtractiveSummary,
    renderMarkdown: buildDocumentSummaryMarkdown,
    repairSummary: (summary) => verifyAndRepairStructuredSummary(getProfile(), summary),
    auditCompleteness: (summary) => auditSummaryCompleteness(getProfile(), summary),
  });
}

