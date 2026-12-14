import { formatScientificText } from '../src/lib/scientificFormatter.ts';

export interface ExtractedSourceTable {
  title: string;
  headers: string[];
  rows: string[][];
  sectionHeading: string | null;
  pageNumber: number | null;
}

export interface LatentTopicModel {
  numTopics: number;
  topicTerms: string[][];
  unitVectors: number[][];
  termVocab: string[];
  termIdf: Map<string, number>;
}

const YAKE_STOP_WORDS = new Set([
  'the', 'and', 'to', 'a', 'of', 'in', 'is', 'that', 'for', 'it', 'with', 'as',
  'was', 'on', 'are', 'by', 'an', 'be', 'this', 'which', 'or', 'from', 'at',
  'its', 'they', 'their', 'we', 'you', 'your', 'has', 'have', 'had', 'not',
  'but', 'all', 'one', 'she', 'he', 'his', 'her', 'them', 'our', 'will', 'would',
  'can', 'could', 'should', 'shall', 'may', 'might', 'must', 'do', 'does', 'did',
  'done', 'doing', 'so', 'if', 'then', 'else', 'than', 'too', 'very', 'just',
  'about', 'into', 'over', 'after', 'before', 'between', 'through', 'during',
  'under', 'above', 'below', 'up', 'down', 'out', 'off', 'again', 'further',
  'once', 'here', 'there', 'when', 'where', 'why', 'how', 'each', 'few', 'more',
  'most', 'other', 'some', 'such', 'no', 'nor', 'only', 'own', 'same', 'while',
  'what', 'whose', 'whom', 'these', 'those', 'been', 'being', 'were', 'also',
  'many', 'every', 'much', 'both', 'well', 'used', 'using', 'called', 'known',
  'because', 'however', 'therefore', 'moreover', 'furthermore', 'additionally',
  'since', 'although', 'though', 'whether', 'until', 'unless', 'within', 'without',
  'across', 'toward', 'towards', 'among', 'several', 'various', 'often', 'usually',
  'typically', 'primarily', 'mainly', 'largely', 'mostly', 'generally', 'widely',
  'first', 'second', 'third', 'last', 'next', 'page', 'pdf', 'chapter', 'section',
  'figure', 'table', 'notes', 'study', 'document', 'material', 'example',
  'include', 'includes', 'including', 'consist', 'consists', 'contain', 'contains',
  'provide', 'provides', 'allow', 'allows', 'enable', 'enables', 'require', 'requires',
  'occur', 'occurs', 'become', 'becomes', 'remain', 'remains', 'make', 'makes',
  'important', 'crucial', 'essential', 'significant', 'major', 'key', 'core', 'basic',
]);

function stemToken(word: string): string {
  if (word.length <= 4) return word;
  return word.replace(
    /(?:ization|ation|ition|ement|ment|ness|ance|ence|able|ible|ally|ing|ied|ies|ed|es|s)$/i,
    ''
  );
}

/**
 * Extracts structured Markdown pipe tables, TSV tables, and space-aligned tables
 * directly from normalized study material, converting them into structured objects
 * and clean readable prose assertions so downstream sentence splitters never break on `|`.
 */
export function extractStructuredTablesAndCleanText(
  rawOrNormalizedText: string,
  detectHeadingTitleFn?: (line: string, nextLine?: string) => string | null
): {
  tables: ExtractedSourceTable[];
  proseSafeText: string;
} {
  const lines = rawOrNormalizedText.split('\n');
  const tables: ExtractedSourceTable[] = [];
  const outLines: string[] = [];

  let activeHeading: string | null = null;
  let activePage: number | null = null;
  let i = 0;

  const isMarkdownSeparator = (line: string) =>
    /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*\|?)?$/.test(line.trim());

  const parsePipeCells = (line: string): string[] =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => formatScientificText(c.replace(/\s+/g, ' ').trim()));

  const inferCaptionTitle = (): string => {
    const prevNonEmpty = [...outLines]
      .reverse()
      .find((l) => l.trim().length > 0 && !/^\[Page\s+\d+\]$/i.test(l.trim()));
    if (prevNonEmpty && !/^#/.test(prevNonEmpty.trim())) {
      const capMatch = prevNonEmpty
        .trim()
        .match(/^(?:Table\s+\d+\s*[:.-]\s*)?([A-Z][A-Za-z0-9\s,&/()-]{3,68}):?$/);
      if (capMatch && capMatch[1].split(/\s+/).length <= 10) {
        return formatScientificText(capMatch[1].trim());
      }
    }
    return activeHeading || 'Structured Comparison Table';
  };

  const emitTableProse = (headers: string[], bodyRows: string[][]) => {
    for (const row of bodyRows) {
      const subject = row[0];
      const pairs: string[] = [];
      for (let col = 1; col < headers.length; col++) {
        const h = headers[col];
        const v = row[col];
        if (h && v && v !== '—' && v !== '-') {
          pairs.push(`${h}: ${v}`);
        }
      }
      if (subject && pairs.length > 0) {
        outLines.push(`${subject} features ${pairs.join('; ')}.`);
      }
    }
  };

  const splitMultiSpaceCells = (rawLine: string): { cells: string[]; starts: number[] } => {
    const trimmed = rawLine.trim();
    if (!trimmed) return { cells: [], starts: [] };
    const cells: string[] = [];
    const starts: number[] = [];
    const sepRegex = /\S(?:.*?\S)?(?=\s{2,}|$)|\S/g;
    // Split on >= 2 spaces while keeping original column offsets on rawLine
    let idx = 0;
    const parts = rawLine.replace(/\s+$/, '').split(/\s{2,}/);
    for (let p = 0; p < parts.length; p++) {
      const part = parts[p];
      const foundIdx = rawLine.indexOf(part, idx);
      const cleanPart = formatScientificText(part.trim());
      if (cleanPart) {
        cells.push(cleanPart);
        starts.push(Math.max(0, foundIdx));
      }
      idx = Math.max(idx, foundIdx + part.length);
    }
    void sepRegex;
    return { cells, starts };
  };

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();
    const collapsed = trimmed.replace(/[ \t]+/g, ' ');

    const pageMatch = collapsed.match(/^\[Page\s+(\d+)\]$/i);
    if (pageMatch) {
      activePage = parseInt(pageMatch[1], 10);
      outLines.push(collapsed);
      i++;
      continue;
    }

    const hTitle = detectHeadingTitleFn
      ? detectHeadingTitleFn(collapsed, lines[i + 1]?.trim().replace(/[ \t]+/g, ' '))
      : null;
    if (hTitle) {
      activeHeading = formatScientificText(hTitle);
      outLines.push(collapsed);
      i++;
      continue;
    }

    // 1. Markdown pipe tables
    if (/^\|.+\|.+\|?$/.test(collapsed)) {
      let j = i;
      const pipeBlock: string[] = [];
      while (j < lines.length && /^\|.+\|/.test(lines[j].trim())) {
        pipeBlock.push(lines[j].trim());
        j++;
      }
      if (pipeBlock.length >= 2) {
        const dataRows = pipeBlock.filter((row) => !isMarkdownSeparator(row)).map(parsePipeCells);
        if (dataRows.length >= 2 && dataRows[0].length >= 2) {
          const headers = dataRows[0];
          const bodyRows = dataRows
            .slice(1)
            .filter((r) => r.some((cell) => cell.length > 0))
            .map((r) => {
              const padded = [...r];
              while (padded.length < headers.length) padded.push('—');
              return padded.slice(0, headers.length);
            });

          if (bodyRows.length >= 1) {
            const tableTitle = inferCaptionTitle();
            tables.push({
              title: tableTitle,
              headers,
              rows: bodyRows,
              sectionHeading: activeHeading,
              pageNumber: activePage,
            });
            emitTableProse(headers, bodyRows);
            i = j;
            continue;
          }
        }
      }
    }

    // 2. Tab-separated tabular blocks (>= 2 lines with consistent tabs)
    if (trimmed.includes('\t')) {
      let j = i;
      const tabRows: string[][] = [];
      while (j < lines.length && lines[j].trim().includes('\t')) {
        tabRows.push(
          lines[j]
            .trim()
            .split(/\t+/)
            .map((c) => formatScientificText(c.replace(/\s+/g, ' ').trim()))
        );
        j++;
      }
      if (tabRows.length >= 2 && tabRows[0].length >= 2 && tabRows[0].length <= 7) {
        const headers = tabRows[0];
        const bodyRows = tabRows
          .slice(1)
          .filter((r) => r.some((c) => c.length > 0))
          .map((r) => headers.map((_, ci) => r[ci] || '—'));
        if (bodyRows.length >= 1) {
          tables.push({
            title: inferCaptionTitle(),
            headers,
            rows: bodyRows,
            sectionHeading: activeHeading,
            pageNumber: activePage,
          });
          emitTableProse(headers, bodyRows);
          i = j;
          continue;
        }
      }
    }

    // 3. Space-padded / column-aligned tables (common in PDFs & plain-text study notes)
    const firstSpaceSplit = splitMultiSpaceCells(raw);
    if (
      firstSpaceSplit.cells.length >= 2 &&
      firstSpaceSplit.cells.length <= 7 &&
      firstSpaceSplit.cells.every((c) => c.length <= 64) &&
      !/^(?:[-*•▪◦]|\d+[.)])\s+/.test(trimmed)
    ) {
      const colStarts = firstSpaceSplit.starts;
      const colCount = firstSpaceSplit.cells.length;
      const parsedRows: string[][] = [firstSpaceSplit.cells];
      let multiColRows = 1;
      let j = i + 1;

      while (j < lines.length) {
        const nextRaw = lines[j];
        const nextTrimmed = nextRaw.trim();
        if (!nextTrimmed) break;
        if (/^[-=+_]{3,}$/.test(nextTrimmed)) {
          j++;
          continue;
        }

        const sp = splitMultiSpaceCells(nextRaw);
        if (sp.cells.length >= 2 && sp.cells.length <= colCount + 1) {
          // Verify column start positions align approximately with header columns
          const aligned =
            sp.starts.length >= 2 &&
            sp.starts.slice(0, Math.min(sp.starts.length, colCount)).every((st, ci) =>
              ci === 0 ? st <= colStarts[1] - 2 : Math.abs(st - colStarts[Math.min(ci, colCount - 1)]) <= 16
            );
          if (aligned || sp.cells.length === colCount) {
            const row = new Array<string>(colCount).fill('—');
            for (let ci = 0; ci < sp.cells.length; ci++) {
              // Map cell to closest column start
              let target = Math.min(ci, colCount - 1);
              if (colCount >= 2) {
                let bestDist = Infinity;
                for (let k = 0; k < colCount; k++) {
                  const dist = Math.abs(sp.starts[ci] - colStarts[k]);
                  if (dist < bestDist) {
                    bestDist = dist;
                    target = k;
                  }
                }
              }
              row[target] = row[target] === '—' ? sp.cells[ci] : `${row[target]} ${sp.cells[ci]}`;
            }
            parsedRows.push(row);
            multiColRows++;
            j++;
            continue;
          }
          break;
        }

        // Indented wrapped cell continuation inside column 2+ or between multi-column rows
        const leadingSpaces = nextRaw.search(/\S/);
        if (
          sp.cells.length === 1 &&
          leadingSpaces >= Math.max(4, Math.floor((colStarts[1] || 8) * 0.55)) &&
          nextTrimmed.length <= 95
        ) {
          let target = colCount - 1;
          let bestDist = Infinity;
          for (let k = 0; k < colCount; k++) {
            const dist = Math.abs(leadingSpaces - colStarts[k]);
            if (dist < bestDist) {
              bestDist = dist;
              target = k;
            }
          }
          const lastRow = parsedRows[parsedRows.length - 1];
          lastRow[target] =
            lastRow[target] === '—' ? sp.cells[0] : `${lastRow[target]} ${sp.cells[0]}`;
          j++;
          continue;
        }
        break;
      }

      if (multiColRows >= 2 && parsedRows.length >= 2) {
        const headers = parsedRows[0];
        const bodyRows = parsedRows.slice(1);
        tables.push({
          title: inferCaptionTitle(),
          headers,
          rows: bodyRows,
          sectionHeading: activeHeading,
          pageNumber: activePage,
        });
        emitTableProse(headers, bodyRows);
        i = j;
        continue;
      }
    }

    outLines.push(collapsed);
    i++;
  }

  return {
    tables,
    proseSafeText: outLines.join('\n'),
  };
}

/**
 * Statistical YAKE (Yet Another Keyword Extractor) combining casing, sentence position,
 * normalized frequency, left/right context dispersion, and sentence spread across any discipline.
 */
export function extractYakeKeyphrases(text: string, maxPhrases = 16): string[] {
  const clean = text.replace(/\[Page\s+\d+\]/gi, ' ').trim();
  if (!clean || clean.length < 25) return [];

  const sentences = clean
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 10);
  if (sentences.length === 0) return [];

  interface TermStats {
    display: string;
    tf: number;
    caseHits: number;
    sentPositions: number[];
    sentSet: Set<number>;
    leftContext: Set<string>;
    rightContext: Set<string>;
  }

  const termMap = new Map<string, TermStats>();
  const sentenceTokenLists: Array<Array<{ raw: string; norm: string; isStop: boolean }>> = [];

  for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
    const rawTokens = sentences[sIdx].match(/[A-Za-z0-9ΔαβγλμθωΩ][A-Za-z0-9'’-]*/g) || [];
    const parsedTokens: Array<{ raw: string; norm: string; isStop: boolean }> = [];

    for (let tIdx = 0; tIdx < rawTokens.length; tIdx++) {
      const raw = rawTokens[tIdx];
      const norm = raw.toLowerCase().replace(/^'+|'+$/g, '');
      const isStop =
        norm.length < 3 || YAKE_STOP_WORDS.has(norm) || /^\d+$/.test(norm);
      parsedTokens.push({ raw, norm, isStop });

      if (isStop) continue;
      let st = termMap.get(norm);
      if (!st) {
        st = {
          display: raw,
          tf: 0,
          caseHits: 0,
          sentPositions: [],
          sentSet: new Set<number>(),
          leftContext: new Set<string>(),
          rightContext: new Set<string>(),
        };
        termMap.set(norm, st);
      }
      st.tf += 1;
      st.sentPositions.push(sIdx);
      st.sentSet.add(sIdx);

      const isAcronym = /^[A-Z][A-Z0-9-]{1,8}$/.test(raw);
      const isNonInitialCap = tIdx > 0 && /^[A-Z][a-z]/.test(raw);
      if (isAcronym || isNonInitialCap) {
        st.caseHits += 1;
        st.display = raw;
      }
    }

    // Left/right co-occurrence dispersion (window = 2)
    for (let tIdx = 0; tIdx < parsedTokens.length; tIdx++) {
      const tok = parsedTokens[tIdx];
      if (tok.isStop) continue;
      const st = termMap.get(tok.norm)!;
      for (let d = 1; d <= 2; d++) {
        if (tIdx - d >= 0 && !parsedTokens[tIdx - d].isStop) {
          st.leftContext.add(parsedTokens[tIdx - d].norm);
        }
        if (tIdx + d < parsedTokens.length && !parsedTokens[tIdx + d].isStop) {
          st.rightContext.add(parsedTokens[tIdx + d].norm);
        }
      }
    }

    sentenceTokenLists.push(parsedTokens);
  }

  if (termMap.size === 0) return [];

  const tfs = Array.from(termMap.values()).map((s) => s.tf);
  const maxTf = Math.max(1, ...tfs);
  const meanTf = tfs.reduce((a, b) => a + b, 0) / Math.max(1, tfs.length);
  const varianceTf =
    tfs.reduce((sum, x) => sum + (x - meanTf) * (x - meanTf), 0) / Math.max(1, tfs.length);
  const stdTf = Math.sqrt(varianceTf);
  const nSents = Math.max(1, sentences.length);

  // Lower S(w) = higher keyword quality in YAKE
  const wordScore = new Map<string, number>();
  for (const [norm, st] of termMap.entries()) {
    const sortedPos = [...st.sentPositions].sort((a, b) => a - b);
    const medianPos = sortedPos[Math.floor(sortedPos.length / 2)] ?? 0;
    const wCase = Math.max(st.caseHits, 0) / (1 + Math.log(st.tf));
    const wPos = Math.log(Math.log(3 + medianPos));
    const wNorm = st.tf / Math.max(0.5, meanTf + stdTf);
    const wRel =
      1 +
      ((st.leftContext.size + st.rightContext.size) * st.tf) /
        Math.max(1, maxTf);
    const wDifSent = st.sentSet.size / nSents;

    const denom = Math.max(
      0.05,
      wCase + wNorm / wRel + wDifSent / wRel
    );
    const sw = (wRel * wPos) / denom;
    wordScore.set(norm, sw);
  }

  // Extract 1-, 2-, and 3-gram candidates inside clause runs without crossing stopwords/punctuation
  const candFreq = new Map<string, number>();
  const candDisplay = new Map<string, string>();
  const candParts = new Map<string, string[]>();

  const DANGLING_ADJECTIVE_TAILS = new Set([
    'specialized', 'presynaptic', 'postsynaptic', 'molecular', 'ionotropic',
    'voltage-gated', 'excitatory', 'inhibitory', 'structural', 'functional',
    'chemical', 'electrical', 'cellular', 'synaptic', 'biological', 'physical',
    'economic', 'financial', 'clinical', 'anatomical', 'physiological', 'internal',
    'external', 'primary', 'secondary', 'tertiary', 'adjacent', 'corresponding',
    'underlying', 'resulting', 'remaining', 'associated', 'related', 'additional',
  ]);
  const CLAUSE_VERBS = new Set([
    'transmit', 'transmits', 'transmitted', 'open', 'opens', 'opened',
    'close', 'closes', 'closed', 'bind', 'binds', 'bound', 'trigger', 'triggers',
    'triggered', 'activate', 'activates', 'activated', 'unblock', 'unblocks',
    'unblocked', 'drive', 'drives', 'driven', 'underlie', 'underlies', 'produce',
    'produces', 'produced', 'generate', 'generates', 'generated', 'mediate',
    'mediates', 'release', 'releases', 'released', 'stimulate', 'stimulates',
    'inhibit', 'inhibits', 'transport', 'transports', 'catalyze', 'catalyzes',
    'synthesize', 'synthesizes', 'convert', 'converts', 'regulate', 'regulates',
    'form', 'forms', 'affect', 'affects', 'cause', 'causes', 'lead', 'leads',
  ]);
  const ROMAN_NUMERALS = /^(?:i|ii|iii|iv|v|vi|vii|viii|ix|x)$/i;

  for (const tokList of sentenceTokenLists) {
    let run: Array<{ raw: string; norm: string }> = [];
    const flushRun = () => {
      for (let len = 1; len <= Math.min(3, run.length); len++) {
        for (let start = 0; start <= run.length - len; start++) {
          const slice = run.slice(start, start + len);
          const norms = slice.map((s) => s.norm);
          const key = norms.join(' ');
          if (key.length < 4) continue;
          // Reject Roman numerals, bare finite verbs, and dangling adjective tails (e.g. "Specialized Presynaptic")
          if (norms.some((n) => CLAUSE_VERBS.has(n) || ROMAN_NUMERALS.test(n))) {
            continue;
          }
          if (len >= 2 && DANGLING_ADJECTIVE_TAILS.has(norms[norms.length - 1])) {
            continue;
          }
          if (len === 1 && DANGLING_ADJECTIVE_TAILS.has(norms[0])) {
            continue;
          }
          // Skip unigrams unless strong multi-mention term or technical acronym
          const firstStat = termMap.get(norms[0]);
          if (len === 1 && (firstStat?.tf || 0) < 2 && !/^[A-Z]{2,}/.test(slice[0].raw)) {
            continue;
          }
          candFreq.set(key, (candFreq.get(key) || 0) + 1);
          if (!candParts.has(key)) {
            candParts.set(key, norms);
            candDisplay.set(
              key,
              slice
                .map((item) => {
                  const canonical = termMap.get(item.norm)?.display || item.raw;
                  if (/^[A-Z0-9-]{2,10}$/.test(canonical) && /[A-Z]{2}/.test(canonical)) {
                    return canonical;
                  }
                  if (/^[A-Z0-9-]{2,8}$/.test(item.raw) && /[A-Z]{2}/.test(item.raw)) {
                    return item.raw;
                  }
                  return item.raw.charAt(0).toUpperCase() + item.raw.slice(1).toLowerCase();
                })
                .join(' ')
            );
          }
        }
      }
      run = [];
    };

    for (const tok of tokList) {
      if (tok.isStop) {
        flushRun();
      } else {
        run.push(tok);
      }
    }
    flushRun();
  }

  const ranked: Array<{ key: string; display: string; score: number }> = [];
  for (const [key, kf] of candFreq.entries()) {
    const parts = candParts.get(key) || [];
    let prod = 1;
    let sum = 0;
    for (const p of parts) {
      const s = Math.max(0.05, wordScore.get(p) ?? 1.5);
      prod *= s;
      sum += s;
    }
    const len = Math.max(1, parts.length);
    // Geometric mean avoids shrinking rare 3-grams artificially below genuine recurring 2-grams
    const geomMean = Math.pow(prod, 1 / len);
    const meanSum = sum / len;
    const lengthWeight = len === 2 ? 0.68 : len === 3 ? 0.85 : 2.35;
    const rarityPenalty = kf === 1 && sentences.length >= 2 ? 1.85 : 1.0;
    const score =
      (lengthWeight * rarityPenalty * geomMean) /
      Math.max(0.1, Math.pow(kf, 1.35) * (1 + meanSum));
    ranked.push({
      key,
      display: formatScientificText(candDisplay.get(key) || key),
      score,
    });
  }

  ranked.sort((a, b) => a.score - b.score);

  const picked: string[] = [];
  const seenParts: Set<string>[] = [];
  for (const item of ranked) {
    if (picked.length >= maxPhrases) break;
    const toks = new Set((candParts.get(item.key) || item.key.split(' ')).map(stemToken));
    const subsumed = seenParts.some((prev) => {
      if (toks.size === 0 || prev.size === 0) return false;
      let shared = 0;
      for (const t of toks) {
        if (prev.has(t)) shared++;
      }
      // Subsumed if a longer/equal phrase already covers this phrase, or two multi-word phrases share >= 2 stems
      if (prev.size >= toks.size && shared === toks.size) return true;
      return toks.size >= 2 && prev.size >= 2 && shared >= Math.min(toks.size, prev.size);
    });
    if (subsumed) continue;
    seenParts.push(toks);
    picked.push(item.display);
  }

  return picked;
}

/**
 * Deterministic Non-negative Matrix Factorization (NMF) latent topic model over TF-IDF
 * unit vectors. Computes K latent topic signatures and continuous topic embeddings per unit
 * in milliseconds with < 3 MB RAM for 8 GB laptop compatibility.
 */
export function buildLatentTopicModel(
  units: Array<{ tokens: Set<string>; text: string }>,
  requestedTopics?: number
): LatentTopicModel {
  const nUnits = Math.min(units.length, 1500);
  if (nUnits < 4) {
    return {
      numTopics: 0,
      topicTerms: [],
      unitVectors: units.map(() => []),
      termVocab: [],
      termIdf: new Map(),
    };
  }

  const df = new Map<string, number>();
  const stemToDisplay = new Map<string, string>();
  const unitStems: string[][] = [];

  for (let i = 0; i < nUnits; i++) {
    const stems: string[] = [];
    const seenInUnit = new Set<string>();
    for (const rawTok of units[i].tokens) {
      if (rawTok.length < 3 || YAKE_STOP_WORDS.has(rawTok)) continue;
      const st = stemToken(rawTok);
      if (!stemToDisplay.has(st) || rawTok.length < (stemToDisplay.get(st)?.length || 99)) {
        stemToDisplay.set(st, rawTok);
      }
      stems.push(st);
      if (!seenInUnit.has(st)) {
        seenInUnit.add(st);
        df.set(st, (df.get(st) || 0) + 1);
      }
    }
    unitStems.push(stems);
  }

  // Keep informative medium-spread terms (top 280 terms by TF*IDF ceiling)
  const termVocabEntries = Array.from(df.entries())
    .filter(([, count]) => count >= 2 || nUnits < 18)
    .map(([st, count]) => ({
      stem: st,
      idf: Math.log(1 + nUnits / (count + 0.5)),
      score: count * Math.log(1 + nUnits / (count + 0.5)),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 280);

  const termVocab = termVocabEntries.map((e) => e.stem);
  const termIndex = new Map<string, number>(termVocab.map((t, idx) => [t, idx]));
  const termIdf = new Map<string, number>(termVocabEntries.map((e) => [e.stem, e.idf]));

  const vocabSize = termVocab.length;
  if (vocabSize < 4) {
    return {
      numTopics: 0,
      topicTerms: [],
      unitVectors: units.map(() => []),
      termVocab,
      termIdf,
    };
  }

  const K = Math.max(2, Math.min(8, requestedTopics ?? Math.floor(Math.sqrt(nUnits))));

  // Build V (nUnits x vocabSize) TF-IDF matrix
  const V: Float64Array[] = [];
  for (let i = 0; i < nUnits; i++) {
    const row = new Float64Array(vocabSize);
    for (const st of unitStems[i]) {
      const col = termIndex.get(st);
      if (col !== undefined) {
        row[col] += termIdf.get(st) || 1;
      }
    }
    // L2 normalize each document row so long sentences don't dominate topics
    let norm = 0;
    for (let c = 0; c < vocabSize; c++) norm += row[c] * row[c];
    norm = Math.sqrt(norm);
    if (norm > 0) {
      for (let c = 0; c < vocabSize; c++) row[c] /= norm;
    }
    V.push(row);
  }

  // Deterministic initialization for W (nUnits x K) and H (K x vocabSize)
  const W: Float64Array[] = Array.from({ length: nUnits }, (_, i) => {
    const row = new Float64Array(K);
    for (let k = 0; k < K; k++) {
      row[k] = 0.2 + (((i * 31 + k * 17 + 7) % 97) / 97) * 0.8;
    }
    return row;
  });
  const H: Float64Array[] = Array.from({ length: K }, (_, k) => {
    const row = new Float64Array(vocabSize);
    for (let c = 0; c < vocabSize; c++) {
      row[c] = 0.2 + (((k * 53 + c * 19 + 11) % 89) / 89) * 0.8;
    }
    return row;
  });

  const eps = 1e-9;
  const iterations = nUnits > 400 ? 12 : 16;

  // Reusable scratch matrices for fast multiplicative NMF updates
  const HH = Array.from({ length: K }, () => new Float64Array(K));
  const WW = Array.from({ length: K }, () => new Float64Array(K));
  const VH = new Float64Array(K);
  const WHH = new Float64Array(K);
  const WtV = Array.from({ length: K }, () => new Float64Array(vocabSize));

  for (let iter = 0; iter < iterations; iter++) {
    // Update W: W <- W * (V H^T) / (W H H^T)
    for (let k1 = 0; k1 < K; k1++) {
      HH[k1].fill(0);
      for (let k2 = k1; k2 < K; k2++) {
        let dot = 0;
        for (let c = 0; c < vocabSize; c++) dot += H[k1][c] * H[k2][c];
        HH[k1][k2] = dot;
        HH[k2][k1] = dot;
      }
    }

    for (let i = 0; i < nUnits; i++) {
      const vi = V[i];
      const wi = W[i];
      for (let k = 0; k < K; k++) {
        let num = 0;
        const hk = H[k];
        for (let c = 0; c < vocabSize; c++) {
          if (vi[c] > 0) num += vi[c] * hk[c];
        }
        VH[k] = num;

        let den = 0;
        for (let k2 = 0; k2 < K; k2++) {
          den += wi[k2] * HH[k2][k];
        }
        WHH[k] = den;
      }
      for (let k = 0; k < K; k++) {
        wi[k] = Math.max(eps, wi[k] * (VH[k] / Math.max(eps, WHH[k])));
      }
    }

    // Update H: H <- H * (W^T V) / (W^T W H)
    for (let k1 = 0; k1 < K; k1++) {
      WW[k1].fill(0);
      WtV[k1].fill(0);
    }
    for (let i = 0; i < nUnits; i++) {
      const wi = W[i];
      const vi = V[i];
      for (let k1 = 0; k1 < K; k1++) {
        const w1 = wi[k1];
        for (let k2 = k1; k2 < K; k2++) {
          WW[k1][k2] += w1 * wi[k2];
        }
        for (let c = 0; c < vocabSize; c++) {
          if (vi[c] > 0) WtV[k1][c] += w1 * vi[c];
        }
      }
    }
    for (let k1 = 0; k1 < K; k1++) {
      for (let k2 = 0; k2 < k1; k2++) WW[k1][k2] = WW[k2][k1];
    }

    for (let k = 0; k < K; k++) {
      for (let c = 0; c < vocabSize; c++) {
        let den = 0;
        for (let k2 = 0; k2 < K; k2++) {
          den += WW[k][k2] * H[k2][c];
        }
        H[k][c] = Math.max(eps, H[k][c] * (WtV[k][c] / Math.max(eps, den)));
      }
    }
  }

  // Extract top 4 domain terms per latent topic
  const topicTerms: string[][] = H.map((hk) => {
    const scoredCols = Array.from({ length: vocabSize }, (_, c) => ({
      term: stemToDisplay.get(termVocab[c]) || termVocab[c],
      weight: hk[c],
    }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 4)
      .map((x) => x.term.charAt(0).toUpperCase() + x.term.slice(1));
    return scoredCols;
  });

  // L2-normalized unit topic vectors (for units beyond 1,500, project via V*H^T approximation)
  const unitVectors: number[][] = [];
  for (let i = 0; i < units.length; i++) {
    let vec: number[];
    if (i < nUnits) {
      vec = Array.from(W[i]);
    } else {
      vec = new Array<number>(K).fill(0);
      for (const rawTok of units[i].tokens) {
        const col = termIndex.get(stemToken(rawTok));
        if (col !== undefined) {
          for (let k = 0; k < K; k++) vec[k] += H[k][col];
        }
      }
    }
    const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0));
    unitVectors.push(norm > 0 ? vec.map((v) => v / norm) : vec);
  }

  return {
    numTopics: K,
    topicTerms,
    unitVectors,
    termVocab,
    termIdf,
  };
}

export function cosineVectorSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return Math.max(0, Math.min(1, dot));
}

/**
 * Depth-score TextTiling topic segmentation combining lexical stem similarity
 * and NMF latent topic cosine similarity for unheaded or sprawling academic texts.
 */
export function segmentUnitsByTopicDepth<T extends { tokens: Set<string>; text: string; formattedText: string }>(
  units: T[],
  topicModel: LatentTopicModel
): T[][] {
  if (units.length <= 4) return units.length > 0 ? [units] : [];

  const n = units.length;
  const windowSize = n >= 18 ? 3 : 2;
  const sims: number[] = [];

  const avgVector = (sliceIndices: number[]): number[] => {
    const k = topicModel.numTopics;
    if (k === 0) return [];
    const sum = new Array<number>(k).fill(0);
    for (const idx of sliceIndices) {
      const vec = topicModel.unitVectors[idx] || [];
      for (let d = 0; d < k; d++) sum[d] += vec[d] || 0;
    }
    const norm = Math.sqrt(sum.reduce((s, v) => s + v * v, 0));
    return norm > 0 ? sum.map((v) => v / norm) : sum;
  };

  const stemOverlap = (aIndices: number[], bIndices: number[]): number => {
    const sa = new Set<string>();
    const sb = new Set<string>();
    for (const idx of aIndices) {
      for (const t of units[idx].tokens) sa.add(stemToken(t));
    }
    for (const idx of bIndices) {
      for (const t of units[idx].tokens) sb.add(stemToken(t));
    }
    if (sa.size === 0 || sb.size === 0) return 0;
    let inter = 0;
    for (const x of sa) {
      if (sb.has(x)) inter++;
    }
    return inter / Math.sqrt(sa.size * sb.size);
  };

  // Compute similarity s_i at gap between (i-1) and i for i = 1..n-1
  for (let i = 1; i < n; i++) {
    const leftIdx: number[] = [];
    for (let k = Math.max(0, i - windowSize); k < i; k++) leftIdx.push(k);
    const rightIdx: number[] = [];
    for (let k = i; k < Math.min(n, i + windowSize); k++) rightIdx.push(k);

    const lexSim = stemOverlap(leftIdx, rightIdx);
    const topicSim =
      topicModel.numTopics > 0
        ? cosineVectorSimilarity(avgVector(leftIdx), avgVector(rightIdx))
        : lexSim;
    sims.push(0.55 * lexSim + 0.45 * topicSim);
  }

  if (sims.length < 3) return [units];

  // Smooth similarity signal + compute depth score d_i at every interior gap
  const smoothed = sims.map((s, idx) => {
    const prev = idx > 0 ? sims[idx - 1] : s;
    const next = idx < sims.length - 1 ? sims[idx + 1] : s;
    return 0.25 * prev + 0.5 * s + 0.25 * next;
  });

  const depths = smoothed.map((s, idx) => {
    let leftPeak = s;
    for (let l = idx - 1; l >= 0 && smoothed[l] >= smoothed[l + 1]; l--) {
      leftPeak = Math.max(leftPeak, smoothed[l]);
    }
    let rightPeak = s;
    for (let r = idx + 1; r < smoothed.length && smoothed[r] >= smoothed[r - 1]; r++) {
      rightPeak = Math.max(rightPeak, smoothed[r]);
    }
    return 0.5 * ((leftPeak - s) + (rightPeak - s));
  });

  const meanD = depths.reduce((a, b) => a + b, 0) / depths.length;
  const stdD = Math.sqrt(
    depths.reduce((sum, d) => sum + (d - meanD) * (d - meanD), 0) / depths.length
  );
  const depthThreshold = Math.max(0.035, meanD + 0.35 * stdD);

  const boundaries = new Set<number>();
  let lastBoundary = 0;

  for (let g = 0; g < depths.length; g++) {
    const unitSplitIdx = g + 1;
    const segmentLen = unitSplitIdx - lastBoundary;
    const remaining = n - unitSplitIdx;
    if (segmentLen < 3 || remaining < 2) continue;

    const isLocalPeak =
      depths[g] >= depthThreshold &&
      (g === 0 || depths[g] >= depths[g - 1]) &&
      (g === depths.length - 1 || depths[g] >= depths[g + 1]);

    const newDefShift =
      segmentLen >= 3 &&
      /^[A-Z][A-Za-z0-9\s'-]{2,40}\s+(?:is defined as|refers to|is the process|are classified into)\b/i.test(
        units[unitSplitIdx].formattedText
      ) &&
      sims[g] < 0.32;

    const maxSegOverflow = segmentLen >= 13;

    if (isLocalPeak || newDefShift || maxSegOverflow) {
      boundaries.add(unitSplitIdx);
      lastBoundary = unitSplitIdx;
    }
  }

  const segments: T[][] = [];
  let start = 0;
  for (const b of Array.from(boundaries).sort((a, b) => a - b)) {
    segments.push(units.slice(start, b));
    start = b;
  }
  if (start < n) {
    segments.push(units.slice(start));
  }

  return segments.filter((seg) => seg.length > 0);
}
