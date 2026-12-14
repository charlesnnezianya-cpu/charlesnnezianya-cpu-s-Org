import fs from 'node:fs';
import path from 'node:path';
import { extractText, extractTextItems, renderPageAsImage } from 'unpdf';

interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontFamily: string;
  dir: string;
  hasEOL: boolean;
}

interface PdfLine {
  y: number;
  xStart: number;
  xEnd: number;
  fontSize: number;
  isBold: boolean;
  text: string;
  cells: Array<{ x: number; xEnd: number; text: string }>;
}

const LOCAL_ENG_LANG_PATH = path.resolve('node_modules/@tesseract.js-data/eng/4.0.0_best_int');
const IS_SERVERLESS_RUNTIME = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT
);

function hasLocalOcrAssets(): boolean {
  try {
    return fs.existsSync(path.join(LOCAL_ENG_LANG_PATH, 'eng.traineddata.gz'));
  } catch {
    return false;
  }
}

let ocrWorkerPromise: Promise<import('tesseract.js').Worker> | null = null;
let ocrIdleTimer: ReturnType<typeof setTimeout> | null = null;
let ocrQueue: Promise<unknown> = Promise.resolve();

function scheduleOcrWorkerCleanup() {
  if (ocrIdleTimer) clearTimeout(ocrIdleTimer);
  ocrIdleTimer = setTimeout(() => {
    const p = ocrWorkerPromise;
    ocrWorkerPromise = null;
    if (p) {
      void p
        .then((w) => w.terminate())
        .catch(() => {
          // ignore cleanup failure
        });
    }
  }, 20_000);
}

async function getOcrWorker(): Promise<import('tesseract.js').Worker> {
  if (IS_SERVERLESS_RUNTIME || !hasLocalOcrAssets()) {
    throw new Error('Local offline OCR engine is unavailable in this runtime.');
  }
  if (ocrIdleTimer) clearTimeout(ocrIdleTimer);
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      try {
        const { createWorker } = await import('tesseract.js');
        return await createWorker('eng', 1, {
          langPath: LOCAL_ENG_LANG_PATH,
          gzip: true,
          cacheMethod: 'none',
          logger: () => {},
          errorHandler: () => {
            // Prevent unhandled worker error events from crashing the Node process
          },
        });
      } catch (err) {
        ocrWorkerPromise = null;
        throw err;
      }
    })();
  }
  try {
    const worker = await ocrWorkerPromise;
    scheduleOcrWorkerCleanup();
    return worker;
  } catch (err) {
    ocrWorkerPromise = null;
    throw err;
  }
}

function enqueueOcrTask<T>(fn: () => Promise<T>): Promise<T> {
  const next = ocrQueue.then(fn, fn);
  ocrQueue = next.catch(() => {});
  return next;
}

export function cleanOcrNoise(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/([A-Za-z]{2,})-\s*\n\s*([a-z]{2,})/g, '$1$2')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^[|~`\\_]{1,3}\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isReadableAcademicText(txt: string): boolean {
  const clean = (txt || '').replace(/\[Page\s+\d+\]/gi, ' ').trim();
  if (clean.length < 20) return false;
  if (/(?:%PDF-|\bendobj\b|\bendstream\b|\/FlateDecode|\/FontDescriptor|\/XRef)/i.test(clean.slice(0, 800))) {
    return false;
  }

  // Reject binary / mojibake streams with high replacement or control-character density
  let replacementOrCtrlCount = 0;
  const sampleLen = Math.min(clean.length, 2000);
  for (let i = 0; i < sampleLen; i++) {
    const code = clean.charCodeAt(i);
    if (code === 0xfffd || (code < 32 && code !== 9 && code !== 10 && code !== 13)) {
      replacementOrCtrlCount++;
    }
  }
  if (sampleLen > 0 && replacementOrCtrlCount / sampleLen > 0.12) {
    return false;
  }

  const totalTokens = clean.split(/\s+/).filter(Boolean);
  if (totalTokens.length < 3) return false;

  const unicodeWords = clean.match(/\p{L}{2,}/gu) || [];
  const formulaTokens =
    clean.match(/[0-9\p{L}]+[=≈∝→⇌∑∫√±×÷+\-*/^][0-9\p{L}()]+/gu) || [];
  const wordRatio = unicodeWords.length / totalTokens.length;

  if (unicodeWords.length >= 4 && wordRatio >= 0.25) return true;
  if (unicodeWords.length >= 2 && formulaTokens.length >= 1) return true;
  return false;
}

/**
 * Normalizes and enhances image contrast locally via @napi-rs/canvas before running Tesseract OCR.
 * Keeps memory bounded by clamping maximum side length to 2,200px (8 GB RAM safe).
 */
async function preprocessImageForOcr(imageBuffer: Buffer): Promise<Buffer> {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const img = await loadImage(imageBuffer);
  const srcW = Math.max(1, img.width);
  const srcH = Math.max(1, img.height);

  // Upscale small screenshots/photos for crisp OCR; clamp oversized 4K+ phone shots
  let targetW = srcW;
  let targetH = srcH;
  if (srcW < 1100 && Math.max(srcW, srcH) < 1600) {
    const up = Math.min(2.2, 1350 / Math.max(1, srcW));
    targetW = Math.round(srcW * up);
    targetH = Math.round(srcH * up);
  } else if (Math.max(srcW, srcH) > 2200) {
    const down = 2200 / Math.max(srcW, srcH);
    targetW = Math.round(srcW * down);
    targetH = Math.round(srcH * down);
  }

  const canvas = createCanvas(targetW, targetH);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Mild grayscale contrast stretching (helps dim photos & scanned pages)
  try {
    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    const d = imgData.data;
    let minL = 255;
    let maxL = 0;
    for (let i = 0; i < d.length; i += 16) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum < minL) minL = lum;
      if (lum > maxL) maxL = lum;
    }
    const span = maxL - minL;
    if (span >= 35 && span < 210) {
      const scale = 255 / span;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const stretched = Math.max(0, Math.min(255, Math.round((lum - minL) * scale)));
        d[i] = stretched;
        d[i + 1] = stretched;
        d[i + 2] = stretched;
      }
      ctx.putImageData(imgData, 0, 0);
    }
  } catch {
    // Fallback to clean unstretched canvas PNG if pixel buffer unavailable
  }

  const encoded = await canvas.encode('png');
  return Buffer.from(encoded);
}

/**
 * Performs 100% local offline OCR on an image buffer using Tesseract.js.
 */
export async function extractTextFromImageLocal(imageBuffer: Buffer): Promise<{
  text: string;
  confidence: number;
}> {
  if (IS_SERVERLESS_RUNTIME || !hasLocalOcrAssets()) {
    throw new Error('Local offline image OCR is unavailable in serverless runtime.');
  }
  const preparedPng = await preprocessImageForOcr(imageBuffer);
  return enqueueOcrTask(async () => {
    const worker = await getOcrWorker();
    const { data } = await worker.recognize(preparedPng);
    const cleaned = cleanOcrNoise(data.text || '');
    return {
      text: cleaned,
      confidence: typeof data.confidence === 'number' ? data.confidence : 0,
    };
  });
}

function buildLinesFromItems(items: PdfTextItem[], medianFont: number): PdfLine[] {
  const nonEmpty = items.filter((it) => it.str && it.str.trim().length > 0);
  if (nonEmpty.length === 0) return [];

  const yTol = Math.max(3, medianFont * 0.48);
  const sorted = [...nonEmpty].sort((a, b) => {
    if (Math.abs(a.y - b.y) > yTol) return b.y - a.y;
    return a.x - b.x;
  });

  const rows: PdfTextItem[][] = [];
  for (const item of sorted) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].y - item.y) <= yTol) {
      lastRow.push(item);
    } else {
      rows.push([item]);
    }
  }

  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    const rowFont =
      row.reduce((s, it) => s + (it.fontSize || medianFont), 0) / Math.max(1, row.length);
    const spaceThreshold = Math.max(1.8, rowFont * 0.22);
    const columnGapThreshold = Math.max(15, rowFont * 1.9);

    let boldChars = 0;
    let totalChars = 0;
    for (const it of row) {
      const len = it.str.trim().length;
      totalChars += len;
      if (/bold|black|heavy|demi|semibold|medi/i.test(it.fontFamily || '')) {
        boldChars += len;
      }
    }
    const isBold = totalChars > 0 && boldChars / totalChars >= 0.7;

    const cells: Array<{ x: number; xEnd: number; text: string }> = [];
    let curCellText = row[0].str;
    let curCellX = row[0].x;
    let prevEnd = row[0].x + Math.max(0, row[0].width);

    for (let i = 1; i < row.length; i++) {
      const it = row[i];
      const gap = it.x - prevEnd;
      if (gap >= columnGapThreshold) {
        cells.push({ x: curCellX, xEnd: prevEnd, text: curCellText.trim() });
        curCellText = it.str;
        curCellX = it.x;
      } else if (gap > spaceThreshold && !curCellText.endsWith(' ') && !it.str.startsWith(' ')) {
        curCellText += ' ' + it.str;
      } else {
        curCellText += it.str;
      }
      prevEnd = Math.max(prevEnd, it.x + Math.max(0, it.width));
    }
    cells.push({ x: curCellX, xEnd: prevEnd, text: curCellText.trim() });

    const cleanCells = cells.filter((c) => c.text.length > 0);
    const joinedText =
      cleanCells.length >= 2
        ? cleanCells.map((c) => c.text.replace(/\s+/g, ' ').trim()).join('   ')
        : cleanCells.map((c) => c.text).join(' ').replace(/\s+/g, ' ').trim();

    return {
      y: row[0].y,
      xStart: row[0].x,
      xEnd: prevEnd,
      fontSize: rowFont,
      isBold,
      text: joinedText,
      cells: cleanCells,
    };
  });
}

function splitTwoColumnItemsIfNeeded(items: PdfTextItem[], medianFont = 11): PdfTextItem[][] {
  const nonEmpty = items.filter((it) => it.str && it.str.trim().length > 0);
  if (nonEmpty.length < 24) return [nonEmpty];

  const minX = Math.min(...nonEmpty.map((it) => it.x));
  const maxX = Math.max(...nonEmpty.map((it) => it.x + Math.max(0, it.width)));
  const pageSpan = maxX - minX;
  if (pageSpan < 260) return [nonEmpty];

  const midX = minX + pageSpan * 0.5;
  const gutterHalf = Math.max(8, pageSpan * 0.025);

  // Inspect y-rows first so horizontal multi-column comparison tables are NEVER sliced down midX
  const yTol = Math.max(3, medianFont * 0.48);
  const byY = [...nonEmpty].sort((a, b) => b.y - a.y);
  const yRows: PdfTextItem[][] = [];
  for (const it of byY) {
    const last = yRows[yRows.length - 1];
    if (last && Math.abs(last[0].y - it.y) <= yTol) last.push(it);
    else yRows.push([it]);
  }

  let threePlusCellRows = 0;
  let alignedTableLikeRows = 0;
  let twoColumnProseRows = 0;

  for (const row of yRows) {
    const sorted = [...row].sort((a, b) => a.x - b.x);
    let gaps = 0;
    const cellXs: number[] = [sorted[0].x];
    let prevEnd = sorted[0].x + Math.max(0, sorted[0].width);
    for (let k = 1; k < sorted.length; k++) {
      const gap = sorted[k].x - prevEnd;
      if (gap >= Math.max(15, medianFont * 1.9)) {
        gaps++;
        cellXs.push(sorted[k].x);
      }
      prevEnd = Math.max(prevEnd, sorted[k].x + Math.max(0, sorted[k].width));
    }
    if (gaps >= 2) threePlusCellRows++;
    const leftText = sorted
      .filter((it) => it.x + it.width * 0.5 < midX)
      .map((it) => it.str)
      .join(' ')
      .trim();
    const rightText = sorted
      .filter((it) => it.x + it.width * 0.5 >= midX)
      .map((it) => it.str)
      .join(' ')
      .trim();
    if (leftText && rightText) {
      // Table rows usually have short header/cell phrases on left vs prose columns with long continuous text
      if (gaps >= 1 && leftText.length <= 36 && rightText.length <= 55 && !/[.!?]$/.test(leftText)) {
        alignedTableLikeRows++;
      } else if (leftText.length >= 24 && rightText.length >= 24) {
        twoColumnProseRows++;
      }
    }
  }

  // Abort two-column splitting when the page predominantly holds multi-column tables
  if (threePlusCellRows >= 2 || (alignedTableLikeRows >= 3 && alignedTableLikeRows > twoColumnProseRows)) {
    return [nonEmpty];
  }

  // Count how many items cross the center gutter vs sit cleanly on left/right
  let leftCount = 0;
  let rightCount = 0;
  let crossingCount = 0;
  for (const it of nonEmpty) {
    const itEnd = it.x + Math.max(0, it.width);
    if (itEnd <= midX - gutterHalf) leftCount++;
    else if (it.x >= midX + gutterHalf) rightCount++;
    else crossingCount++;
  }

  // Only split into two columns when the central gutter is strongly clean
  if (
    leftCount >= 10 &&
    rightCount >= 10 &&
    twoColumnProseRows >= 4 &&
    crossingCount <= Math.max(3, nonEmpty.length * 0.08)
  ) {
    const fullWidthBand = nonEmpty.filter(
      (it) => it.x < midX - gutterHalf && it.x + it.width > midX + gutterHalf
    );
    const minFullWidthY =
      fullWidthBand.length > 0 ? Math.min(...fullWidthBand.map((it) => it.y)) : Infinity;
    const fullWidthTop = fullWidthBand.filter((it) => it.y >= minFullWidthY - yTol);
    const colItems = nonEmpty.filter((it) => !fullWidthTop.includes(it));
    const left = colItems.filter((it) => it.x + it.width * 0.5 < midX);
    const right = colItems.filter((it) => it.x + it.width * 0.5 >= midX);
    const result: PdfTextItem[][] = [];
    if (fullWidthTop.length > 0) result.push(fullWidthTop);
    if (left.length > 0) result.push(left);
    if (right.length > 0) result.push(right);
    return result;
  }

  return [nonEmpty];
}

function formatLinesWithTablesAndHeadings(
  lines: PdfLine[],
  medianFont: number,
  isFirstPage = false
): string {
  if (lines.length === 0) return '';
  const output: string[] = [];
  let i = 0;
  const xAlignTol = Math.max(24, medianFont * 2.4);

  const findNearestColAnchor = (x: number, anchors: number[]): number => {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let idx = 0; idx < anchors.length; idx++) {
      const dist = Math.abs(x - anchors[idx]);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    }
    return bestIdx;
  };

  const looksLikeHeadingLine = (line: PdfLine): boolean => {
    const clean = line.text.replace(/\s+/g, ' ').trim();
    if (!clean) return false;
    const wordCount = clean.split(/\s+/).filter(Boolean).length;
    if (wordCount < 1 || wordCount > 14 || clean.length > 105) return false;
    if (/[.!?;]$/.test(clean) || /^[-*•▪◦#]/.test(clean)) return false;
    if (/^(?:page\s+\d+|\d+)$/i.test(clean)) return false;
    if (/^(?:table|figure|fig\.?)\s+\d+\b/i.test(clean)) return false;
    if (line.cells.length >= 2 && clean.includes('   ')) return false;
    if (line.fontSize >= medianFont * 1.15) return true;
    if (
      line.isBold &&
      line.fontSize >= medianFont * 0.96 &&
      wordCount <= 9 &&
      !/\b(?:is|are|was|were|has|have|had|can|will)\b/i.test(clean)
    ) {
      return true;
    }
    return false;
  };

  while (i < lines.length) {
    // Check for multi-row column-aligned PDF table (>= 2 aligned rows with >= 2 columns, supporting wrapped cells)
    if (lines[i].cells.length >= 2 && lines[i].cells.length <= 7) {
      const colAnchors = lines[i].cells.map((c) => c.x);
      const maxCols = colAnchors.length;
      const assembledRows: string[][] = [
        lines[i].cells.map((c) => c.text.replace(/\s+/g, ' ').replace(/\|/g, '/').trim()),
      ];
      let j = i + 1;
      let multiCellRowCount = 1;

      while (j < lines.length) {
        const cur = lines[j];
        const prev = lines[j - 1];
        const dy = Math.abs(prev.y - cur.y);

        if (cur.cells.length >= 2 && cur.cells.length <= maxCols + 1) {
          // Verify that at least 2 cells align reasonably with established column anchors
          const matchedCols = cur.cells.filter((c) =>
            colAnchors.some((ax) => Math.abs(c.x - ax) <= xAlignTol * 2.2)
          ).length;
          if (matchedCols >= 2 || (maxCols === 2 && Math.abs(cur.cells[1].x - colAnchors[1]) <= xAlignTol * 2.8)) {
            const rowVals = new Array<string>(maxCols).fill('');
            for (const c of cur.cells) {
              const targetCol = findNearestColAnchor(c.x, colAnchors);
              const val = c.text.replace(/\s+/g, ' ').replace(/\|/g, '/').trim();
              rowVals[targetCol] = rowVals[targetCol] ? `${rowVals[targetCol]} ${val}` : val;
            }
            assembledRows.push(rowVals);
            multiCellRowCount++;
            j++;
            continue;
          }
          break;
        }

        // Handle wrapped cell text inside a multi-line table row
        if (cur.cells.length === 1 && dy <= medianFont * 2.35 && cur.text.trim().length <= 105) {
          const singleCell = cur.cells[0];
          const targetCol = findNearestColAnchor(singleCell.x, colAnchors);
          const nextRowLooksTabular =
            j + 1 < lines.length &&
            lines[j + 1].cells.length >= 2 &&
            lines[j + 1].cells.some((c) => Math.abs(c.x - colAnchors[1]) <= xAlignTol * 2.5);

          if (targetCol >= 1 || nextRowLooksTabular) {
            const lastRow = assembledRows[assembledRows.length - 1];
            const val = singleCell.text.replace(/\s+/g, ' ').replace(/\|/g, '/').trim();
            lastRow[targetCol] = lastRow[targetCol] ? `${lastRow[targetCol]} ${val}` : val;
            j++;
            continue;
          }
        }
        break;
      }

      const avgCellLen =
        assembledRows.slice(0, 3).reduce((acc, r) => acc + r.join(' ').length, 0) /
        Math.max(1, Math.min(3, assembledRows.length) * maxCols);
      const headerLooksShort = assembledRows[0].every((c) => c.length <= 48);

      if (
        (multiCellRowCount >= 3 || (multiCellRowCount === 2 && headerLooksShort && avgCellLen <= 55)) &&
        maxCols >= 2 &&
        maxCols <= 7
      ) {
        const headerCells = assembledRows[0].map((c) => c || 'Column');
        output.push(`| ${headerCells.join(' | ')} |`);
        output.push(`| ${headerCells.map(() => '---').join(' | ')} |`);
        for (let r = 1; r < assembledRows.length; r++) {
          const cells = assembledRows[r].map((c) => c || '—');
          output.push(`| ${cells.slice(0, maxCols).join(' | ')} |`);
        }
        output.push('');
        i = j;
        continue;
      }
    }

    const line = lines[i];
    const clean = line.text.replace(/\s+/g, ' ').trim();
    if (!clean) {
      i++;
      continue;
    }

    if (looksLikeHeadingLine(line)) {
      // Merge wrapped multi-line heading when consecutive lines share font size & close y spacing
      const headingParts = [clean];
      let j = i + 1;
      while (j < lines.length && headingParts.length < 2) {
        const nxt = lines[j];
        const dy = Math.abs(lines[j - 1].y - nxt.y);
        if (
          dy <= line.fontSize * 1.75 &&
          Math.abs(nxt.fontSize - line.fontSize) <= Math.max(0.8, line.fontSize * 0.08) &&
          nxt.isBold === line.isBold &&
          looksLikeHeadingLine(nxt)
        ) {
          headingParts.push(nxt.text.replace(/\s+/g, ' ').trim());
          j++;
        } else {
          break;
        }
      }
      const mergedHeading = headingParts.join(' ').trim();
      const isBannerTitle =
        isFirstPage &&
        output.length === 0 &&
        (line.fontSize >= medianFont * 1.42 || (line.isBold && line.fontSize >= medianFont * 1.24));
      const tag = isBannerTitle ? '#' : line.fontSize >= medianFont * 1.24 ? '##' : '###';
      output.push('');
      output.push(`${tag} ${mergedHeading}`);
      i = j;
      continue;
    }

    output.push(line.text.trim());
    i++;
  }

  return output
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export type PdfLocalExtractionStatus =
  | 'ok'
  | 'empty'
  | 'corrupt'
  | 'encrypted'
  | 'no_text';

export interface PdfLocalExtractionResult {
  status: PdfLocalExtractionStatus;
  text: string;
  pageCount: number | null;
  extractionMethod: 'pdf-text' | 'pdf-ocr';
  partialOcr?: boolean;
  errorMessage?: string;
}

/**
 * unpdf/PDF.js transfers and detaches the backing ArrayBuffer of any Uint8Array passed in.
 * Always create an isolated copy before calling extractTextItems, extractText, or renderPageAsImage.
 */
function clonePdfBytes(pdfBuffer: Buffer): Uint8Array {
  const copy = new Uint8Array(pdfBuffer.byteLength);
  copy.set(pdfBuffer);
  return copy;
}

function hasPdfMagicHeader(pdfBuffer: Buffer): boolean {
  if (!pdfBuffer || pdfBuffer.byteLength < 5) return false;
  const head = pdfBuffer.subarray(0, Math.min(1024, pdfBuffer.byteLength)).toString('latin1');
  return head.includes('%PDF-');
}

function isPdfPasswordError(err: unknown): boolean {
  const name = (err as { name?: string })?.name || '';
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    name === 'PasswordException' ||
    msg.includes('password') ||
    msg.includes('encrypted') ||
    msg.includes('incorrect password')
  );
}

function isPdfCorruptError(err: unknown): boolean {
  const name = (err as { name?: string })?.name || '';
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    name === 'InvalidPDFException' ||
    name === 'FormatError' ||
    name === 'MissingPDFException' ||
    msg.includes('invalid pdf structure') ||
    msg.includes('invalid pdf') ||
    msg.includes('bad xref') ||
    msg.includes('pdf header not found')
  );
}

function joinPerPageText(pages: string[]): string {
  return pages
    .map((pg, idx) => (pg.trim() ? `[Page ${idx + 1}]\n${pg.trim()}` : ''))
    .filter(Boolean)
    .join('\n\n')
    .trim();
}

function countUnicodeWords(text: string): number {
  return (text.match(/\p{L}{2,}/gu) || []).length;
}

/**
 * Extracts rich layout-aware text (headings by font size, column ordering, and PDF tables)
 * from born-digital PDFs, automatically falling back to extractText and local Tesseract OCR
 * on scanned PDFs or sparse/image-only pages — with explicit validation for empty, corrupted,
 * and password-protected files.
 */
export async function extractPdfContentLocal(
  pdfBuffer: Buffer
): Promise<PdfLocalExtractionResult> {
  if (!pdfBuffer || pdfBuffer.byteLength === 0) {
    return {
      status: 'empty',
      text: '',
      pageCount: 0,
      extractionMethod: 'pdf-text',
      errorMessage: 'The uploaded PDF file is empty (0 bytes).',
    };
  }

  if (!hasPdfMagicHeader(pdfBuffer)) {
    return {
      status: 'corrupt',
      text: '',
      pageCount: null,
      extractionMethod: 'pdf-text',
      errorMessage:
        'This file does not appear to be a valid PDF document or may be corrupted. Please re-export the PDF and try again.',
    };
  }

  let pageCount: number | null = null;
  let perPageFromItems: string[] = [];
  let extractItemsError: unknown = null;

  try {
    const itemResult = await extractTextItems(clonePdfBytes(pdfBuffer));
    pageCount = itemResult.totalPages;

    const allFontSizes: number[] = [];
    for (const pageItems of itemResult.items as PdfTextItem[][]) {
      for (const it of pageItems) {
        if (it.str.trim() && it.fontSize > 4 && it.fontSize < 64) {
          allFontSizes.push(it.fontSize);
        }
      }
    }
    allFontSizes.sort((a, b) => a - b);
    const medianFont =
      allFontSizes.length > 0 ? allFontSizes[Math.floor(allFontSizes.length * 0.5)] : 11;

    perPageFromItems = (itemResult.items as PdfTextItem[][]).map((pageItems, pageIdx) => {
      const regions = splitTwoColumnItemsIfNeeded(pageItems, medianFont);
      const regionTexts = regions
        .map((reg, regIdx) => {
          const lines = buildLinesFromItems(reg, medianFont);
          return formatLinesWithTablesAndHeadings(lines, medianFont, pageIdx === 0 && regIdx === 0);
        })
        .filter(Boolean);
      return regionTexts.join('\n\n').trim();
    });
  } catch (err: unknown) {
    extractItemsError = err;
    if (isPdfPasswordError(err)) {
      return {
        status: 'encrypted',
        text: '',
        pageCount,
        extractionMethod: 'pdf-text',
        errorMessage:
          'This PDF is password-protected or encrypted. Please remove the password protection and try again.',
      };
    }
  }

  const combinedFromItems = joinPerPageText(perPageFromItems);
  let perPageDigitalText: string[] = [...perPageFromItems];
  let extractTextError: unknown = null;

  const shouldTryExtractText =
    Boolean(extractItemsError) ||
    perPageFromItems.length === 0 ||
    perPageFromItems.every((t) => t.trim().length < 25) ||
    !isReadableAcademicText(combinedFromItems);

  if (shouldTryExtractText) {
    try {
      const pdfRes = await extractText(clonePdfBytes(pdfBuffer), { mergePages: false });
      pageCount = pageCount ?? pdfRes.totalPages;
      const pdfPages = Array.isArray(pdfRes.text) ? pdfRes.text : [String(pdfRes.text || '')];
      const perPageFromExtractText = pdfPages.map((pg) => pg.replace(/[ \t]+/g, ' ').trim());
      const combinedFromExtractText = joinPerPageText(perPageFromExtractText);

      const itemsReadable = isReadableAcademicText(combinedFromItems);
      const extractReadable = isReadableAcademicText(combinedFromExtractText);
      const itemsWords = countUnicodeWords(combinedFromItems);
      const extractWords = countUnicodeWords(combinedFromExtractText);

      if (extractReadable && !itemsReadable) {
        perPageDigitalText = perPageFromExtractText;
      } else if (
        extractReadable &&
        itemsReadable &&
        extractWords >= itemsWords * 1.35 &&
        extractWords - itemsWords >= 20
      ) {
        perPageDigitalText = perPageFromExtractText;
      } else if (!itemsReadable && combinedFromExtractText.length > combinedFromItems.length) {
        perPageDigitalText = perPageFromExtractText;
      }
    } catch (err: unknown) {
      extractTextError = err;
      if (isPdfPasswordError(err)) {
        return {
          status: 'encrypted',
          text: '',
          pageCount,
          extractionMethod: 'pdf-text',
          errorMessage:
            'This PDF is password-protected or encrypted. Please remove the password protection and try again.',
        };
      }
    }
  }

  // If BOTH digital PDF parsers failed with corrupt/malformed errors and produced 0 pages, classify cleanly
  if (
    perPageDigitalText.length === 0 &&
    !pageCount &&
    (isPdfCorruptError(extractItemsError) || isPdfCorruptError(extractTextError))
  ) {
    return {
      status: 'corrupt',
      text: '',
      pageCount: null,
      extractionMethod: 'pdf-text',
      errorMessage:
        'This PDF file appears corrupted or invalid. Please re-export the PDF and try again.',
    };
  }

  const totalPages = pageCount ?? perPageDigitalText.length;
  const combinedDigital = joinPerPageText(perPageDigitalText);
  const ocrDeadline = Date.now() + 42_000;

  if (isReadableAcademicText(combinedDigital)) {
    // Selectively OCR individual image-only/scanned pages inside hybrid PDFs when local OCR is available
    if (!IS_SERVERLESS_RUNTIME && hasLocalOcrAssets()) {
      const sparsePages: number[] = [];
      if (totalPages > 0 && totalPages <= 25) {
        for (let i = 0; i < perPageDigitalText.length; i++) {
          if (countUnicodeWords(perPageDigitalText[i]) < 8) {
            sparsePages.push(i + 1);
          }
        }
      }

      if (sparsePages.length > 0 && sparsePages.length <= 12) {
        for (const pageNum of sparsePages) {
          if (Date.now() >= ocrDeadline) break;
          try {
            const pagePng = await renderPageAsImage(clonePdfBytes(pdfBuffer), pageNum, {
              canvasImport: () => import('@napi-rs/canvas'),
              scale: 1.85,
              format: 'png',
            });
            const ocrPage = await extractTextFromImageLocal(Buffer.from(pagePng));
            if (ocrPage.text && isReadableAcademicText(ocrPage.text)) {
              perPageDigitalText[pageNum - 1] = ocrPage.text;
            }
          } catch {
            // Keep existing digital text if single-page OCR fails
          }
        }
        return {
          status: 'ok',
          text: joinPerPageText(perPageDigitalText),
          pageCount: totalPages,
          extractionMethod: 'pdf-text',
        };
      }
    }

    return {
      status: 'ok',
      text: combinedDigital,
      pageCount: totalPages,
      extractionMethod: 'pdf-text',
    };
  }

  // Full scanned PDF local OCR pipeline (non-serverless only; serverless uses Gemini multimodal PDF extraction)
  if (!IS_SERVERLESS_RUNTIME && hasLocalOcrAssets() && totalPages > 0) {
    const maxOcrPages = Math.min(totalPages, 25);
    const ocrPages: string[] = [];
    let stoppedEarly = false;

    for (let pageNum = 1; pageNum <= maxOcrPages; pageNum++) {
      if (Date.now() >= ocrDeadline) {
        stoppedEarly = true;
        break;
      }
      try {
        const pagePng = await renderPageAsImage(clonePdfBytes(pdfBuffer), pageNum, {
          canvasImport: () => import('@napi-rs/canvas'),
          scale: 2.0,
          format: 'png',
        });
        const ocrResult = await extractTextFromImageLocal(Buffer.from(pagePng));
        if (ocrResult.text) {
          ocrPages.push(`[Page ${pageNum}]\n${ocrResult.text}`);
        }
      } catch {
        // Skip unreadable page
      }
    }

    const combinedOcr = ocrPages.join('\n\n').trim();
    if (combinedOcr && isReadableAcademicText(combinedOcr)) {
      return {
        status: 'ok',
        text: combinedOcr,
        pageCount: totalPages,
        extractionMethod: 'pdf-ocr',
        ...(stoppedEarly ? { partialOcr: true } : {}),
      };
    }
  }

  return {
    status: 'no_text',
    text: '',
    pageCount: totalPages || pageCount,
    extractionMethod: 'pdf-text',
  };
}
