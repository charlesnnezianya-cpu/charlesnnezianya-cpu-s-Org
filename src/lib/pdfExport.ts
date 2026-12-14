import type { StructuredSummary, SummaryLevel } from '../types/brainstine';
import { sanitizeStructuredSummary } from './summarySanitizer.ts';

const LEVEL_LABELS: Record<SummaryLevel, string> = {
  short: 'Short Summary',
  simple: 'Simple Summary',
  detailed: 'Detailed Summary',
  comprehensive: 'Comprehensive Study Notes',
};

export interface PdfRasterImage {
  jpegBytes: Uint8Array;
  width: number;
  height: number;
  caption?: string;
}

export interface ConversationPdfMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: string;
  knowledgeSource?: string;
  stageLabel?: string;
  sources?: Array<{ documentTitle: string; pageNumber?: number | null }>;
  images?: PdfRasterImage[];
  imageSources?: Array<{ url: string; caption?: string }>;
}

export interface TutorPdfExportInput {
  title: string;
  subjectArea?: string;
  tutorMode?: string;
  currentStep?: number;
  documentTitle?: string;
  messages: ConversationPdfMessage[];
}

export interface ChatPdfExportInput {
  title: string;
  subjectArea?: string;
  documentTitle?: string;
  messages: ConversationPdfMessage[];
}

function cleanLatexAndSymbols(text: string): string {
  return String(text || '')
    // Convert common LaTeX fractions/roots/operators to clean readable ASCII notation
    .replace(/\$\$([\s\S]*?)\$\$/g, (_, expr) => ` ${String(expr).trim()} `)
    .replace(/\$([^$\n]+)\$/g, (_, expr) => String(expr).trim())
    .replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\s*\{([^{}]+)\}/g, 'sqrt($1)')
    .replace(/\\times\b/g, 'x')
    .replace(/\\cdot\b/g, '*')
    .replace(/\\div\b/g, '/')
    .replace(/\\pm\b/g, '+/-')
    .replace(/\\leq\b|\\le\b/g, '<=')
    .replace(/\\geq\b|\\ge\b/g, '>=')
    .replace(/\\neq\b|\\ne\b/g, '!=')
    .replace(/\\approx\b/g, '~=')
    .replace(/\\equiv\b/g, '===')
    .replace(/\\rightarrow\b|\\to\b/g, '->')
    .replace(/\\leftarrow\b/g, '<-')
    .replace(/\\leftrightarrow\b/g, '<->')
    .replace(/\\Rightarrow\b/g, '=>')
    .replace(/\\alpha\b/g, 'alpha')
    .replace(/\\beta\b/g, 'beta')
    .replace(/\\gamma\b/g, 'gamma')
    .replace(/\\delta\b/g, 'delta')
    .replace(/\\Delta\b/g, 'Delta')
    .replace(/\\theta\b/g, 'theta')
    .replace(/\\lambda\b/g, 'lambda')
    .replace(/\\mu\b/g, 'mu')
    .replace(/\\pi\b/g, 'pi')
    .replace(/\\rho\b/g, 'rho')
    .replace(/\\sigma\b/g, 'sigma')
    .replace(/\\Sigma\b/g, 'Sigma')
    .replace(/\\tau\b/g, 'tau')
    .replace(/\\phi\b/g, 'phi')
    .replace(/\\omega\b/g, 'omega')
    .replace(/\\Omega\b/g, 'Omega')
    .replace(/\\sum\b/g, 'sum ')
    .replace(/\\int\b/g, 'integral ')
    .replace(/\\infty\b/g, 'infinity')
    .replace(/\\partial\b/g, 'd')
    .replace(/\\text\s*\{([^{}]+)\}/g, '$1')
    .replace(/\\mathrm\s*\{([^{}]+)\}/g, '$1')
    .replace(/\\mathbf\s*\{([^{}]+)\}/g, '$1')
    .replace(/\\left|\\right/g, '');
}

function stripInlineMarkdown(text: string): string {
  return cleanLatexAndSymbols(text)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1');
}

function sanitizeAscii(text: string): string {
  return cleanLatexAndSymbols(text)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\u00D7/g, 'x')
    .replace(/\u00F7/g, '/')
    .replace(/\u00B1/g, '+/-')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2260/g, '!=')
    .replace(/\u2248/g, '~=')
    .replace(/\u2261/g, '===')
    .replace(/\u221D/g, '~')
    .replace(/\u221E/g, 'infinity')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2194/g, '<->')
    .replace(/\u21CC/g, '<=>')
    .replace(/\u21D2/g, '=>')
    .replace(/\u00B0/g, ' deg')
    .replace(/\u00B2/g, '^2')
    .replace(/\u00B3/g, '^3')
    .replace(/\u221A/g, 'sqrt')
    .replace(/\u222B/g, 'integral ')
    .replace(/\u2211/g, 'sum ')
    .replace(/\u2202/g, 'd')
    .replace(/\u2207/g, 'nabla ')
    .replace(/\u03B1/g, 'alpha')
    .replace(/\u03B2/g, 'beta')
    .replace(/\u03B3/g, 'gamma')
    .replace(/\u03B4/g, 'delta')
    .replace(/\u0394/g, 'Delta')
    .replace(/\u03B5/g, 'epsilon')
    .replace(/\u03B8/g, 'theta')
    .replace(/\u03BB/g, 'lambda')
    .replace(/[\u03BC\u00B5]/g, 'mu')
    .replace(/\u03C0/g, 'pi')
    .replace(/\u03C1/g, 'rho')
    .replace(/\u03C3/g, 'sigma')
    .replace(/\u03A3/g, 'Sigma')
    .replace(/\u03C4/g, 'tau')
    .replace(/\u03C6/g, 'phi')
    .replace(/\u03C9/g, 'omega')
    .replace(/\u03A9/g, 'Omega')
    .replace(/\u2080/g, '0')
    .replace(/\u2081/g, '1')
    .replace(/\u2082/g, '2')
    .replace(/\u2083/g, '3')
    .replace(/\u2084/g, '4')
    .replace(/\u2085/g, '5')
    .replace(/\u2086/g, '6')
    .replace(/\u2087/g, '7')
    .replace(/\u2088/g, '8')
    .replace(/\u2089/g, '9')
    .replace(/\u208A/g, '+')
    .replace(/\u208B/g, '-')
    .replace(/\u2070/g, '^0')
    .replace(/\u00B9/g, '^1')
    .replace(/\u2074/g, '^4')
    .replace(/\u2075/g, '^5')
    .replace(/\u2076/g, '^6')
    .replace(/\u2077/g, '^7')
    .replace(/\u2078/g, '^8')
    .replace(/\u2079/g, '^9')
    .replace(/\u207A/g, '^+')
    .replace(/\u207B/g, '^-')
    .replace(/\u207F/g, '^n')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfText(text: string): string {
  return sanitizeAscii(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizeAscii(text);
  if (!clean) return [];
  const safeMax = Math.max(8, maxChars);
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (current && current.length + 1 + word.length <= safeMax) {
      current = `${current} ${word}`;
    } else {
      if (current) {
        lines.push(current);
        current = '';
      }
      if (word.length > safeMax) {
        for (let i = 0; i < word.length; i += safeMax) {
          const chunk = word.slice(i, i + safeMax);
          if (i + safeMax < word.length) {
            lines.push(chunk);
          } else {
            current = chunk;
          }
        }
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Extracts width and height from JPEG SOF markers (SOF0..SOF3, etc.) so Node and browser
 * callers can embed JPEG buffers cleanly without requiring DOM APIs.
 */
export function parseJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (!bytes || bytes.byteLength < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 4 < bytes.byteLength) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    // Standalone markers without length payload
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (offset + 3 >= bytes.byteLength) break;
    const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (segLen < 2) break;

    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && offset + 8 < bytes.byteLength) {
      const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
      const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
      if (width > 0 && height > 0) {
        return { width, height };
      }
    }
    offset += 2 + segLen;
  }
  return null;
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  return new Uint8Array(0);
}

/**
 * Browser-safe helper to rasterize any image source (data URL, JPEG/PNG/WebP/signed URL)
 * into JPEG bytes suitable for embedding into PDFs.
 */
async function convertUrlToPdfRasterImage(
  url: string,
  caption?: string
): Promise<PdfRasterImage | null> {
  if (!url) return null;

  // Fast path: already a JPEG data URI -> decode directly (works in both Node & Browser)
  const jpegDataMatch = url.match(/^data:image\/jpe?g;base64,(.+)$/i);
  if (jpegDataMatch) {
    const bytes = decodeBase64ToBytes(jpegDataMatch[1]);
    const dims = parseJpegDimensions(bytes);
    if (dims && bytes.byteLength > 0) {
      return { jpegBytes: bytes, width: dims.width, height: dims.height, caption };
    }
  }

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  return new Promise<PdfRasterImage | null>((resolve) => {
    const img = new Image();
    if (!url.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 8000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const naturalW = img.naturalWidth || img.width;
        const naturalH = img.naturalHeight || img.height;
        if (!naturalW || !naturalH) {
          resolve(null);
          return;
        }
        // Cap embedded resolution to keep exported PDFs compact and crisp
        const maxDim = 1400;
        const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
        const targetW = Math.max(1, Math.round(naturalW * scale));
        const targetH = Math.max(1, Math.round(naturalH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        const b64 = dataUrl.split(',')[1];
        if (!b64) {
          resolve(null);
          return;
        }
        const bytes = decodeBase64ToBytes(b64);
        if (bytes.byteLength === 0) {
          resolve(null);
          return;
        }
        resolve({ jpegBytes: bytes, width: targetW, height: targetH, caption });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export async function prepareConversationImagesForPdf(
  messages: ConversationPdfMessage[]
): Promise<ConversationPdfMessage[]> {
  return Promise.all(
    messages.map(async (msg) => {
      if ((msg.images && msg.images.length > 0) || !msg.imageSources || msg.imageSources.length === 0) {
        return msg;
      }
      const converted = (
        await Promise.all(
          msg.imageSources.map((src) => convertUrlToPdfRasterImage(src.url, src.caption))
        )
      ).filter((item): item is PdfRasterImage => item !== null);
      return {
        ...msg,
        images: converted,
      };
    })
  );
}

type PdfFontId = 'F1' | 'F2' | 'F3' | 'F4'; // Helvetica, Helvetica-Bold, Helvetica-Oblique, Courier

interface PdfLineElement {
  kind: 'line';
  text: string;
  font: PdfFontId;
  size: number;
  spacingAfter: number;
  indentPt?: number;
  ruleAbove?: boolean;
  ruleBelow?: boolean;
  leftBarRgb?: [number, number, number];
  fillBgRgb?: [number, number, number];
  colorRgb?: [number, number, number];
  keepWithNext?: boolean;
}

interface PdfTableElement {
  kind: 'table';
  headers: string[];
  rows: string[][];
}

interface PdfImageElement {
  kind: 'image';
  image: PdfRasterImage;
}

type PdfElement = PdfLineElement | PdfTableElement | PdfImageElement;

class PdfDocumentBuilder {
  private readonly elements: PdfElement[] = [];

  pushSpacer(pt = 5) {
    this.elements.push({
      kind: 'line',
      text: '',
      font: 'F1',
      size: pt,
      spacingAfter: 2,
    });
  }

  pushHeading(text: string, size = 13) {
    if (this.elements.length > 0) {
      this.pushSpacer(6);
    }
    const wrapped = wrapText(stripInlineMarkdown(text), 72);
    wrapped.forEach((line, idx) => {
      this.elements.push({
        kind: 'line',
        text: line,
        font: 'F2',
        size,
        spacingAfter: idx === wrapped.length - 1 ? 5 : 3,
        ruleAbove: idx === 0,
        colorRgb: [0.06, 0.12, 0.24],
        keepWithNext: true,
      });
    });
  }

  pushSubheading(text: string, size = 11) {
    this.pushSpacer(3);
    const wrapped = wrapText(stripInlineMarkdown(text), 76);
    wrapped.forEach((line, idx) => {
      this.elements.push({
        kind: 'line',
        text: line,
        font: 'F2',
        size,
        spacingAfter: idx === wrapped.length - 1 ? 4 : 2,
        colorRgb: [0.11, 0.31, 0.85],
        keepWithNext: true,
      });
    });
  }

  pushBody(
    text: string,
    options: {
      indentPt?: number;
      font?: PdfFontId;
      size?: number;
      spacingAfter?: number;
      colorRgb?: [number, number, number];
      leftBarRgb?: [number, number, number];
      fillBgRgb?: [number, number, number];
      keepWithNext?: boolean;
      raw?: boolean;
    } = {}
  ) {
    const indentPt = options.indentPt ?? 0;
    const font = options.font ?? 'F1';
    const size = options.size ?? 10;
    const baseChars = font === 'F4' ? 78 : 88;
    const indentPenalty = Math.round(indentPt / 4.8);
    const maxChars = Math.max(24, baseChars - indentPenalty);
    const cleanText = options.raw ? text : stripInlineMarkdown(text);
    const wrapped = wrapText(cleanText, maxChars);
    wrapped.forEach((line, idx) => {
      this.elements.push({
        kind: 'line',
        text: line,
        font,
        size,
        spacingAfter: idx === wrapped.length - 1 ? (options.spacingAfter ?? 4.5) : 3.5,
        indentPt,
        colorRgb: options.colorRgb ?? [0.1, 0.14, 0.2],
        leftBarRgb: options.leftBarRgb,
        fillBgRgb: options.fillBgRgb,
        keepWithNext: options.keepWithNext,
      });
    });
  }

  pushRuleLine(
    text: string,
    options: {
      font?: PdfFontId;
      size?: number;
      spacingAfter?: number;
      ruleBelow?: boolean;
      colorRgb?: [number, number, number];
    } = {}
  ) {
    this.elements.push({
      kind: 'line',
      text,
      font: options.font ?? 'F3',
      size: options.size ?? 9.5,
      spacingAfter: options.spacingAfter ?? 7,
      ruleBelow: options.ruleBelow,
      colorRgb: options.colorRgb ?? [0.35, 0.42, 0.52],
    });
  }

  pushTable(headers: string[], rows: string[][]) {
    if (headers.length === 0 && rows.length === 0) return;
    const colCount = Math.max(
      headers.length,
      ...rows.map((r) => r.length),
      1
    );
    const normHeaders = Array.from({ length: colCount }, (_, i) =>
      stripInlineMarkdown(headers[i] || `Column ${i + 1}`)
    );
    const normRows = rows.map((row) =>
      Array.from({ length: colCount }, (_, i) => stripInlineMarkdown(row[i] || '-'))
    );
    this.elements.push({
      kind: 'table',
      headers: normHeaders,
      rows: normRows,
    });
  }

  pushImage(img: PdfRasterImage) {
    const dims = parseJpegDimensions(img.jpegBytes);
    const width = img.width > 0 ? img.width : dims?.width || 0;
    const height = img.height > 0 ? img.height : dims?.height || 0;
    if (width <= 0 || height <= 0 || img.jpegBytes.byteLength === 0) return;
    this.elements.push({
      kind: 'image',
      image: { ...img, width, height },
    });
  }

  /**
   * Renders rich academic Markdown (headings, paragraphs, tables, blockquotes/callouts,
   * lists, code/formula blocks, and [[DIAGRAM:...]] blocks) into clean PDF elements.
   */
  pushMarkdown(rawContent: string, baseIndent = 0) {
    const content = String(rawContent || '')
      .replace(/\[\[(?:CHAT|TUTOR)_META:[\s\S]*$/gi, '')
      .replace(/\r\n/g, '\n')
      .trim();
    if (!content) return;

    const lines = content.split('\n');
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      // Structured [[DIAGRAM:{...}]] block -> clean academic diagram summary box
      if (trimmed.startsWith('[[DIAGRAM:')) {
        const marker = trimmed.slice('[[DIAGRAM:'.length).replace(/\]\]$/, '').trim();
        try {
          const spec = JSON.parse(marker) as {
            title?: string;
            caption?: string;
            nodes?: Array<{ label: string; sublabel?: string }>;
            timelineEvents?: Array<{ dateLabel: string; title: string; detail?: string }>;
            chartSpec?: { items?: Array<{ label: string; formattedValue?: string; value?: number }> };
            infographicSpec?: { pillars?: Array<{ title: string; metricOrTag?: string; summary: string }> };
            comparisonMatrix?: { columns?: string[]; rows?: Array<{ aspect: string; values: string[] }> };
          };
          this.pushSpacer(3);
          this.pushBody(`Visual Diagram: ${spec.title || 'Concept Overview'}`, {
            indentPt: baseIndent + 8,
            font: 'F2',
            size: 10,
            spacingAfter: 2,
            leftBarRgb: [0.11, 0.31, 0.85],
            colorRgb: [0.06, 0.12, 0.24],
            keepWithNext: true,
          });
          if (spec.caption) {
            this.pushBody(spec.caption, {
              indentPt: baseIndent + 8,
              font: 'F3',
              size: 9.2,
              spacingAfter: 3,
              leftBarRgb: [0.11, 0.31, 0.85],
              colorRgb: [0.3, 0.36, 0.44],
            });
          }
          if (spec.comparisonMatrix?.columns && spec.comparisonMatrix?.rows) {
            this.pushTable(
              ['Aspect', ...spec.comparisonMatrix.columns],
              spec.comparisonMatrix.rows.map((r) => [r.aspect, ...r.values])
            );
          } else if (spec.timelineEvents?.length) {
            for (const ev of spec.timelineEvents) {
              this.pushBody(`[${ev.dateLabel}] ${ev.title}${ev.detail ? `: ${ev.detail}` : ''}`, {
                indentPt: baseIndent + 12,
                size: 9.2,
                leftBarRgb: [0.11, 0.31, 0.85],
              });
            }
          } else if (spec.chartSpec?.items?.length) {
            this.pushTable(
              ['Item', 'Value'],
              spec.chartSpec.items.map((it) => [
                it.label,
                it.formattedValue ?? String(it.value ?? ''),
              ])
            );
          } else if (spec.infographicSpec?.pillars?.length) {
            for (const p of spec.infographicSpec.pillars) {
              this.pushBody(
                `${p.title}${p.metricOrTag ? ` (${p.metricOrTag})` : ''}: ${p.summary}`,
                { indentPt: baseIndent + 12, size: 9.2, leftBarRgb: [0.11, 0.31, 0.85] }
              );
            }
          } else if (spec.nodes?.length) {
            this.pushBody(
              spec.nodes.map((n) => (n.sublabel ? `${n.label} (${n.sublabel})` : n.label)).join(' -> '),
              { indentPt: baseIndent + 12, size: 9.5, leftBarRgb: [0.11, 0.31, 0.85] }
            );
          }
        } catch {
          // Ignore malformed diagram block rather than printing raw JSON
        }
        i += 1;
        continue;
      }

      // Code / formula fence block
      if (trimmed.startsWith('```')) {
        const codeLines: string[] = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        this.pushSpacer(2);
        for (const cLine of codeLines) {
          this.pushBody(cLine || ' ', {
            indentPt: baseIndent + 10,
            font: 'F4',
            size: 9,
            spacingAfter: 2.5,
            leftBarRgb: [0.35, 0.42, 0.52],
            colorRgb: [0.08, 0.14, 0.24],
            raw: true,
          });
        }
        this.pushSpacer(3);
        continue;
      }

      // Display LaTeX math block $$...$$
      if (trimmed.startsWith('$$')) {
        let eq = trimmed.slice(2);
        if (eq.endsWith('$$') && eq.length > 2) {
          eq = eq.slice(0, -2).trim();
          i += 1;
        } else {
          const buf = [eq];
          i += 1;
          while (i < lines.length && !lines[i].trim().endsWith('$$')) {
            buf.push(lines[i].trim());
            i += 1;
          }
          if (i < lines.length) {
            buf.push(lines[i].trim().replace(/\$\$$/, ''));
            i += 1;
          }
          eq = buf.join(' ').trim();
        }
        this.pushSpacer(2);
        this.pushBody(cleanLatexAndSymbols(eq), {
          indentPt: baseIndent + 14,
          font: 'F4',
          size: 9.8,
          spacingAfter: 5,
          leftBarRgb: [0.11, 0.31, 0.85],
          colorRgb: [0.06, 0.12, 0.24],
          raw: true,
        });
        continue;
      }

      // Horizontal divider
      if (/^[-*_]{3,}$/.test(trimmed)) {
        this.pushSpacer(4);
        i += 1;
        continue;
      }

      // Markdown heading (# .. ####)
      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const text = headingMatch[2].trim();
        if (level <= 2) {
          this.pushHeading(text, level === 1 ? 13 : 12);
        } else {
          this.pushSubheading(text, level === 3 ? 10.8 : 10.2);
        }
        i += 1;
        continue;
      }

      // Markdown table: header row + separator row (| --- | --- |)
      if (
        trimmed.includes('|') &&
        i + 1 < lines.length &&
        /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])
      ) {
        const parseCells = (rowStr: string): string[] =>
          rowStr
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());

        const headers = parseCells(trimmed);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].trim().includes('|')) {
          const rTrim = lines[i].trim();
          if (/^\|?\s*:?-{2,}:?\s*(\||$)/.test(rTrim) && !/[a-z0-9]/i.test(rTrim)) {
            i += 1;
            continue;
          }
          rows.push(parseCells(rTrim));
          i += 1;
        }
        this.pushTable(headers, rows);
        continue;
      }

      // Blockquote / pedagogical callout (> **Example:** ..., > **Knowledge Check:** ..., etc.)
      if (trimmed.startsWith('>')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i += 1;
        }
        const combined = quoteLines.join(' ').trim();
        const isCheck = /knowledge check|practice check|try this/i.test(combined);
        const isSource = /source note|general academic knowledge/i.test(combined);
        const barColor: [number, number, number] = isCheck
          ? [0.05, 0.55, 0.42]
          : isSource
            ? [0.65, 0.45, 0.08]
            : [0.11, 0.31, 0.85];
        this.pushSpacer(2);
        this.pushBody(combined, {
          indentPt: baseIndent + 12,
          font: 'F1',
          size: 9.6,
          spacingAfter: 5,
          leftBarRgb: barColor,
          colorRgb: [0.14, 0.19, 0.28],
        });
        continue;
      }

      // Ordered or unordered list item
      const bulletMatch = trimmed.match(/^(?:[-*+]\s+|(\d+[.)])\s+)(.+)$/);
      if (bulletMatch) {
        const prefix = bulletMatch[1] ? `${bulletMatch[1]} ` : '- ';
        this.pushBody(`${prefix}${bulletMatch[2]}`, {
          indentPt: baseIndent + 10,
          size: 9.8,
          spacingAfter: 3.5,
        });
        i += 1;
        continue;
      }

      // Paragraph accumulation until blank line or block boundary
      const paraLines = [trimmed];
      i += 1;
      while (i < lines.length) {
        const nextT = lines[i].trim();
        if (
          !nextT ||
          nextT.startsWith('#') ||
          nextT.startsWith('>') ||
          nextT.startsWith('```') ||
          nextT.startsWith('$$') ||
          nextT.startsWith('[[DIAGRAM:') ||
          /^(?:[-*+]\s+|\d+[.)]\s+)/.test(nextT) ||
          /^[-*_]{3,}$/.test(nextT) ||
          (nextT.includes('|') &&
            i + 1 < lines.length &&
            /^\s*\|?\s*:?-{2,}:?\s*\|/.test(lines[i + 1]))
        ) {
          break;
        }
        paraLines.push(nextT);
        i += 1;
      }
      this.pushBody(paraLines.join(' '), {
        indentPt: baseIndent,
        size: 10,
        spacingAfter: 5,
      });
    }
  }

  buildBytes(footerLabel: string): Uint8Array {
    const pageWidth = 612;
    const pageHeight = 792;
    const marginX = 50;
    const rightEdge = pageWidth - marginX;
    const usableWidth = rightEdge - marginX;
    const topY = 742;
    const bottomY = 58;

    interface PageSpec {
      ops: string[];
      images: Array<{ alias: string; image: PdfRasterImage }>;
    }

    const pages: PageSpec[] = [];
    let currentOps: string[] = [];
    let currentImages: Array<{ alias: string; image: PdfRasterImage }> = [];
    let y = topY;
    let imageSeq = 1;

    const startNewPage = () => {
      pages.push({ ops: currentOps, images: currentImages });
      currentOps = [];
      currentImages = [];
      y = topY;
    };

    const drawTableRow = (
      cells: string[],
      colWidths: number[],
      isHeader: boolean
    ): boolean => {
      const paddingX = 6;
      const paddingY = 5;
      const lineHeight = 11.5;
      const wrappedCols = cells.map((cell, idx) => {
        const approxChars = Math.max(8, Math.floor((colWidths[idx] - paddingX * 2) / 5.0));
        const w = wrapText(cell, approxChars);
        return w.length > 0 ? w : ['-'];
      });
      const maxLines = Math.max(1, ...wrappedCols.map((c) => c.length));
      const rowHeight = paddingY * 2 + maxLines * lineHeight;

      if (y - rowHeight < bottomY) {
        return false;
      }

      const rowTop = y;
      const rowBottom = y - rowHeight;

      if (isHeader) {
        currentOps.push(
          `0.92 0.95 0.99 rg ${marginX.toFixed(1)} ${rowBottom.toFixed(1)} ${usableWidth.toFixed(
            1
          )} ${rowHeight.toFixed(1)} re f`
        );
      }

      // Draw outer box & vertical dividers
      currentOps.push(
        `0.78 0.83 0.90 RG 0.6 w ${marginX.toFixed(1)} ${rowBottom.toFixed(1)} ${usableWidth.toFixed(
          1
        )} ${rowHeight.toFixed(1)} re S`
      );
      let cursorX = marginX;
      for (let c = 0; c < colWidths.length; c++) {
        if (c > 0) {
          currentOps.push(
            `0.78 0.83 0.90 RG 0.5 w ${cursorX.toFixed(1)} ${rowBottom.toFixed(
              1
            )} m ${cursorX.toFixed(1)} ${rowTop.toFixed(1)} l S`
          );
        }
        const fontId: PdfFontId = isHeader ? 'F2' : 'F1';
        const rgb = isHeader ? [0.06, 0.12, 0.24] : [0.1, 0.14, 0.2];
        const colLines = wrappedCols[c];
        colLines.forEach((lineStr, lIdx) => {
          const textY = rowTop - paddingY - 8.5 - lIdx * lineHeight;
          currentOps.push(
            `BT ${rgb[0]} ${rgb[1]} ${rgb[2]} rg /${fontId} 8.8 Tf ${(cursorX + paddingX).toFixed(
              1
            )} ${textY.toFixed(1)} Td (${escapePdfText(lineStr)}) Tj ET`
          );
        });
        cursorX += colWidths[c];
      }

      y = rowBottom;
      return true;
    };

    for (let i = 0; i < this.elements.length; i++) {
      const el = this.elements[i];

      if (el.kind === 'line') {
        const step = el.size + el.spacingAfter;
        const nextEl = this.elements[i + 1];
        const nextMinHeight =
          nextEl?.kind === 'line'
            ? nextEl.size + nextEl.spacingAfter
            : nextEl?.kind === 'table'
              ? 48
              : nextEl?.kind === 'image'
                ? 80
                : 0;
        const requiredHeight = el.keepWithNext ? step + nextMinHeight : step;

        if (y - requiredHeight < bottomY && currentOps.length > 0) {
          startNewPage();
        }

        if (el.ruleAbove && y < topY - 4) {
          const ruleY = y + el.size + 4;
          currentOps.push(
            `0.84 0.87 0.92 RG 0.6 w ${marginX} ${ruleY.toFixed(1)} m ${rightEdge} ${ruleY.toFixed(
              1
            )} l S`
          );
        }

        if (el.leftBarRgb) {
          const barX = marginX + Math.max(0, (el.indentPt ?? 8) - 6);
          const barTop = y + el.size * 0.85;
          const barBottom = y - Math.max(2, el.spacingAfter * 0.6);
          currentOps.push(
            `${el.leftBarRgb[0]} ${el.leftBarRgb[1]} ${el.leftBarRgb[2]} RG 2.0 w ${barX.toFixed(
              1
            )} ${barBottom.toFixed(1)} m ${barX.toFixed(1)} ${barTop.toFixed(1)} l S`
          );
        }

        if (el.text) {
          const x = marginX + (el.indentPt ?? 0);
          const rgb = el.colorRgb ?? [0.1, 0.14, 0.2];
          currentOps.push(
            `BT ${rgb[0]} ${rgb[1]} ${rgb[2]} rg /${el.font} ${el.size} Tf ${x} ${y.toFixed(
              1
            )} Td (${escapePdfText(el.text)}) Tj ET`
          );
        }

        if (el.ruleBelow) {
          const ruleY = y - 4;
          currentOps.push(
            `0.06 0.12 0.24 RG 1.0 w ${marginX} ${ruleY.toFixed(1)} m ${rightEdge} ${ruleY.toFixed(
              1
            )} l S`
          );
        }

        y -= step;
      } else if (el.kind === 'table') {
        const colCount = Math.max(1, el.headers.length);
        const colWidths: number[] = [];
        if (colCount === 2) {
          colWidths.push(usableWidth * 0.34, usableWidth * 0.66);
        } else if (colCount === 3) {
          colWidths.push(usableWidth * 0.26, usableWidth * 0.37, usableWidth * 0.37);
        } else {
          const evenW = usableWidth / colCount;
          for (let c = 0; c < colCount; c++) colWidths.push(evenW);
        }

        y -= 4;
        if (!drawTableRow(el.headers, colWidths, true)) {
          startNewPage();
          drawTableRow(el.headers, colWidths, true);
        }

        for (const row of el.rows) {
          if (!drawTableRow(row, colWidths, false)) {
            startNewPage();
            drawTableRow(el.headers, colWidths, true);
            drawTableRow(row, colWidths, false);
          }
        }
        y -= 8;
      } else if (el.kind === 'image') {
        const maxDrawW = usableWidth - 16;
        const maxDrawH = 250;
        const aspect = el.image.width / Math.max(1, el.image.height);
        let drawW = Math.min(maxDrawW, el.image.width * 0.75);
        let drawH = drawW / Math.max(0.1, aspect);
        if (drawH > maxDrawH) {
          drawH = maxDrawH;
          drawW = drawH * aspect;
        }
        const captionOverhead = el.image.caption ? 18 : 6;
        const totalNeeded = drawH + captionOverhead + 10;

        if (y - totalNeeded < bottomY && currentOps.length > 0) {
          startNewPage();
        }

        const imgX = marginX + 8;
        const imgBottomY = y - drawH;
        const alias = `Im${imageSeq++}`;
        currentImages.push({ alias, image: el.image });

        currentOps.push(
          `q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${imgX.toFixed(2)} ${imgBottomY.toFixed(
            2
          )} cm /${alias} Do Q`
        );
        currentOps.push(
          `0.82 0.86 0.92 RG 0.5 w ${imgX.toFixed(2)} ${imgBottomY.toFixed(2)} ${drawW.toFixed(
            2
          )} ${drawH.toFixed(2)} re S`
        );

        y = imgBottomY - 12;
        if (el.image.caption) {
          const capLines = wrapText(el.image.caption, 80);
          for (const cap of capLines) {
            if (y - 12 < bottomY) startNewPage();
            currentOps.push(
              `BT 0.32 0.38 0.46 rg /F3 8.8 Tf ${imgX.toFixed(1)} ${y.toFixed(
                1
              )} Td (${escapePdfText(cap)}) Tj ET`
            );
            y -= 11;
          }
        }
        y -= 4;
      }
    }

    if (currentOps.length > 0 || pages.length === 0) {
      pages.push({ ops: currentOps, images: currentImages });
    }

    const totalPages = pages.length;
    const encoder = new TextEncoder();

    type BinaryObj = Array<string | Uint8Array>;
    const objects: BinaryObj[] = [];
    // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold, 5: F3 Helvetica-Oblique, 6: F4 Courier
    const pageObjNums: number[] = [];
    let nextObj = 7;

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      const pageSpec = pages[pageIdx];
      const pageLabel = `Page ${pageIdx + 1} of ${totalPages}`;
      const pageLabelX = Math.max(marginX + 200, rightEdge - pageLabel.length * 4.5);
      const footerOps = [
        `0.84 0.87 0.92 RG 0.5 w ${marginX} 44 m ${rightEdge} 44 l S`,
        `BT 0.42 0.48 0.56 rg /F1 8.5 Tf ${marginX} 30 Td (${escapePdfText(footerLabel)}) Tj ET`,
        `BT 0.42 0.48 0.56 rg /F1 8.5 Tf ${pageLabelX.toFixed(1)} 30 Td (${escapePdfText(
          pageLabel
        )}) Tj ET`,
      ];

      const xObjectRefs: string[] = [];
      for (const imgEntry of pageSpec.images) {
        const imgObjNum = nextObj++;
        xObjectRefs.push(`/${imgEntry.alias} ${imgObjNum} 0 R`);
        objects[imgObjNum] = [
          `${imgObjNum} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgEntry.image.width} /Height ${imgEntry.image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgEntry.image.jpegBytes.byteLength} >>\nstream\n`,
          imgEntry.image.jpegBytes,
          `\nendstream\nendobj`,
        ];
      }

      const pageObj = nextObj++;
      const contentObj = nextObj++;
      pageObjNums.push(pageObj);

      const streamStr = [...pageSpec.ops, ...footerOps].join('\n');
      const streamByteLen = encoder.encode(streamStr).byteLength;
      const xObjDict = xObjectRefs.length > 0 ? ` /XObject << ${xObjectRefs.join(' ')} >>` : '';

      objects[pageObj] = [
        `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >>${xObjDict} >> /Contents ${contentObj} 0 R >>\nendobj`,
      ];
      objects[contentObj] = [
        `${contentObj} 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${streamStr}\nendstream\nendobj`,
      ];
    }

    objects[1] = [`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj`];
    objects[2] = [
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums
        .map((n) => `${n} 0 R`)
        .join(' ')}] /Count ${pageObjNums.length} >>\nendobj`,
    ];
    objects[3] = [`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj`];
    objects[4] = [`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj`];
    objects[5] = [
      `5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>\nendobj`,
    ];
    objects[6] = [`6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj`];

    const chunks: Uint8Array[] = [];
    let byteCursor = 0;
    const appendAscii = (text: string) => {
      const b = encoder.encode(text);
      chunks.push(b);
      byteCursor += b.byteLength;
    };
    const appendBytes = (b: Uint8Array) => {
      chunks.push(b);
      byteCursor += b.byteLength;
    };

    appendAscii('%PDF-1.4\n');
    const offsets: number[] = [0];
    for (let i = 1; i < objects.length; i++) {
      offsets[i] = byteCursor;
      const parts = objects[i] || [];
      for (const p of parts) {
        if (typeof p === 'string') appendAscii(p);
        else appendBytes(p);
      }
      appendAscii('\n');
    }

    const xrefOffset = byteCursor;
    appendAscii(`xref\n0 ${objects.length}\n0000000000 65535 f \n`);
    for (let i = 1; i < objects.length; i++) {
      appendAscii(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    }
    appendAscii(
      `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
    );

    const output = new Uint8Array(new ArrayBuffer(byteCursor));
    let writePos = 0;
    for (const chunk of chunks) {
      output.set(chunk, writePos);
      writePos += chunk.byteLength;
    }
    return output;
  }
}

function triggerPdfBlobDownload(pdfBytes: Uint8Array, fileStem: string): void {
  const pdfBuffer = new ArrayBuffer(pdfBytes.byteLength);
  new Uint8Array(pdfBuffer).set(pdfBytes);
  const blob = new Blob([pdfBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeName = fileStem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  anchor.href = url;
  anchor.download = `${safeName || 'brainstine-notes'}.pdf`;
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
  }, 250);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 30000);
}

/**
 * Generates an academic, multi-page PDF byte buffer directly from any StructuredSummary.
 * Zero external paid APIs or network calls required; works offline on desktop and mobile.
 */
export function buildSummaryPdfBytes(
  rawSummary: StructuredSummary,
  attachedImages: PdfRasterImage[] = []
): Uint8Array {
  const summary = sanitizeStructuredSummary(rawSummary);
  const pdf = new PdfDocumentBuilder();

  const titleLines = wrapText(summary.title || 'Study Summary', 50);
  titleLines.forEach((line, idx) => {
    pdf.pushBody(line, {
      font: 'F2',
      size: 17,
      spacingAfter: idx === titleLines.length - 1 ? 4 : 3,
      colorRgb: [0.06, 0.12, 0.24],
      raw: true,
    });
  });

  pdf.pushRuleLine(
    sanitizeAscii(
      `Brainstine Study Notes  |  ${summary.subjectArea}  |  ${LEVEL_LABELS[summary.summaryLevel]}  |  ${summary.wordCount.toLocaleString()} words`
    ),
    { font: 'F3', size: 9.5, spacingAfter: 8, ruleBelow: true }
  );

  if (summary.sourceNotice) {
    pdf.pushBody(`Note: ${summary.sourceNotice}`, {
      font: 'F3',
      size: 9.5,
      colorRgb: [0.32, 0.38, 0.46],
    });
  }

  for (const img of attachedImages) {
    pdf.pushImage(img);
  }

  if (summary.topicOverview) {
    pdf.pushHeading('Topic Overview');
    pdf.pushBody(summary.topicOverview);
  }

  if (summary.mainConcepts.length > 0) {
    pdf.pushHeading('Main Concepts');
    summary.mainConcepts.forEach((c, idx) => {
      pdf.pushSubheading(`${idx + 1}. ${c.heading}`);
      for (const pt of c.sourcePoints) {
        pdf.pushBody(pt, { indentPt: 10, spacingAfter: 5 });
      }
      if (c.subsections && c.subsections.length > 0) {
        for (const sub of c.subsections) {
          pdf.pushBody(`${sub.heading}`, {
            indentPt: 12,
            font: 'F2',
            size: 10,
            spacingAfter: 2,
            keepWithNext: true,
          });
          for (const sp of sub.points) {
            pdf.pushBody(sp, { indentPt: 16, spacingAfter: 4 });
          }
          if (sub.nestedSubsections && sub.nestedSubsections.length > 0) {
            for (const nest of sub.nestedSubsections) {
              pdf.pushBody(`${nest.heading}`, {
                indentPt: 22,
                font: 'F2',
                size: 9.5,
                spacingAfter: 1.5,
                keepWithNext: true,
              });
              for (const np of nest.points) {
                pdf.pushBody(`- ${np}`, { indentPt: 28, spacingAfter: 3 });
              }
            }
          }
        }
      }
      if (c.aiClarification) {
        pdf.pushBody(c.aiClarification, { indentPt: 10, spacingAfter: 4.5 });
      }
      if (c.examples && c.examples.length > 0) {
        for (const ex of c.examples) {
          pdf.pushBody(`Example: ${ex}`, {
            indentPt: 14,
            font: 'F3',
            leftBarRgb: [0.11, 0.31, 0.85],
          });
        }
      }
    });
  }

  if (summary.importantDefinitions.length > 0) {
    pdf.pushHeading('Definitions');
    for (const d of summary.importantDefinitions) {
      pdf.pushBody(`- ${d.term}: ${d.definition}`, { indentPt: 10 });
    }
  }

  if (summary.classificationsAndTypes && summary.classificationsAndTypes.length > 0) {
    pdf.pushHeading('Classifications & Types');
    for (const cls of summary.classificationsAndTypes) {
      pdf.pushSubheading(cls.topic);
      if (cls.overviewStatement) {
        pdf.pushBody(cls.overviewStatement);
      }
      cls.types.forEach((t, idx) => {
        pdf.pushBody(`${idx + 1}. ${t.name}: ${t.explanation}`, { indentPt: 12 });
        if (t.characteristics) {
          for (const ch of t.characteristics) {
            pdf.pushBody(`- Characteristic: ${ch}`, { indentPt: 22 });
          }
        }
        if (t.examples) {
          for (const ex of t.examples) {
            pdf.pushBody(`- Example: ${ex}`, { indentPt: 22, font: 'F3' });
          }
        }
      });
      if (cls.comparisonNote) {
        pdf.pushBody(`Comparison Note: ${cls.comparisonNote}`, { indentPt: 12, font: 'F3' });
      }
    }
  }

  if (summary.characteristicsAndExplanations && summary.characteristicsAndExplanations.length > 0) {
    pdf.pushHeading('Characteristics & Explanations');
    for (const grp of summary.characteristicsAndExplanations) {
      if (summary.characteristicsAndExplanations.length > 1) {
        pdf.pushSubheading(grp.topic);
      }
      for (const pt of grp.points) {
        pdf.pushBody(`- ${pt}`, { indentPt: 10 });
      }
    }
  }

  if (summary.processesAndMechanisms && summary.processesAndMechanisms.length > 0) {
    pdf.pushHeading('Processes & Mechanisms');
    for (const proc of summary.processesAndMechanisms) {
      if (summary.processesAndMechanisms.length > 1) {
        pdf.pushSubheading(proc.heading);
      }
      proc.steps.forEach((step, idx) => {
        pdf.pushBody(`${idx + 1}. ${step}`, { indentPt: 10 });
      });
    }
  }

  if (summary.formulasOrFrameworks.length > 0) {
    pdf.pushHeading('Formulas & Equations');
    for (const f of summary.formulasOrFrameworks) {
      pdf.pushBody(`${f.name}: ${f.expressionOrStructure}`, {
        indentPt: 10,
        font: 'F4',
        size: 9.5,
        spacingAfter: 2.5,
        leftBarRgb: [0.11, 0.31, 0.85],
      });
      if (f.usage) {
        pdf.pushBody(`Usage: ${f.usage}`, { indentPt: 16 });
      }
      if (f.variables && f.variables.length > 0) {
        pdf.pushBody(
          `Variables: ${f.variables.map((v) => `${v.symbol} = ${v.meaning}`).join('; ')}`,
          { indentPt: 16, font: 'F3' }
        );
      }
    }
  }

  if (summary.importantFacts.length > 0) {
    pdf.pushHeading('Additional Key Details');
    for (const fact of summary.importantFacts) {
      pdf.pushBody(`- ${fact}`, { indentPt: 10 });
    }
  }

  if (summary.relevantExamples.length > 0) {
    pdf.pushHeading('Examples');
    for (const ex of summary.relevantExamples) {
      pdf.pushBody(`${ex.title}: ${ex.example}`, {
        indentPt: 12,
        leftBarRgb: [0.11, 0.31, 0.85],
      });
    }
  }

  if (summary.comparisonTables && summary.comparisonTables.length > 0) {
    pdf.pushHeading('Comparisons');
    for (const table of summary.comparisonTables) {
      pdf.pushSubheading(table.title);
      const firstRowValCount = table.rows[0]?.values?.length ?? 0;
      const col0Label = table.criterionHeader || 'Criterion';
      const headers =
        table.headers.length > 0
          ? table.headers.length === firstRowValCount
            ? [col0Label, ...table.headers]
            : table.headers
          : [col0Label, ...((table.rows[0]?.values || []).map((_, idx) => `Option ${idx + 1}`))];
      const rows = table.rows.map((r) => [r.criterion, ...r.values]);
      pdf.pushTable(headers, rows);
    }
  }

  if (summary.importantDistinctions && summary.importantDistinctions.length > 0) {
    pdf.pushHeading('Key Distinctions');
    for (const d of summary.importantDistinctions) {
      pdf.pushBody(`- ${d.pairTitle}: ${d.comparison}`, { indentPt: 10 });
    }
  }

  if (summary.visualDiagrams && summary.visualDiagrams.length > 0) {
    pdf.pushHeading('Visual Diagram Summaries');
    for (const diag of summary.visualDiagrams) {
      pdf.pushSubheading(diag.title);
      if (diag.caption) {
        pdf.pushBody(diag.caption, { indentPt: 10, font: 'F3' });
      }
      if (diag.timelineEvents && diag.timelineEvents.length > 0) {
        for (const ev of diag.timelineEvents) {
          pdf.pushBody(`- [${ev.dateLabel}] ${ev.title}: ${ev.detail}`, {
            indentPt: 12,
            size: 9.5,
          });
        }
      } else if (diag.chartSpec && diag.chartSpec.items.length > 0) {
        pdf.pushTable(
          ['Item', 'Value'],
          diag.chartSpec.items.map((item) => [item.label, item.formattedValue])
        );
      } else if (diag.infographicSpec && diag.infographicSpec.pillars.length > 0) {
        for (const pillar of diag.infographicSpec.pillars) {
          pdf.pushBody(
            `- ${pillar.title}${pillar.metricOrTag ? ` (${pillar.metricOrTag})` : ''}: ${pillar.summary}`,
            { indentPt: 12, size: 9.5 }
          );
        }
      } else if (diag.nodes && diag.nodes.length > 0) {
        pdf.pushBody(
          `Components: ${diag.nodes
            .map((n) => (n.sublabel ? `${n.label} (${n.sublabel})` : n.label))
            .join(' -> ')}`,
          { indentPt: 12 }
        );
      }
    }
  }

  if (summary.difficultConceptExplanations && summary.difficultConceptExplanations.length > 0) {
    pdf.pushHeading('Concept Clarifications');
    for (const dc of summary.difficultConceptExplanations) {
      pdf.pushSubheading(dc.concept);
      pdf.pushBody(dc.plainExplanation, { indentPt: 10 });
      if (dc.sourceContext) {
        pdf.pushBody(`Context: ${dc.sourceContext}`, { indentPt: 12, font: 'F3', size: 9.5 });
      }
    }
  }

  if (summary.keyTerminology.length > 0) {
    pdf.pushHeading('Key Terminology');
    pdf.pushBody(summary.keyTerminology.join(', '));
  }

  if (summary.revisionNotes.length > 0) {
    pdf.pushHeading('Cause & Formula Checks');
    summary.revisionNotes.forEach((note, idx) => {
      pdf.pushBody(`${idx + 1}. ${note}`, { indentPt: 10 });
    });
  }

  if (summary.finalRecap && summary.finalRecap.length > 0) {
    pdf.pushHeading('Final Recap');
    summary.finalRecap.forEach((r, idx) => {
      pdf.pushBody(`${idx + 1}. ${r}`, { indentPt: 10 });
    });
  }

  if (summary.keyTakeaways.length > 0) {
    pdf.pushHeading('Key Takeaways');
    summary.keyTakeaways.forEach((t, idx) => {
      pdf.pushBody(`${idx + 1}. ${t}`, { indentPt: 10 });
    });
  }

  return pdf.buildBytes('Brainstine Study Notes');
}

export function exportSummaryToPdf(rawSummary: StructuredSummary): void {
  const summary = sanitizeStructuredSummary(rawSummary);
  const pdfBytes = buildSummaryPdfBytes(summary);
  triggerPdfBlobDownload(pdfBytes, summary.title || 'brainstine-summary');
}

/**
 * Generates an academic multi-page PDF byte buffer from an AI Tutor session or single Tutor lesson response.
 */
export function buildTutorPdfBytes(input: TutorPdfExportInput): Uint8Array {
  const pdf = new PdfDocumentBuilder();
  const titleLines = wrapText(input.title || 'AI Tutor Lesson Notes', 50);
  titleLines.forEach((line, idx) => {
    pdf.pushBody(line, {
      font: 'F2',
      size: 17,
      spacingAfter: idx === titleLines.length - 1 ? 4 : 3,
      colorRgb: [0.06, 0.12, 0.24],
      raw: true,
    });
  });

  const metaParts = ['Brainstine Personal AI Tutor'];
  if (input.subjectArea) metaParts.push(input.subjectArea);
  if (input.tutorMode) {
    const modeLabel = input.tutorMode.charAt(0).toUpperCase() + input.tutorMode.slice(1).toLowerCase();
    metaParts.push(`${modeLabel} Mode`);
  }
  if (typeof input.currentStep === 'number' && input.currentStep > 0) {
    metaParts.push(`Step ${input.currentStep}`);
  }
  if (input.documentTitle) metaParts.push(`Material: ${input.documentTitle}`);

  pdf.pushRuleLine(sanitizeAscii(metaParts.join('  |  ')), {
    font: 'F3',
    size: 9.2,
    spacingAfter: 8,
    ruleBelow: true,
  });

  input.messages.forEach((msg, idx) => {
    const isAssistant = msg.role === 'assistant';
    const speaker = isAssistant
      ? `AI Tutor${msg.stageLabel ? ` - ${msg.stageLabel}` : ''}`
      : 'Student';

    if (idx > 0) pdf.pushSpacer(5);

    pdf.pushHeading(speaker, isAssistant ? 11.5 : 10.5);

    if (isAssistant && msg.knowledgeSource) {
      const sourceText =
        msg.knowledgeSource === 'study_materials'
          ? 'Knowledge Source: Uploaded Study Materials'
          : msg.knowledgeSource === 'hybrid'
            ? 'Knowledge Source: Uploaded Study Materials & General Academic Knowledge'
            : 'Knowledge Source: General Academic Knowledge';
      pdf.pushBody(sourceText, {
        font: 'F3',
        size: 8.8,
        spacingAfter: 4,
        colorRgb: [0.32, 0.38, 0.46],
      });
    }

    if (msg.images && msg.images.length > 0) {
      for (const img of msg.images) {
        pdf.pushImage(img);
      }
    }

    pdf.pushMarkdown(msg.content);

    if (isAssistant && msg.sources && msg.sources.length > 0) {
      const refs = msg.sources
        .slice(0, 5)
        .map((s) =>
          s.pageNumber !== null && s.pageNumber !== undefined
            ? `${s.documentTitle} (Page ${s.pageNumber})`
            : s.documentTitle
        )
        .join('; ');
      pdf.pushBody(`Sources Cited: ${refs}`, {
        font: 'F3',
        size: 8.8,
        spacingAfter: 5,
        colorRgb: [0.28, 0.35, 0.45],
      });
    }
  });

  return pdf.buildBytes('Brainstine AI Tutor Notes');
}

export async function exportTutorToPdf(input: TutorPdfExportInput): Promise<void> {
  const preparedMessages = await prepareConversationImagesForPdf(input.messages);
  const pdfBytes = buildTutorPdfBytes({ ...input, messages: preparedMessages });
  triggerPdfBlobDownload(pdfBytes, input.title || 'brainstine-tutor-notes');
}

/**
 * Generates an academic multi-page PDF byte buffer from an AI Chatbot session or single response.
 */
export function buildChatPdfBytes(input: ChatPdfExportInput): Uint8Array {
  const pdf = new PdfDocumentBuilder();
  const titleLines = wrapText(input.title || 'AI Academic Chat Notes', 50);
  titleLines.forEach((line, idx) => {
    pdf.pushBody(line, {
      font: 'F2',
      size: 17,
      spacingAfter: idx === titleLines.length - 1 ? 4 : 3,
      colorRgb: [0.06, 0.12, 0.24],
      raw: true,
    });
  });

  const metaParts = ['Brainstine Academic Chatbot'];
  if (input.subjectArea) metaParts.push(input.subjectArea);
  if (input.documentTitle) metaParts.push(`Document: ${input.documentTitle}`);

  pdf.pushRuleLine(sanitizeAscii(metaParts.join('  |  ')), {
    font: 'F3',
    size: 9.2,
    spacingAfter: 8,
    ruleBelow: true,
  });

  input.messages.forEach((msg, idx) => {
    const isAssistant = msg.role === 'assistant';
    const speaker = isAssistant ? 'Brainstine Academic Assistant' : 'Student Question';
    if (idx > 0) pdf.pushSpacer(5);

    pdf.pushHeading(speaker, isAssistant ? 11.5 : 10.5);

    if (isAssistant && msg.knowledgeSource) {
      const sourceText =
        msg.knowledgeSource === 'study_materials'
          ? 'Knowledge Source: Uploaded Study Materials'
          : msg.knowledgeSource === 'hybrid'
            ? 'Knowledge Source: Uploaded Study Materials & General Academic Knowledge'
            : 'Knowledge Source: General Academic Knowledge';
      pdf.pushBody(sourceText, {
        font: 'F3',
        size: 8.8,
        spacingAfter: 4,
        colorRgb: [0.32, 0.38, 0.46],
      });
    }

    if (msg.images && msg.images.length > 0) {
      for (const img of msg.images) {
        pdf.pushImage(img);
      }
    }

    pdf.pushMarkdown(msg.content);

    if (isAssistant && msg.sources && msg.sources.length > 0) {
      const refs = msg.sources
        .slice(0, 5)
        .map((s) =>
          s.pageNumber !== null && s.pageNumber !== undefined
            ? `${s.documentTitle} (Page ${s.pageNumber})`
            : s.documentTitle
        )
        .join('; ');
      pdf.pushBody(`Sources Cited: ${refs}`, {
        font: 'F3',
        size: 8.8,
        spacingAfter: 5,
        colorRgb: [0.28, 0.35, 0.45],
      });
    }
  });

  return pdf.buildBytes('Brainstine Academic Chat Notes');
}

export async function exportChatToPdf(input: ChatPdfExportInput): Promise<void> {
  const preparedMessages = await prepareConversationImagesForPdf(input.messages);
  const pdfBytes = buildChatPdfBytes({ ...input, messages: preparedMessages });
  triggerPdfBlobDownload(pdfBytes, input.title || 'brainstine-chat-notes');
}
