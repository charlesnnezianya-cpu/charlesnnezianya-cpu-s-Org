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
  if (clean.length < 40) return false;
  const totalTokens = clean.split(/\s+/).filter(Boolean);
  if (totalTokens.length < 6) return false;
  const alphaWords = clean.match(/\b[a-zA-Z]{2,}\b/g) || [];
  const alphaRatio = alphaWords.length / totalTokens.length;
  if (alphaWords.length < 6 || alphaRatio < 0.28) return false;
  if (/(?:%PDF-|endobj|endstream|flatedecode)/i.test(clean.slice(0, 400))) return false;
  return true;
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
    return {
      y: row[0].y,
      xStart: row[0].x,
      xEnd: prevEnd,
      fontSize: rowFont,
      text: cleanCells.map((c) => c.text).join(' ').replace(/\s+/g, ' ').trim(),
      cells: cleanCells,
    };
  });
}

function splitTwoColumnItemsIfNeeded(items: PdfTextItem[]): PdfTextItem[][] {
  const nonEmpty = items.filter((it) => it.str && it.str.trim().length > 0);
  if (nonEmpty.length < 24) return [nonEmpty];

  const minX = Math.min(...nonEmpty.map((it) => it.x));
  const maxX = Math.max(...nonEmpty.map((it) => it.x + Math.max(0, it.width)));
  const pageSpan = maxX - minX;
  if (pageSpan < 260) return [nonEmpty];

  const midX = minX + pageSpan * 0.5;
  const gutterHalf = Math.max(8, pageSpan * 0.025);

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
    crossingCount <= Math.max(3, nonEmpty.length * 0.08)
  ) {
    const fullWidthTop = nonEmpty.filter(
      (it) => it.x < midX - gutterHalf && it.x + it.width > midX + gutterHalf
    );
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

function formatLinesWithTablesAndHeadings(lines: PdfLine[], medianFont: number): string {
  if (lines.length === 0) return '';
  const output: string[] = [];
  let i = 0;

  while (i < lines.length) {
    // Check for multi-row column-aligned PDF table (>= 3 consecutive rows with >= 2 aligned columns)
    if (lines[i].cells.length >= 2) {
      let j = i;
      const tableColCount = lines[i].cells.length;
      while (
        j < lines.length &&
        lines[j].cells.length >= 2 &&
        Math.abs(lines[j].cells.length - tableColCount) <= 1
      ) {
        j++;
      }
      if (j - i >= 3) {
        const tableRows = lines.slice(i, j);
        // Verify reasonable horizontal column consistency across rows
        const maxCols = Math.max(...tableRows.map((r) => r.cells.length));
        if (maxCols >= 2 && maxCols <= 7) {
          const headerCells = tableRows[0].cells.map((c) => c.text.replace(/\|/g, '/'));
          while (headerCells.length < maxCols) headerCells.push('');
          output.push(`| ${headerCells.join(' | ')} |`);
          output.push(`| ${headerCells.map(() => '---').join(' | ')} |`);
          for (let r = 1; r < tableRows.length; r++) {
            const cells = tableRows[r].cells.map((c) => c.text.replace(/\|/g, '/'));
            while (cells.length < maxCols) cells.push('');
            output.push(`| ${cells.slice(0, maxCols).join(' | ')} |`);
          }
          output.push('');
          i = j;
          continue;
        }
      }
    }

    const line = lines[i];
    const clean = line.text.trim();
    if (!clean) {
      i++;
      continue;
    }

    const wordCount = clean.split(/\s+/).filter(Boolean).length;
    const isLikelyHeading =
      wordCount >= 1 &&
      wordCount <= 12 &&
      clean.length <= 88 &&
      !/[.!?;]$/.test(clean) &&
      !/^[-*•▪◦]/.test(clean) &&
      !/^#/.test(clean) &&
      line.fontSize >= medianFont * 1.16;

    if (isLikelyHeading) {
      const tag = line.fontSize >= medianFont * 1.32 ? '##' : '###';
      output.push('');
      output.push(`${tag} ${clean}`);
    } else {
      output.push(clean);
    }
    i++;
  }

  return output
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extracts rich layout-aware text (headings by font size, column ordering, and PDF tables)
 * from born-digital PDFs, automatically falling back to local Tesseract OCR on scanned PDFs
 * or sparse/image-only pages — with zero external cloud AI calls.
 */
export async function extractPdfContentLocal(pdfBuffer: Buffer): Promise<{
  text: string;
  pageCount: number | null;
  extractionMethod: 'pdf-text' | 'pdf-ocr';
}> {
  const uint8 = new Uint8Array(pdfBuffer);
  let pageCount: number | null = null;
  const perPageDigitalText: string[] = [];

  try {
    const itemResult = await extractTextItems(uint8);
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

    for (let pIdx = 0; pIdx < itemResult.items.length; pIdx++) {
      const pageItems = itemResult.items[pIdx] as PdfTextItem[];
      const regions = splitTwoColumnItemsIfNeeded(pageItems);
      const regionTexts = regions
        .map((reg) => {
          const lines = buildLinesFromItems(reg, medianFont);
          return formatLinesWithTablesAndHeadings(lines, medianFont);
        })
        .filter(Boolean);
      perPageDigitalText.push(regionTexts.join('\n\n').trim());
    }
  } catch {
    // Fallback to unpdf extractText below
  }

  // Fallback or supplement if extractTextItems yielded sparse results on a text PDF
  if (perPageDigitalText.every((t) => t.length < 25)) {
    try {
      const pdfRes = await extractText(uint8, { mergePages: false });
      pageCount = pdfRes.totalPages;
      const pdfPages = Array.isArray(pdfRes.text) ? pdfRes.text : [String(pdfRes.text || '')];
      perPageDigitalText.length = 0;
      for (const pg of pdfPages) {
        perPageDigitalText.push(pg.replace(/[ \t]+/g, ' ').trim());
      }
    } catch {
      // Proceed to scanned PDF local OCR fallback
    }
  }

  const totalPages = pageCount ?? perPageDigitalText.length;
  const combinedDigital = perPageDigitalText
    .map((pg, idx) => (pg ? `[Page ${idx + 1}]\n${pg}` : ''))
    .filter(Boolean)
    .join('\n\n')
    .trim();

  if (isReadableAcademicText(combinedDigital)) {
    // Selectively OCR individual image-only/scanned pages inside hybrid PDFs when local OCR is available
    if (!IS_SERVERLESS_RUNTIME && hasLocalOcrAssets()) {
      const sparsePages: number[] = [];
      if (totalPages > 0 && totalPages <= 25) {
        for (let i = 0; i < perPageDigitalText.length; i++) {
          const alphaCount = (perPageDigitalText[i].match(/\b[a-zA-Z]{2,}\b/g) || []).length;
          if (alphaCount < 8) {
            sparsePages.push(i + 1);
          }
        }
      }

      if (sparsePages.length > 0 && sparsePages.length <= 12) {
        for (const pageNum of sparsePages) {
          try {
            const pagePng = await renderPageAsImage(uint8, pageNum, {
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
        const hybridMerged = perPageDigitalText
          .map((pg, idx) => (pg ? `[Page ${idx + 1}]\n${pg}` : ''))
          .filter(Boolean)
          .join('\n\n')
          .trim();
        return {
          text: hybridMerged,
          pageCount: totalPages,
          extractionMethod: 'pdf-text',
        };
      }
    }

    return {
      text: combinedDigital,
      pageCount: totalPages,
      extractionMethod: 'pdf-text',
    };
  }

  // Full scanned PDF local OCR pipeline (non-serverless only; serverless uses Gemini multimodal PDF extraction)
  if (!IS_SERVERLESS_RUNTIME && hasLocalOcrAssets() && totalPages > 0) {
    const maxOcrPages = Math.min(totalPages, 25);
    const ocrPages: string[] = [];

    for (let pageNum = 1; pageNum <= maxOcrPages; pageNum++) {
      try {
        const pagePng = await renderPageAsImage(uint8, pageNum, {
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
        text: combinedOcr,
        pageCount: totalPages,
        extractionMethod: 'pdf-ocr',
      };
    }
  }

  return {
    text: '',
    pageCount,
    extractionMethod: 'pdf-text',
  };
}
