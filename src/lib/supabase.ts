import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type {
  AiMessageRecord,
  AiSessionRecord,
  AiSessionType,
  MaterialSourceType,
  QuizAttemptRecord,
  QuizDifficulty,
  QuizFormat,
  QuizGradingResponse,
  QuizQuestion,
  QuizRecord,
  QuizSourceMode,
  SnapImageAttachment,
  StructuredSummary,
  StudentAnswer,
  StudyActivityRecord,
  StudyMaterialRecord,
  StudySummaryRecord,
  SummaryLevel,
  SummaryVisualAid,
  ThemeMode,
  TutorMode,
  UserProfile,
} from '../types/brainstine';

import {
  getCachedWorkspaceItems,
  setCachedWorkspaceItems,
  upsertCachedWorkspaceItem,
  removeCachedWorkspaceItem,
} from './workspaceCache';

function isIgnorableSchemaOrNetworkError(err: any): boolean {
  if (!err) return false;
  const msg = (err.message || String(err)).toLowerCase();
  const code = String(err.code || '');
  return (
    code === 'PGRST205' ||
    msg.includes('schema cache') ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    msg.includes('failed to fetch') ||
    msg.includes('network')
  );
}

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-id') &&
    !supabaseAnonKey.includes('your-supabase-anon-key')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

function formatFriendlyStorageOrDbError(
  rawMsg: string | undefined,
  fallback: string
): string {
  const lower = (rawMsg || '').toLowerCase();
  if (
    lower.includes('jwt expired') ||
    lower.includes('invalid refresh token') ||
    lower.includes('session_not_found')
  ) {
    return 'Your sign-in session has expired. Please sign in again.';
  }
  if (lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'You do not have permission for this action. Please sign out, sign back in, and try again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return offline
      ? 'Network connection error. Please check your internet connection and try again.'
      : 'Unable to reach our cloud database right now. Please try again in a moment.';
  }
  if (lower.includes('object exceeded the maximum allowed size') || lower.includes('payload too large')) {
    return 'This file exceeds the maximum upload size limit. Please upload a smaller file.';
  }
  return fallback;
}

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Account and cloud sync services are temporarily unavailable. Please try again shortly.'
    );
  }
  return supabase;
}

export async function getOptionalAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export async function fetchUserProfile(userId: string): Promise<UserProfile | null> {
  const cached = getCachedWorkspaceItems<UserProfile>(userId, 'profile')[0] || null;
  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      const profile = data as UserProfile;
      setCachedWorkspaceItems(userId, 'profile', [profile]);
      return profile;
    }
  } catch {
    // Fall back to cached profile
  }
  return cached;
}

export async function upsertUserProfile(profile: {
  id: string;
  email: string;
  display_name: string;
  phone?: string | null;
  theme_preference?: ThemeMode;
}): Promise<UserProfile> {
  const existing = getCachedWorkspaceItems<UserProfile>(profile.id, 'profile')[0];
  const localProfile: UserProfile = {
    ...(existing || {}),
    id: profile.id,
    email: profile.email,
    display_name: profile.display_name,
    ...(profile.phone !== undefined ? { phone: profile.phone } : {}),
    ...(profile.theme_preference ? { theme_preference: profile.theme_preference } : {}),
    updated_at: new Date().toISOString(),
  };
  setCachedWorkspaceItems(profile.id, 'profile', [localProfile]);

  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('profiles')
      .upsert(
        {
          id: profile.id,
          email: profile.email,
          display_name: profile.display_name,
          ...(profile.phone !== undefined ? { phone: profile.phone } : {}),
          ...(profile.theme_preference ? { theme_preference: profile.theme_preference } : {}),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      )
      .select()
      .single();

    if (!error && data) {
      const saved = data as UserProfile;
      setCachedWorkspaceItems(profile.id, 'profile', [saved]);
      return saved;
    }

    if (error && !isIgnorableSchemaOrNetworkError(error)) {
      throw new Error(
        formatFriendlyStorageOrDbError(
          error.message,
          'We could not save your profile changes right now. Please try again.'
        )
      );
    }
  } catch (err) {
    if (!isIgnorableSchemaOrNetworkError(err)) {
      throw err;
    }
  }
  return localProfile;
}

function inferStorageMimeType(fileName: string, rawType?: string | null): string {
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

async function resolveFreshAccessToken(
  client: SupabaseClient,
  expectedUserId: string
): Promise<string> {
  const { data: sessionData, error: sessionErr } = await client.auth.getSession();
  if (sessionErr) {
    throw new Error('Unable to verify your sign-in session. Please sign in again.');
  }

  let activeSession = sessionData.session;
  const nowSeconds = Math.floor(Date.now() / 1000);
  const expiresAt = activeSession?.expires_at ?? 0;

  if (!activeSession || !activeSession.access_token || (expiresAt > 0 && expiresAt - nowSeconds < 60)) {
    const { data: refreshed, error: refreshErr } = await client.auth.refreshSession();
    if (refreshErr || !refreshed.session?.access_token) {
      throw new Error(
        'Your sign-in session expired. Please sign in again before uploading study files.'
      );
    }
    activeSession = refreshed.session;
  }

  if (activeSession.user?.id && activeSession.user.id !== expectedUserId) {
    throw new Error('Your active account changed. Please refresh and sign in again.');
  }

  return activeSession.access_token;
}

function encodeStorageObjectPath(storagePath: string): string {
  return storagePath
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function uploadBufferToStudyMaterialsBucket(params: {
  client: SupabaseClient;
  userId: string;
  storagePath: string;
  buffer: ArrayBuffer;
  contentType: string;
  onProgress?: (percent: number) => void;
}): Promise<string> {
  const { client, userId, storagePath, buffer, contentType, onProgress } = params;
  const baseUrl = supabaseUrl.replace(/\/+$/, '');
  const encodedPath = encodeStorageObjectPath(storagePath);
  const uploadUrl = `${baseUrl}/storage/v1/object/study-materials/${encodedPath}`;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const accessToken = await resolveFreshAccessToken(client, userId);

    try {
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', uploadUrl);
        xhr.timeout = 120000;
        xhr.setRequestHeader('apikey', supabaseAnonKey);
        xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
        xhr.setRequestHeader('x-upsert', 'false');
        xhr.setRequestHeader('cache-control', 'max-age=3600');
        xhr.setRequestHeader('Content-Type', contentType);

        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            onProgress?.(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            onProgress?.(100);
            resolve();
            return;
          }

          let serverMsg = '';
          try {
            const parsed = JSON.parse(xhr.responseText || '{}') as {
              message?: string;
              error?: string;
            };
            serverMsg = (parsed.message || parsed.error || '').trim();
          } catch {
            serverMsg = (xhr.responseText || '').trim().slice(0, 200);
          }

          if (xhr.status === 401 || xhr.status === 403) {
            reject(
              Object.assign(
                new Error(
                  'Your sign-in session may have expired. Please sign out, sign back in, and try uploading again.'
                ),
                { retryable: false }
              )
            );
            return;
          }
          if (xhr.status === 404) {
            reject(
              Object.assign(
                new Error("We couldn't upload your file right now. Please try again shortly."),
                { retryable: false }
              )
            );
            return;
          }
          if (xhr.status === 413) {
            reject(
              Object.assign(
                new Error(
                  'This file exceeds the maximum upload size limit. Please upload a smaller or compressed file.'
                ),
                { retryable: false }
              )
            );
            return;
          }

          reject(
            Object.assign(
              new Error("We couldn't upload your file. Please try again."),
              { retryable: xhr.status >= 500 || xhr.status === 429 }
            )
          );
        };

        xhr.onerror = () => {
          reject(
            Object.assign(
              new Error(
                'Network connection error while uploading your file. Please check your internet connection and try again.'
              ),
              { retryable: true }
            )
          );
        };

        xhr.ontimeout = () => {
          reject(
            Object.assign(
              new Error(
                'Uploading your file took too long. Please check your internet connection and try again.'
              ),
              { retryable: true }
            )
          );
        };

        xhr.send(buffer);
      });

      return storagePath;
    } catch (err: unknown) {
      const retryable = Boolean((err as { retryable?: boolean })?.retryable);
      lastError = err instanceof Error ? err : new Error("We couldn't upload your file. Please try again.");
      if (!retryable || attempt >= 2) {
        throw lastError;
      }
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    }
  }

  throw lastError || new Error("We couldn't upload your file. Please try again.");
}

export async function uploadMaterialFileToStorage(
  userId: string,
  file: File,
  options?: { onProgress?: (percent: number) => void; preBuffered?: ArrayBuffer }
): Promise<string> {
  const client = requireSupabase();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${userId}/${Date.now()}-${safeName}`;
  const contentType = inferStorageMimeType(file.name, file.type);

  let buffer: ArrayBuffer;
  try {
    buffer = options?.preBuffered ?? (await file.arrayBuffer());
  } catch {
    throw new Error(
      `Unable to read "${file.name}" from your device storage. Please re-select the file and try again.`
    );
  }

  if (buffer.byteLength === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes) and cannot be uploaded.`);
  }

  return uploadBufferToStudyMaterialsBucket({
    client,
    userId,
    storagePath,
    buffer,
    contentType,
    onProgress: options?.onProgress,
  });
}

export async function getMaterialSignedUrl(storagePath: string): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.storage
    .from('study-materials')
    .createSignedUrl(storagePath, 300);

  if (error || !data?.signedUrl) {
    throw new Error(
      formatFriendlyStorageOrDbError(
        error?.message,
        "We couldn't prepare your file for processing. Please try again."
      )
    );
  }
  return data.signedUrl;
}

export async function createStudyMaterialRecord(input: {
  userId: string;
  title: string;
  materialType: MaterialSourceType;
  fileName: string | null;
  fileSize: number | null;
  mimeType: string | null;
  storagePath: string | null;
  extractedText: string;
  wordCount: number;
  chunkCount: number;
}): Promise<StudyMaterialRecord> {
  const localId = `mat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fallbackRecord: StudyMaterialRecord = {
    id: localId,
    user_id: input.userId,
    title: input.title,
    material_type: input.materialType,
    file_name: input.fileName,
    file_size: input.fileSize,
    mime_type: input.mimeType,
    storage_path: input.storagePath,
    extracted_text: input.extractedText,
    word_count: input.wordCount,
    chunk_count: input.chunkCount,
    created_at: new Date().toISOString(),
  };

  upsertCachedWorkspaceItem(input.userId, 'materials', fallbackRecord);

  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('study_materials')
      .insert({
        user_id: input.userId,
        title: input.title,
        material_type: input.materialType,
        file_name: input.fileName,
        file_size: input.fileSize,
        mime_type: input.mimeType,
        storage_path: input.storagePath,
        extracted_text: input.extractedText,
        word_count: input.wordCount,
        chunk_count: input.chunkCount,
      })
      .select()
      .single();

    if (!error && data) {
      const record = data as StudyMaterialRecord;
      upsertCachedWorkspaceItem(input.userId, 'materials', record);
      return record;
    }
  } catch (err) {
    if (!isIgnorableSchemaOrNetworkError(err)) {
      console.warn('Supabase material save error, preserved in local workspace:', err);
    }
  }

  return fallbackRecord;
}

export async function listStudyMaterials(userId: string): Promise<StudyMaterialRecord[]> {
  const local = getCachedWorkspaceItems<StudyMaterialRecord>(userId, 'materials');
  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('study_materials')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setCachedWorkspaceItems(userId, 'materials', data);
      return data as StudyMaterialRecord[];
    }
  } catch {
    // Return cached workspace
  }
  return local;
}

export async function deleteStudyMaterial(
  userId: string,
  materialId: string,
  storagePath: string | null
): Promise<void> {
  removeCachedWorkspaceItem(userId, 'materials', materialId);
  try {
    const client = requireSupabase();
    if (storagePath) {
      await client.storage.from('study-materials').remove([storagePath]).catch(() => {});
    }
    await client
      .from('study_materials')
      .delete()
      .eq('id', materialId)
      .eq('user_id', userId);
  } catch {
    // Ignored as local removal succeeded
  }
}

export async function saveStudySummaryRecord(input: {
  userId: string;
  materialId: string | null;
  summary: StructuredSummary;
}): Promise<StudySummaryRecord> {
  const localId = `sum-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();
  const fallbackRecord: StudySummaryRecord = {
    id: localId,
    user_id: input.userId,
    material_id: input.materialId,
    title: input.summary.title,
    subject_area: input.summary.subjectArea,
    summary_level: input.summary.summaryLevel,
    structured_content: input.summary,
    markdown_content: input.summary.markdown,
    created_at: nowIso,
    updated_at: nowIso,
  };

  upsertCachedWorkspaceItem(input.userId, 'summaries', fallbackRecord);

  try {
    const client = requireSupabase();
    let { data, error } = await client
      .from('study_summaries')
      .insert({
        user_id: input.userId,
        material_id: input.materialId,
        title: input.summary.title,
        subject_area: input.summary.subjectArea,
        summary_level: input.summary.summaryLevel,
        structured_content: input.summary,
        markdown_content: input.summary.markdown,
      })
      .select()
      .single();

    if (
      error &&
      input.summary.summaryLevel === 'simple' &&
      (error.code === '23514' || error.message.toLowerCase().includes('summary_level'))
    ) {
      const retry = await client
        .from('study_summaries')
        .insert({
          user_id: input.userId,
          material_id: input.materialId,
          title: input.summary.title,
          subject_area: input.summary.subjectArea,
          summary_level: 'short',
          structured_content: input.summary,
          markdown_content: input.summary.markdown,
        })
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (!error && data) {
      const saved = data as StudySummaryRecord;
      const finalRecord: StudySummaryRecord = {
        ...saved,
        summary_level: saved.structured_content?.summaryLevel || saved.summary_level,
      };
      upsertCachedWorkspaceItem(input.userId, 'summaries', finalRecord);
      return finalRecord;
    }
  } catch (err) {
    if (!isIgnorableSchemaOrNetworkError(err)) {
      console.warn('Supabase summary save error, preserved in local workspace:', err);
    }
  }

  return fallbackRecord;
}

export async function listStudySummaries(userId: string): Promise<StudySummaryRecord[]> {
  const local = getCachedWorkspaceItems<StudySummaryRecord>(userId, 'summaries');
  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('study_summaries')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      const formatted = ((data ?? []) as StudySummaryRecord[]).map((row) => ({
        ...row,
        summary_level: row.structured_content?.summaryLevel || row.summary_level,
      }));
      setCachedWorkspaceItems(userId, 'summaries', formatted);
      return formatted;
    }
  } catch {
    // Return cached workspace
  }
  return local;
}

export async function renameStudySummary(
  userId: string,
  summaryId: string,
  newTitle: string
): Promise<StudySummaryRecord> {
  const cleanTitle = newTitle.trim();
  if (!cleanTitle) {
    throw new Error('Summary title cannot be empty.');
  }

  const cachedList = getCachedWorkspaceItems<StudySummaryRecord>(userId, 'summaries');
  const cachedTarget = cachedList.find((s) => s.id === summaryId);
  const updatedCached: StudySummaryRecord | null = cachedTarget
    ? {
        ...cachedTarget,
        title: cleanTitle,
        structured_content: {
          ...(cachedTarget.structured_content || ({} as StructuredSummary)),
          title: cleanTitle,
        },
        updated_at: new Date().toISOString(),
      }
    : null;

  if (updatedCached) {
    upsertCachedWorkspaceItem(userId, 'summaries', updatedCached);
  }

  try {
    const client = requireSupabase();
    const { data: existing, error: fetchError } = await client
      .from('study_summaries')
      .select('*')
      .eq('id', summaryId)
      .eq('user_id', userId)
      .single();

    if (fetchError || !existing) {
      if (updatedCached) return updatedCached;
      throw new Error(
        formatFriendlyStorageOrDbError(
          fetchError?.message,
          'We could not find that summary.'
        )
      );
    }

    const prevStructured = (existing.structured_content || {}) as StructuredSummary;
    const updatedStructured: StructuredSummary = {
      ...prevStructured,
      title: cleanTitle,
    };

    const { data, error } = await client
      .from('study_summaries')
      .update({
        title: cleanTitle,
        structured_content: updatedStructured,
        updated_at: new Date().toISOString(),
      })
      .eq('id', summaryId)
      .eq('user_id', userId)
      .select()
      .single();

    if (!error && data) {
      const saved = data as StudySummaryRecord;
      upsertCachedWorkspaceItem(userId, 'summaries', saved);
      return saved;
    }
    if (updatedCached && (!error || isIgnorableSchemaOrNetworkError(error))) {
      return updatedCached;
    }
    if (error) {
      throw new Error(
        formatFriendlyStorageOrDbError(
          error.message,
          'We could not rename this summary right now. Please try again.'
        )
      );
    }
  } catch (err) {
    if (updatedCached && isIgnorableSchemaOrNetworkError(err)) {
      return updatedCached;
    }
    if (updatedCached) return updatedCached;
    throw err;
  }

  return updatedCached!;
}

export async function updateStudySummaryVisuals(
  userId: string,
  summaryId: string,
  visualAids: SummaryVisualAid[]
): Promise<void> {
  if (!visualAids || visualAids.length === 0) return;
  const cachedList = getCachedWorkspaceItems<StudySummaryRecord>(userId, 'summaries');
  const cachedTarget = cachedList.find((s) => s.id === summaryId);
  if (cachedTarget) {
    upsertCachedWorkspaceItem(userId, 'summaries', {
      ...cachedTarget,
      structured_content: {
        ...cachedTarget.structured_content,
        visualAids,
      },
      updated_at: new Date().toISOString(),
    });
  }

  try {
    const client = requireSupabase();
    const { data: existing, error: fetchError } = await client
      .from('study_summaries')
      .select('structured_content')
      .eq('id', summaryId)
      .eq('user_id', userId)
      .single();

    if (fetchError || !existing) return;

    const prevStructured = (existing.structured_content || {}) as StructuredSummary;
    const updatedStructured: StructuredSummary = {
      ...prevStructured,
      visualAids,
    };

    await client
      .from('study_summaries')
      .update({
        structured_content: updatedStructured,
        updated_at: new Date().toISOString(),
      })
      .eq('id', summaryId)
      .eq('user_id', userId);
  } catch {
    // Cached update preserved
  }
}

export async function deleteStudySummary(userId: string, summaryId: string): Promise<void> {
  removeCachedWorkspaceItem(userId, 'summaries', summaryId);
  try {
    const client = requireSupabase();
    const { error } = await client
      .from('study_summaries')
      .delete()
      .eq('id', summaryId)
      .eq('user_id', userId);

    if (error && !isIgnorableSchemaOrNetworkError(error)) {
      throw new Error(
        formatFriendlyStorageOrDbError(
          error.message,
          'We could not delete this summary right now. Please try again.'
        )
      );
    }
  } catch (err) {
    if (!isIgnorableSchemaOrNetworkError(err)) {
      throw err;
    }
  }
}

export async function recordStudyActivity(input: {
  userId: string;
  activityType: 'upload' | 'extract' | 'summarize' | 'save' | 'quiz' | 'chat' | 'tutor';
  title: string;
  detail: string;
  materialType: MaterialSourceType;
  summaryLevel?: SummaryLevel | null;
}): Promise<void> {
  const localActivity: StudyActivityRecord = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    user_id: input.userId,
    activity_type: input.activityType,
    title: input.title,
    detail: input.detail,
    material_type: input.materialType,
    summary_level: input.summaryLevel ?? null,
    created_at: new Date().toISOString(),
  };
  const existing = getCachedWorkspaceItems<StudyActivityRecord>(input.userId, 'activities');
  setCachedWorkspaceItems(input.userId, 'activities', [localActivity, ...existing].slice(0, 50));

  try {
    const client = requireSupabase();
    let { error } = await client.from('study_activities').insert({
      user_id: input.userId,
      activity_type: input.activityType,
      title: input.title,
      detail: input.detail,
      material_type: input.materialType,
      summary_level: input.summaryLevel ?? null,
    });

    if (
      error &&
      input.summaryLevel === 'simple' &&
      (error.code === '23514' || error.message.toLowerCase().includes('summary_level'))
    ) {
      const retry = await client.from('study_activities').insert({
        user_id: input.userId,
        activity_type: input.activityType,
        title: input.title,
        detail: input.detail,
        material_type: input.materialType,
        summary_level: 'short',
      });
      error = retry.error;
    }

    if (error && !isIgnorableSchemaOrNetworkError(error)) {
      console.warn('Activity log insert warning:', error.message);
    }
  } catch {
    // Local cache already saved
  }
}

export async function listStudyActivities(
  userId: string,
  limit = 12
): Promise<StudyActivityRecord[]> {
  const local = getCachedWorkspaceItems<StudyActivityRecord>(userId, 'activities');
  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('study_activities')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (!error && data) {
      setCachedWorkspaceItems(userId, 'activities', data);
      return data as StudyActivityRecord[];
    }
  } catch {
    // Return cached workspace
  }
  return local.slice(0, limit);
}

export async function saveQuizRecord(input: {
  userId: string;
  title: string;
  subjectArea: string;
  sourceMode: QuizSourceMode;
  materialId: string | null;
  summaryId: string | null;
  format: QuizFormat;
  difficulty: QuizDifficulty;
  questionCount: number;
  timeLimitMinutes: number | null;
  questions: QuizQuestion[];
}): Promise<QuizRecord> {
  const localId = `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const sanitizedQuestions = input.questions.map((q, idx) => ({
    id: q.id || `q-${idx + 1}`,
    number: q.number || idx + 1,
    type: q.type,
    question: q.question,
    ...(Array.isArray(q.options) ? { options: [...q.options] } : {}),
    maxMarks: q.maxMarks || 1,
    ...(q.topicTag ? { topicTag: q.topicTag } : {}),
    ...(q.cognitiveBand ? { cognitiveBand: q.cognitiveBand } : {}),
    ...(q.questionCategory ? { questionCategory: q.questionCategory } : {}),
    ...(q.visualAid ? { visualAid: q.visualAid } : {}),
  }));

  const fallbackRecord: QuizRecord = {
    id: localId,
    user_id: input.userId,
    title: input.title,
    subject_area: input.subjectArea,
    source_mode: input.sourceMode,
    material_id: input.materialId,
    summary_id: input.summaryId,
    format: input.format,
    difficulty: input.difficulty,
    question_count: input.questionCount,
    time_limit_minutes: input.timeLimitMinutes,
    questions: sanitizedQuestions,
    created_at: new Date().toISOString(),
  };

  upsertCachedWorkspaceItem(input.userId, 'quizzes', fallbackRecord);

  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('quizzes')
      .insert({
        user_id: input.userId,
        title: input.title,
        subject_area: input.subjectArea,
        source_mode: input.sourceMode,
        material_id: input.materialId,
        summary_id: input.summaryId,
        format: input.format,
        difficulty: input.difficulty,
        question_count: input.questionCount,
        time_limit_minutes: input.timeLimitMinutes,
        questions: sanitizedQuestions,
      })
      .select()
      .single();

    if (!error && data) {
      const record = data as QuizRecord;
      upsertCachedWorkspaceItem(input.userId, 'quizzes', record);
      return record;
    }
  } catch (err) {
    if (!isIgnorableSchemaOrNetworkError(err)) {
      console.warn('Supabase quiz save error, preserved in local workspace:', err);
    }
  }

  return fallbackRecord;
}

export async function listQuizzes(userId: string): Promise<QuizRecord[]> {
  const local = getCachedWorkspaceItems<QuizRecord>(userId, 'quizzes');
  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('quizzes')
      .select(
        'id, user_id, title, subject_area, source_mode, material_id, summary_id, format, difficulty, question_count, time_limit_minutes, questions, created_at'
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      const formatted = ((data ?? []) as QuizRecord[]).map((quiz) => ({
        ...quiz,
        questions: Array.isArray(quiz.questions)
          ? quiz.questions.map((q, idx) => ({
              id: q.id,
              number: q.number || idx + 1,
              type: q.type,
              question: q.question,
              options: Array.isArray(q.options) ? [...q.options] : undefined,
              maxMarks: q.maxMarks || 1,
              ...(q.topicTag ? { topicTag: q.topicTag } : {}),
              ...(q.cognitiveBand ? { cognitiveBand: q.cognitiveBand } : {}),
              ...(q.questionCategory ? { questionCategory: q.questionCategory } : {}),
              ...(q.visualAid ? { visualAid: q.visualAid } : {}),
            }))
          : [],
      }));
      setCachedWorkspaceItems(userId, 'quizzes', formatted);
      return formatted;
    }
  } catch {
    // Return cached workspace
  }
  return local;
}

export async function deleteQuiz(userId: string, quizId: string): Promise<void> {
  removeCachedWorkspaceItem(userId, 'quizzes', quizId);
  try {
    const client = requireSupabase();
    await client
      .from('quizzes')
      .delete()
      .eq('id', quizId)
      .eq('user_id', userId);
  } catch {
    // Ignored as local removal succeeded
  }
}

export async function saveQuizAttemptRecord(input: {
  userId: string;
  quizId: string | null;
  title: string;
  format: QuizFormat;
  difficulty: QuizDifficulty;
  answers: StudentAnswer[];
  grading: QuizGradingResponse;
}): Promise<QuizAttemptRecord> {
  const localId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fallbackRecord: QuizAttemptRecord = {
    id: localId,
    user_id: input.userId,
    quiz_id: input.quizId,
    title: input.title,
    format: input.format,
    difficulty: input.difficulty,
    total_questions: input.grading.totalQuestions,
    correct_count: input.grading.correctCount,
    incorrect_count: input.grading.incorrectCount,
    unanswered_count: input.grading.unansweredCount,
    earned_marks: input.grading.earnedMarks,
    max_marks: input.grading.maxMarks,
    percentage: input.grading.percentage,
    time_taken_seconds: input.grading.timeTakenSeconds,
    answers: input.answers,
    graded_results: input.grading.gradedResults,
    performance_summary: input.grading.performanceAssessment,
    created_at: new Date().toISOString(),
  };

  upsertCachedWorkspaceItem(input.userId, 'attempts', fallbackRecord);

  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('quiz_attempts')
      .insert({
        user_id: input.userId,
        quiz_id: input.quizId,
        title: input.title,
        format: input.format,
        difficulty: input.difficulty,
        total_questions: input.grading.totalQuestions,
        correct_count: input.grading.correctCount,
        incorrect_count: input.grading.incorrectCount,
        unanswered_count: input.grading.unansweredCount,
        earned_marks: input.grading.earnedMarks,
        max_marks: input.grading.maxMarks,
        percentage: input.grading.percentage,
        time_taken_seconds: input.grading.timeTakenSeconds,
        answers: input.answers,
        graded_results: input.grading.gradedResults,
        performance_summary: input.grading.performanceAssessment,
      })
      .select()
      .single();

    if (!error && data) {
      const record = data as QuizAttemptRecord;
      upsertCachedWorkspaceItem(input.userId, 'attempts', record);
      return record;
    }
  } catch (err) {
    if (!isIgnorableSchemaOrNetworkError(err)) {
      console.warn('Supabase attempt save error, preserved in local workspace:', err);
    }
  }

  return fallbackRecord;
}

export async function listQuizAttempts(userId: string): Promise<QuizAttemptRecord[]> {
  const local = getCachedWorkspaceItems<QuizAttemptRecord>(userId, 'attempts');
  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('quiz_attempts')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setCachedWorkspaceItems(userId, 'attempts', data);
      return data as QuizAttemptRecord[];
    }
  } catch {
    // Return cached workspace
  }
  return local;
}

export async function deleteQuizAttempt(userId: string, attemptId: string): Promise<void> {
  removeCachedWorkspaceItem(userId, 'attempts', attemptId);
  try {
    const client = requireSupabase();
    await client
      .from('quiz_attempts')
      .delete()
      .eq('id', attemptId)
      .eq('user_id', userId);
  } catch {
    // Ignored as local removal succeeded
  }
}

export async function uploadSessionImageToStorage(
  userId: string,
  file: File
): Promise<string> {
  const client = requireSupabase();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${userId}/images/${Date.now()}-${safeName}`;
  const contentType = inferStorageMimeType(file.name, file.type);

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new Error(
      'Unable to read the selected image from your device. Please choose the image again.'
    );
  }

  return uploadBufferToStudyMaterialsBucket({
    client,
    userId,
    storagePath,
    buffer,
    contentType,
  });
}

export async function restoreSessionImageAttachment(
  storagePath: string,
  mimeType?: string | null
): Promise<SnapImageAttachment | null> {
  try {
    const signedUrl = await getMaterialSignedUrl(storagePath);
    const res = await fetch(signedUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    const rawMime = (mimeType || blob.type || 'image/jpeg').toLowerCase();
    const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (
      normalizedMime !== 'image/jpeg' &&
      normalizedMime !== 'image/png' &&
      normalizedMime !== 'image/webp'
    ) {
      return null;
    }

    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = str.indexOf(',');
        resolve(commaIdx >= 0 ? str.slice(commaIdx + 1) : str);
      };
      reader.onerror = () => reject(new Error('Failed to decode session image.'));
      reader.readAsDataURL(blob);
    });

    if (!base64) return null;
    const rawName = storagePath.split('/').pop() || 'study-image.jpg';
    const cleanName = rawName.replace(/^\d+-/, '') || 'study-image.jpg';

    return {
      base64,
      mimeType: normalizedMime,
      previewUrl: `data:${normalizedMime};base64,${base64}`,
      fileName: cleanName,
      fileSizeBytes: blob.size,
    };
  } catch {
    return null;
  }
}

export async function listAiSessions(
  userId: string,
  sessionType: AiSessionType
): Promise<AiSessionRecord[]> {
  const all = await listAllAiSessions(userId);
  return all.filter((s) => s.session_type === sessionType);
}

export async function listAllAiSessions(userId: string): Promise<AiSessionRecord[]> {
  const local = getCachedWorkspaceItems<AiSessionRecord>(userId, 'sessions');
  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('ai_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });

    if (!error && data) {
      setCachedWorkspaceItems(userId, 'sessions', data);
      return data as AiSessionRecord[];
    }
  } catch {
    // Return cached workspace
  }
  return local;
}

export async function createAiSession(input: {
  userId: string;
  sessionType: AiSessionType;
  title: string;
  subjectArea?: string;
  tutorMode?: TutorMode | null;
  tutorStep?: number;
  tutorStageLabel?: string | null;
  attachedMaterialId?: string | null;
  attachedSummaryId?: string | null;
  activeImagePath?: string | null;
  activeImageMime?: string | null;
}): Promise<AiSessionRecord> {
  const localId = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fallbackRecord: AiSessionRecord = {
    id: localId,
    user_id: input.userId,
    session_type: input.sessionType,
    title: input.title,
    subject_area: input.subjectArea || 'General Studies',
    tutor_mode: input.tutorMode ?? null,
    tutor_step: input.tutorStep ?? 1,
    tutor_stage_label: input.tutorStageLabel ?? null,
    attached_material_id: input.attachedMaterialId ?? null,
    attached_summary_id: input.attachedSummaryId ?? null,
    active_image_path: input.activeImagePath ?? null,
    active_image_mime: input.activeImageMime ?? null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  upsertCachedWorkspaceItem(input.userId, 'sessions', fallbackRecord);

  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('ai_sessions')
      .insert({
        user_id: input.userId,
        session_type: input.sessionType,
        title: input.title,
        subject_area: input.subjectArea || 'General Studies',
        tutor_mode: input.tutorMode ?? null,
        tutor_step: input.tutorStep ?? 1,
        tutor_stage_label: input.tutorStageLabel ?? null,
        attached_material_id: input.attachedMaterialId ?? null,
        attached_summary_id: input.attachedSummaryId ?? null,
        active_image_path: input.activeImagePath ?? null,
        active_image_mime: input.activeImageMime ?? null,
      })
      .select()
      .single();

    if (!error && data) {
      const record = data as AiSessionRecord;
      upsertCachedWorkspaceItem(input.userId, 'sessions', record);
      return record;
    }
  } catch (err) {
    if (!isIgnorableSchemaOrNetworkError(err)) {
      console.warn('Supabase AI session save error, preserved in local workspace:', err);
    }
  }

  return fallbackRecord;
}

export async function updateAiSession(
  userId: string,
  sessionId: string,
  updates: Partial<{
    title: string;
    subject_area: string;
    tutor_mode: TutorMode | null;
    tutor_step: number;
    tutor_stage_label: string | null;
    attached_material_id: string | null;
    attached_summary_id: string | null;
    active_image_path: string | null;
    active_image_mime: string | null;
  }>
): Promise<void> {
  const cachedSessions = getCachedWorkspaceItems<AiSessionRecord>(userId, 'sessions');
  const existing = cachedSessions.find((s) => s.id === sessionId);
  if (existing) {
    upsertCachedWorkspaceItem(userId, 'sessions', {
      ...existing,
      ...updates,
      updated_at: new Date().toISOString(),
    });
  }

  try {
    const client = requireSupabase();
    const { error } = await client
      .from('ai_sessions')
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .eq('user_id', userId);

    if (error && !isIgnorableSchemaOrNetworkError(error)) {
      throw new Error(
        formatFriendlyStorageOrDbError(
          error.message,
          'We could not update this session right now. Please try again.'
        )
      );
    }
  } catch (err) {
    if (!isIgnorableSchemaOrNetworkError(err)) {
      throw err;
    }
  }
}

export async function deleteAiSession(userId: string, sessionId: string): Promise<void> {
  removeCachedWorkspaceItem(userId, 'sessions', sessionId);
  setCachedWorkspaceItems(userId, `messages_${sessionId}`, []);

  try {
    const client = requireSupabase();

    try {
      const [{ data: sessionRow }, { data: msgRows }] = await Promise.all([
        client
          .from('ai_sessions')
          .select('active_image_path')
          .eq('id', sessionId)
          .eq('user_id', userId)
          .maybeSingle(),
        client
          .from('ai_messages')
          .select('image_path')
          .eq('session_id', sessionId)
          .eq('user_id', userId),
      ]);

      const paths = new Set<string>();
      if (sessionRow?.active_image_path) {
        paths.add(String(sessionRow.active_image_path));
      }
      for (const row of msgRows || []) {
        if (row?.image_path) paths.add(String(row.image_path));
      }
      if (paths.size > 0) {
        await client.storage.from('study-materials').remove(Array.from(paths));
      }
    } catch {
      // Non-critical image cleanup warning intentionally ignored
    }

    const { error } = await client
      .from('ai_sessions')
      .delete()
      .eq('id', sessionId)
      .eq('user_id', userId);

    if (error && !isIgnorableSchemaOrNetworkError(error)) {
      throw new Error(
        formatFriendlyStorageOrDbError(
          error.message,
          'We could not delete this session right now. Please try again.'
        )
      );
    }
  } catch (err) {
    if (!isIgnorableSchemaOrNetworkError(err)) {
      throw err;
    }
  }
}

export async function listAiMessages(
  userId: string,
  sessionId: string
): Promise<AiMessageRecord[]> {
  const local = getCachedWorkspaceItems<AiMessageRecord>(userId, `messages_${sessionId}`);
  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('ai_messages')
      .select('*')
      .eq('user_id', userId)
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true });

    if (!error && data) {
      setCachedWorkspaceItems(userId, `messages_${sessionId}`, data);
      return data as AiMessageRecord[];
    }
  } catch {
    // Return cached messages
  }
  return local;
}

export async function createAiMessage(input: {
  sessionId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  imagePath?: string | null;
  imageMime?: string | null;
  actionTag?: string | null;
}): Promise<AiMessageRecord> {
  const localId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fallbackRecord: AiMessageRecord = {
    id: localId,
    session_id: input.sessionId,
    user_id: input.userId,
    role: input.role,
    content: input.content,
    image_path: input.imagePath ?? null,
    image_mime: input.imageMime ?? null,
    action_tag: input.actionTag ?? null,
    created_at: new Date().toISOString(),
  };

  const existing = getCachedWorkspaceItems<AiMessageRecord>(
    input.userId,
    `messages_${input.sessionId}`
  );
  setCachedWorkspaceItems(input.userId, `messages_${input.sessionId}`, [...existing, fallbackRecord]);

  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('ai_messages')
      .insert({
        session_id: input.sessionId,
        user_id: input.userId,
        role: input.role,
        content: input.content,
        image_path: input.imagePath ?? null,
        image_mime: input.imageMime ?? null,
        action_tag: input.actionTag ?? null,
      })
      .select()
      .single();

    if (!error && data) {
      const saved = data as AiMessageRecord;
      const updated = getCachedWorkspaceItems<AiMessageRecord>(
        input.userId,
        `messages_${input.sessionId}`
      ).map((m) => (m.id === localId ? saved : m));
      setCachedWorkspaceItems(input.userId, `messages_${input.sessionId}`, updated);
      return saved;
    }

    if (error && !isIgnorableSchemaOrNetworkError(error)) {
      console.warn('Supabase AI message save warning, kept locally:', error.message);
    }
  } catch {
    // Local cache already saved
  }
  return fallbackRecord;
}

