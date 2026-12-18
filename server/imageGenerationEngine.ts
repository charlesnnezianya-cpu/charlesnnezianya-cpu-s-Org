import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_IMAGE_GEN_MODEL,
  sanitizeOptionalSecret,
  validateSafeImageEndpointUrl,
} from './aiModelConfig.ts';

export type HonestImageResolutionTier = '4K' | '2K' | '1K' | 'HD' | 'Standard';

export interface ImageDimensionsMetadata {
  width: number;
  height: number;
  mimeType: string;
  exactResolution: string;
  resolutionTier: HonestImageResolutionTier;
}

export interface GeneratedVisualResult {
  imageDataUrl: string;
  modelUsed: string;
  providerId: string;
  width: number;
  height: number;
  exactResolution: string;
  resolution: HonestImageResolutionTier;
  generatedAt: string;
}

export interface VisualGenerationRequest {
  conceptTitle: string;
  subjectDiscipline: string;
  prompt: string;
  aspectRatio?: '16:9' | '4:3' | '1:1';
}

export interface ImageGenerationProvider {
  readonly id: string;
  readonly displayName: string;
  isConfigured(): boolean;
  generateImage(req: VisualGenerationRequest): Promise<{
    buffer: Buffer;
    mimeType: string;
    modelUsed: string;
  }>;
}

export interface VisualInfrastructureStatus {
  configured: boolean;
  providerId: string | null;
  providerName: string | null;
  allowLocalImageGen: boolean;
  hfTokenAvailable: boolean;
  openWeightEndpointConfigured: boolean;
  reason?: string;
}

export function isLocalImageGenEnabled(): boolean {
  return process.env.ALLOW_LOCAL_IMAGE_GEN?.trim().toLowerCase() === 'true';
}

export function isHuggingFaceTokenAvailable(): boolean {
  return sanitizeOptionalSecret(process.env.HF_TOKEN) !== null;
}

/**
 * Classifies calibrated pixel dimensions into honest resolution labels.
 * Never claims 4K unless longest edge actually meets 3840px UHD threshold.
 */
export function classifyHonestResolutionTier(
  width: number,
  height: number
): HonestImageResolutionTier {
  const longest = Math.max(width, height);
  if (longest >= 3840) return '4K';
  if (longest >= 2048) return '2K';
  if (longest >= 1024) return '1K';
  if (longest >= 720) return 'HD';
  return 'Standard';
}

/**
 * Parses actual image width & height directly from binary PNG, JPEG, or WebP headers.
 * Rejects non-binary / SVG / HTML payloads to prevent mislabeling vector/error text as raster photos.
 */
export function inspectImageBufferMetadata(
  buffer: Buffer,
  fallbackMime = 'image/png'
): ImageDimensionsMetadata | null {
  if (!buffer || buffer.length < 24) return null;

  // PNG signature: 89 50 4E 47 0D 0A 1A 0A, IHDR width@16, height@20
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    if (width > 0 && height > 0 && width <= 16384 && height <= 16384) {
      return {
        width,
        height,
        mimeType: 'image/png',
        exactResolution: `${width}x${height}`,
        resolutionTier: classifyHonestResolutionTier(width, height),
      };
    }
  }

  // JPEG signature: FF D8
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const segLen = buffer.readUInt16BE(offset + 2);
      if (segLen < 2 || offset + 2 + segLen > buffer.length) break;
      // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && segLen >= 7) {
        const height = buffer.readUInt16BE(offset + 5);
        const width = buffer.readUInt16BE(offset + 7);
        if (width > 0 && height > 0 && width <= 16384 && height <= 16384) {
          return {
            width,
            height,
            mimeType: 'image/jpeg',
            exactResolution: `${width}x${height}`,
            resolutionTier: classifyHonestResolutionTier(width, height),
          };
        }
      }
      offset += 2 + segLen;
    }
  }

  // WebP signature: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    const chunkType = buffer.subarray(12, 16).toString('ascii');
    if (chunkType === 'VP8X' && buffer.length >= 30) {
      const width = 1 + buffer.readUIntLE(24, 3);
      const height = 1 + buffer.readUIntLE(27, 3);
      return {
        width,
        height,
        mimeType: 'image/webp',
        exactResolution: `${width}x${height}`,
        resolutionTier: classifyHonestResolutionTier(width, height),
      };
    }
    if (chunkType === 'VP8 ' && buffer.length >= 30) {
      const width = buffer.readUInt16LE(26) & 0x3fff;
      const height = buffer.readUInt16LE(28) & 0x3fff;
      if (width > 0 && height > 0) {
        return {
          width,
          height,
          mimeType: 'image/webp',
          exactResolution: `${width}x${height}`,
          resolutionTier: classifyHonestResolutionTier(width, height),
        };
      }
    }
    if (chunkType === 'VP8L' && buffer.length >= 25) {
      const bits = buffer.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return {
        width,
        height,
        mimeType: 'image/webp',
        exactResolution: `${width}x${height}`,
        resolutionTier: classifyHonestResolutionTier(width, height),
      };
    }
  }

  // Reject HTML/JSON/SVG text pretending to be raster image
  const headAscii = buffer.subarray(0, 64).toString('utf8').trim().toLowerCase();
  if (
    headAscii.startsWith('<svg') ||
    headAscii.startsWith('<?xml') ||
    headAscii.startsWith('<html') ||
    headAscii.startsWith('{')
  ) {
    return null;
  }

  if (fallbackMime.startsWith('image/') && !fallbackMime.includes('svg')) {
    return null;
  }
  return null;
}

const validateSafeExternalUrl = validateSafeImageEndpointUrl;

function resolveTargetDimensions(aspectRatio: VisualGenerationRequest['aspectRatio']): {
  width: number;
  height: number;
  sizeString: string;
} {
  if (aspectRatio === '1:1') {
    return { width: 1024, height: 1024, sizeString: '1024x1024' };
  }
  if (aspectRatio === '4:3') {
    return { width: 1152, height: 896, sizeString: '1152x896' };
  }
  return { width: 1344, height: 768, sizeString: '1344x768' };
}

function buildAcademicVisualPrompt(req: VisualGenerationRequest): string {
  const safeConcept = req.conceptTitle.trim().slice(0, 180);
  const safeSubject = req.subjectDiscipline.trim().slice(0, 120);
  const safePrompt = req.prompt.trim().slice(0, 480);
  return [
    `High-clarity scientific and educational visual for ${safeSubject}: ${safeConcept}.`,
    safePrompt,
    'Clean textbook editorial photography or crisp anatomical/scientific illustration style, physically accurate proportions, natural lighting, studio composition, zero garbled text, zero watermarks.',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Provider 1: Open-Weight Self-Hosted / Free HTTP Inference Endpoint (OpenAI-compatible or A1111/Diffusers).
 * Optionally activated via IMAGE_GEN_API_URL (+ optional IMAGE_GEN_API_KEY / IMAGE_GEN_MODEL).
 * ALLOW_LOCAL_IMAGE_GEN defaults strictly to false.
 */
export class OpenWeightHttpImageProvider implements ImageGenerationProvider {
  readonly id = 'open-weight-http';
  readonly displayName = 'Open-Weight Diffusion Endpoint';

  private getUrl(): URL | null {
    const raw = sanitizeOptionalSecret(process.env.IMAGE_GEN_API_URL);
    if (!raw) return null;
    return validateSafeExternalUrl(raw, isLocalImageGenEnabled());
  }

  isConfigured(): boolean {
    return this.getUrl() !== null;
  }

  async generateImage(req: VisualGenerationRequest) {
    const endpoint = this.getUrl();
    if (!endpoint) {
      throw Object.assign(
        new Error('Optional open-weight image endpoint (IMAGE_GEN_API_URL) is unavailable or disabled by local-network policy.'),
        { statusCode: 503 }
      );
    }
    const apiKey = sanitizeOptionalSecret(process.env.IMAGE_GEN_API_KEY);
    const modelName = process.env.IMAGE_GEN_MODEL?.trim() || DEFAULT_IMAGE_GEN_MODEL;
    const dims = resolveTargetDimensions(req.aspectRatio);
    const fullPrompt = buildAcademicVisualPrompt(req);

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 45000);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }

      const isA1111 = /\/sdapi\/v1\/txt2img/i.test(endpoint.pathname);
      const bodyPayload = isA1111
        ? {
            prompt: fullPrompt,
            width: dims.width,
            height: dims.height,
            steps: 24,
            cfg_scale: 6.5,
          }
        : {
            model: modelName,
            prompt: fullPrompt,
            size: dims.sizeString,
            width: dims.width,
            height: dims.height,
            n: 1,
            response_format: 'b64_json',
          };

      const res = await fetch(endpoint.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
        signal: ac.signal,
        redirect: 'error',
      });

      if (!res.ok) {
        throw new Error(`Open-weight visual provider failed with HTTP ${res.status}`);
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.startsWith('image/')) {
        const buf = Buffer.from(await res.arrayBuffer());
        return { buffer: buf, mimeType: contentType.split(';')[0].trim(), modelUsed: modelName };
      }

      const payload = (await res.json()) as {
        data?: Array<{ b64_json?: string; url?: string }>;
        images?: string[];
      };
      const b64 = payload.data?.[0]?.b64_json || payload.images?.[0];
      if (typeof b64 === 'string' && b64.length > 64) {
        const cleanB64 = b64.replace(/^data:image\/\w+;base64,/, '');
        return {
          buffer: Buffer.from(cleanB64, 'base64'),
          mimeType: 'image/png',
          modelUsed: modelName,
        };
      }

      const remoteUrl = payload.data?.[0]?.url;
      if (typeof remoteUrl === 'string') {
        const safeRemote = validateSafeExternalUrl(remoteUrl, isLocalImageGenEnabled());
        if (!safeRemote) {
          throw new Error('Provider returned an unsafe or non-HTTPS image URL.');
        }
        const imgRes = await fetch(safeRemote.toString(), {
          signal: ac.signal,
          redirect: 'error',
        });
        if (!imgRes.ok) {
          throw new Error(`Failed downloading generated image (${imgRes.status})`);
        }
        const imgMime = (imgRes.headers.get('content-type') || 'image/png').split(';')[0].trim();
        return {
          buffer: Buffer.from(await imgRes.arrayBuffer()),
          mimeType: imgMime,
          modelUsed: modelName,
        };
      }

      throw new Error('Open-weight provider returned no usable image payload.');
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Provider 2: Optional Hugging Face Open-Weight Inference Provider (FLUX.1-schnell / SDXL).
 * Activated only when an optional valid HF_TOKEN is explicitly provided.
 */
export class HuggingFaceOpenWeightProvider implements ImageGenerationProvider {
  readonly id = 'huggingface-open-weight';
  readonly displayName = 'Hugging Face Open-Weight Inference';

  isConfigured(): boolean {
    return isHuggingFaceTokenAvailable();
  }

  async generateImage(req: VisualGenerationRequest) {
    const token = sanitizeOptionalSecret(process.env.HF_TOKEN);
    if (!token) {
      throw Object.assign(
        new Error('Optional Hugging Face credential (HF_TOKEN) is unavailable on this server.'),
        { statusCode: 503 }
      );
    }
    const model = (process.env.HF_IMAGE_MODEL || 'black-forest-labs/FLUX.1-schnell').trim();
    if (!/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(model)) {
      throw new Error('Invalid HF_IMAGE_MODEL identifier.');
    }
    const endpoint = `https://router.huggingface.co/hf-inference/models/${model}`;
    const fullPrompt = buildAcademicVisualPrompt(req);
    const dims = resolveTargetDimensions(req.aspectRatio);

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 50000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inputs: fullPrompt,
          parameters: {
            width: dims.width,
            height: dims.height,
          },
        }),
        signal: ac.signal,
        redirect: 'error',
      });

      if (!res.ok) {
        throw new Error(`Hugging Face image inference returned HTTP ${res.status}`);
      }
      const mimeType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      const buffer = Buffer.from(await res.arrayBuffer());
      return { buffer, mimeType, modelUsed: model };
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Provider 3: Optional Opt-In Gemini Imagen/Flash-Image Adapter.
 * Strictly off by default so no paid image subscription or key is required unless explicitly enabled.
 */
export class OptionalGeminiImageProvider implements ImageGenerationProvider {
  readonly id = 'gemini-optional';
  readonly displayName = 'Optional Gemini Visual Adapter';

  isConfigured(): boolean {
    return (
      process.env.ENABLE_GEMINI_IMAGE_GEN?.trim().toLowerCase() === 'true' &&
      Boolean(sanitizeOptionalSecret(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY))
    );
  }

  async generateImage(req: VisualGenerationRequest) {
    const apiKey = sanitizeOptionalSecret(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
    if (!apiKey || process.env.ENABLE_GEMINI_IMAGE_GEN?.trim().toLowerCase() !== 'true') {
      throw Object.assign(new Error('Optional Gemini image adapter is disabled.'), { statusCode: 503 });
    }
    const model = (process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image').trim();
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: buildAcademicVisualPrompt(req),
      config: {
        imageConfig: {
          aspectRatio: req.aspectRatio || '16:9',
        },
      },
    });
    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        return {
          buffer: Buffer.from(part.inlineData.data, 'base64'),
          mimeType: part.inlineData.mimeType || 'image/png',
          modelUsed: model,
        };
      }
    }
    throw new Error('Gemini image adapter did not return an image.');
  }
}

const DEFAULT_PROVIDERS: ImageGenerationProvider[] = [
  new OpenWeightHttpImageProvider(),
  new HuggingFaceOpenWeightProvider(),
  new OptionalGeminiImageProvider(),
];

export function resolveActiveImageProvider(
  providers: ImageGenerationProvider[] = DEFAULT_PROVIDERS
): ImageGenerationProvider | null {
  return providers.find((p) => p.isConfigured()) || null;
}

export function getVisualGenerationStatus(
  providers: ImageGenerationProvider[] = DEFAULT_PROVIDERS
): VisualInfrastructureStatus {
  const active = resolveActiveImageProvider(providers);
  const allowLocalImageGen = isLocalImageGenEnabled();
  const hfTokenAvailable = isHuggingFaceTokenAvailable();
  const openWeightEndpointConfigured = new OpenWeightHttpImageProvider().isConfigured();

  if (active) {
    return {
      configured: true,
      providerId: active.id,
      providerName: active.displayName,
      allowLocalImageGen,
      hfTokenAvailable,
      openWeightEndpointConfigured,
    };
  }
  return {
    configured: false,
    providerId: null,
    providerName: null,
    allowLocalImageGen,
    hfTokenAvailable,
    openWeightEndpointConfigured,
    reason:
      'Optional external realistic image generation is disabled because no external image credentials (such as HF_TOKEN or IMAGE_GEN_API_URL) are configured. Core Brainstine features, curated scientific plates, and interactive vector diagrams remain active.',
  };
}

export async function generateRealisticEducationalVisual(
  req: VisualGenerationRequest,
  providers: ImageGenerationProvider[] = DEFAULT_PROVIDERS
): Promise<GeneratedVisualResult> {
  const provider = resolveActiveImageProvider(providers);
  if (!provider) {
    throw Object.assign(
      new Error(
        'Optional external realistic image generation is disabled because no external image provider credentials are available on this server.'
      ),
      { statusCode: 503 }
    );
  }

  const raw = await provider.generateImage(req);
  const meta = inspectImageBufferMetadata(raw.buffer, raw.mimeType);
  if (!meta) {
    throw new Error(
      'Image provider returned an invalid or non-raster binary payload (rejected fake/SVG placeholder).'
    );
  }

  const dataUrl = `data:${meta.mimeType};base64,${raw.buffer.toString('base64')}`;
  return {
    imageDataUrl: dataUrl,
    modelUsed: raw.modelUsed,
    providerId: provider.id,
    width: meta.width,
    height: meta.height,
    exactResolution: meta.exactResolution,
    resolution: meta.resolutionTier,
    generatedAt: new Date().toISOString(),
  };
}
