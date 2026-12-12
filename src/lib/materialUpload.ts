import {
  extractErrorFromHttpBody,
  parseApiJsonResponse,
  resolveApiUrl,
  sanitizeUserErrorMessage,
} from './apiClient';
import {
  getMaterialSignedUrl,
  uploadMaterialFileToStorage,
} from './supabase';
import type { ExtractionResult, MaterialSourceType } from '../types/brainstine';

export const MAX_STUDY_FILE_BYTES = 25 * 1024 * 1024;
export const HOSTED_DIRECT_UPLOAD_LIMIT_BYTES = Math.floor(3.0 * 1024 * 1024);

export function isLocalOriginHost(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '[::1]'
  );
}

export function inferMaterialMimeType(fileName: string, rawType?: string | null): string {
  const cleaned = (rawType || '').split(';')[0].trim().toLowerCase();
  if (cleaned && cleaned !== 'application/octet-stream') {
    return cleaned === 'image/jpg' ? 'image/jpeg' : cleaned;
  }
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.heic')) return 'image/heic';
  if (lower.endsWith('.heif')) return 'image/heif';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.webm')) return 'audio/webm';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.txt')) return 'text/plain';
  return 'application/octet-stream';
}

export function validateMaterialFile(
  file: File,
  options?: { allowAudio?: boolean }
): { valid: boolean; error?: string; type?: MaterialSourceType } {
  const allowAudio = options?.allowAudio ?? false;
  if (file.size === 0) {
    return {
      valid: false,
      error: `"${file.name}" is empty (0 bytes). Please choose a valid study document.`,
    };
  }
  if (file.size > MAX_STUDY_FILE_BYTES) {
    return {
      valid: false,
      error: `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB, which exceeds the 25 MB upload limit.`,
    };
  }

  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();

  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    return { valid: true, type: 'pdf' };
  }
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic|heif)$/.test(name)) {
    return { valid: true, type: 'image' };
  }
  if (
    allowAudio &&
    (mime.startsWith('audio/') || /\.(mp3|wav|m4a|webm|ogg|aac|flac)$/.test(name))
  ) {
    return { valid: true, type: 'audio' };
  }
  if (mime === 'text/plain' || mime === 'text/markdown' || /\.(txt|md)$/.test(name)) {
    return { valid: true, type: 'text' };
  }

  return {
    valid: false,
    error: allowAudio
      ? `Unsupported file type for "${file.name}". Supported formats: PDF, PNG/JPG/WEBP images, MP3/WAV/M4A/WEBM/OGG audio, and TXT/MD text.`
      : `Unsupported file type for "${file.name}". Supported formats: PDF, PNG/JPG/WEBP images, and TXT/MD text.`,
  };
}

function postExtractFormDataWithXhr(
  url: string,
  formData: FormData,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal
): Promise<ExtractionResult> {
  return new Promise<ExtractionResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = 120000;

    const handleAbort = () => {
      try {
        xhr.abort();
      } catch {
        // ignore abort error
      }
      const abortErr = new Error('Upload cancelled.');
      abortErr.name = 'AbortError';
      reject(abortErr);
    };

    if (signal) {
      if (signal.aborted) {
        handleAbort();
        return;
      }
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', handleAbort);
      }
    };

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(55, Math.max(10, Math.round((evt.loaded / evt.total) * 55)));
        onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      cleanup();
      onProgress?.(95);
      const contentType = xhr.getResponseHeader('content-type') || '';
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as ExtractionResult;
          resolve(parsed);
        } catch {
          reject(new Error("We couldn't process your study material. Please try again."));
        }
      } else {
        reject(
          Object.assign(
            new Error(
              extractErrorFromHttpBody(
                xhr.status,
                xhr.responseText || '',
                contentType,
                'extracting study content from your file'
              )
            ),
            { isHttpError: true, status: xhr.status }
          )
        );
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(
        Object.assign(
          new Error(
            'Unable to reach our servers right now. Please try again in a moment.'
          ),
          { isTransportError: true }
        )
      );
    };

    xhr.ontimeout = () => {
      cleanup();
      reject(
        new Error(
          'Processing your study material took too long. Please try a smaller file or split long documents.'
        )
      );
    };

    xhr.send(formData);
  });
}

async function postExtractFormDataViaFetch(
  url: string,
  formData: FormData,
  signal?: AbortSignal
): Promise<ExtractionResult> {
  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', forwardAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), 120000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      body: formData,
      cache: 'no-store',
      signal: controller.signal,
    });
    return await parseApiJsonResponse<ExtractionResult>(
      res,
      'extracting study content from your file'
    );
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', forwardAbort);
    }
  }
}

export interface UploadAndExtractParams {
  file: File;
  preparedBuffer?: ArrayBuffer;
  title?: string;
  userId?: string | null;
  isSupabaseConfigured: boolean;
  stagedStoragePath?: string | null;
  onStagedPath?: (path: string) => void;
  onProgress?: (pct: number) => void;
  onStageChange?: (stage: 'uploading' | 'extracting') => void;
  signal?: AbortSignal;
}

/**
 * Shared resilient uploader & extractor used by Summarizer, Quiz Maker, AI Chatbot, and AI Tutor.
 * Routes >3.8 MB files on hosted deployments through Supabase signed storage URLs so serverless
 * body-size caps never drop the connection, and falls back cleanly on transient transport errors.
 */
export async function uploadAndExtractMaterialFile({
  file,
  preparedBuffer,
  title,
  userId,
  isSupabaseConfigured,
  stagedStoragePath,
  onStagedPath,
  onProgress,
  onStageChange,
  signal,
}: UploadAndExtractParams): Promise<{
  result: ExtractionResult;
  storagePath: string | null;
}> {
  const buffer = preparedBuffer ?? (await file.arrayBuffer());
  if (buffer.byteLength === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes). Please choose a valid study file.`);
  }

  const finalMime = inferMaterialMimeType(file.name, file.type);
  const uploadFile =
    file.type === finalMime
      ? file
      : new File([buffer], file.name, {
          type: finalMime,
          lastModified: file.lastModified || Date.now(),
        });

  const cleanTitle = (title || '').trim() || file.name.replace(/\.[^/.]+$/, '');
  const extractUrl = resolveApiUrl('/api/materials/extract');
  const isLocal = isLocalOriginHost();
  const needsHostedStaging = !isLocal && uploadFile.size > HOSTED_DIRECT_UPLOAD_LIMIT_BYTES;

  let activeStoragePath = stagedStoragePath || null;

  const extractViaStorageStaging = async (): Promise<ExtractionResult> => {
    if (!userId || !isSupabaseConfigured) {
      throw new Error(
        `Files larger than 3 MB require signing in with your Brainstine account (file is ${(uploadFile.size / (1024 * 1024)).toFixed(1)} MB). Please sign in or choose a smaller file.`
      );
    }

    if (!activeStoragePath) {
      onStageChange?.('uploading');
      onProgress?.(15);
      activeStoragePath = await uploadMaterialFileToStorage(userId, uploadFile, {
        preBuffered: buffer,
        onProgress: (pct) => {
          onProgress?.(15 + Math.round(pct * 0.45));
        },
      });
      onStagedPath?.(activeStoragePath);
    }

    onProgress?.(62);
    onStageChange?.('extracting');
    const signedStorageUrl = await getMaterialSignedUrl(activeStoragePath);
    onProgress?.(72);

    const controller = new AbortController();
    const forwardAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', forwardAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort(), 120000);
    try {
      const res = await fetch(extractUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
        body: JSON.stringify({
          signedStorageUrl,
          fileName: uploadFile.name,
          mimeType: finalMime,
          fileSizeBytes: uploadFile.size,
          title: cleanTitle,
        }),
      });
      onProgress?.(95);
      return await parseApiJsonResponse<ExtractionResult>(
        res,
        'extracting study content from your file'
      );
    } finally {
      clearTimeout(timer);
      if (signal) {
        signal.removeEventListener('abort', forwardAbort);
      }
    }
  };

  if (needsHostedStaging) {
    // Do NOT fall back to direct multipart FormData for >3.8 MB on hosted origins (Vercel 4.5 MB cap triggers 413/connection drop)
    try {
      const result = await extractViaStorageStaging();
      return { result, storagePath: activeStoragePath };
    } catch (err: unknown) {
      const msg = sanitizeUserErrorMessage(err, 'extracting uploaded file');
      throw new Error(msg);
    }
  }

  onStageChange?.('uploading');
  onProgress?.(15);

  const buildFormData = () => {
    const fd = new FormData();
    fd.append('file', uploadFile, uploadFile.name);
    if (cleanTitle) fd.append('title', cleanTitle);
    return fd;
  };

  try {
    const result = await postExtractFormDataWithXhr(
      extractUrl,
      buildFormData(),
      (pct) => {
        onProgress?.(pct);
        if (pct >= 55) onStageChange?.('extracting');
      },
      signal
    );
    return { result, storagePath: activeStoragePath };
  } catch (xhrErr: unknown) {
    if ((xhrErr as { name?: string })?.name === 'AbortError') {
      throw xhrErr;
    }
    const isPayloadTooLarge =
      (xhrErr as { isHttpError?: boolean; status?: number })?.isHttpError &&
      (xhrErr as { status?: number })?.status === 413;

    if (isPayloadTooLarge && userId && isSupabaseConfigured) {
      try {
        const stagedResult = await extractViaStorageStaging();
        return { result: stagedResult, storagePath: activeStoragePath };
      } catch (stagingErr: unknown) {
        const msg = sanitizeUserErrorMessage(stagingErr, 'extracting uploaded file');
        throw new Error(msg);
      }
    }

    if ((xhrErr as { isTransportError?: boolean })?.isTransportError) {
      onStageChange?.('extracting');
      onProgress?.(40);
      try {
        const result = await postExtractFormDataViaFetch(extractUrl, buildFormData(), signal);
        onProgress?.(95);
        return { result, storagePath: activeStoragePath };
      } catch (fetchErr: unknown) {
        if ((fetchErr as { name?: string })?.name === 'AbortError') {
          throw fetchErr;
        }
        // Fallback to signed storage staging if signed in and direct multipart route couldn't be reached
        if (userId && isSupabaseConfigured) {
          try {
            const stagedResult = await extractViaStorageStaging();
            return { result: stagedResult, storagePath: activeStoragePath };
          } catch {
            throw fetchErr;
          }
        }
        throw fetchErr;
      }
    }
    throw xhrErr;
  }
}
