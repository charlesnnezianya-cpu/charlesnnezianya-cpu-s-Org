import type {
  AiMessageRecord,
  EducationalVisualAid,
  SummaryVisualAid,
} from '../types/brainstine';

/**
 * Normalizes single or multi-visual payloads from chat/tutor API responses into a clean array.
 */
export function extractMessageVisualAids(msg: {
  visualAid?: EducationalVisualAid | null;
  visualAids?: EducationalVisualAid[] | null;
}): EducationalVisualAid[] {
  if (Array.isArray(msg.visualAids) && msg.visualAids.length > 0) {
    return msg.visualAids.filter((v): v is EducationalVisualAid => Boolean(v && v.imageUrl));
  }
  if (msg.visualAid && msg.visualAid.imageUrl) {
    return [msg.visualAid];
  }
  return [];
}

/**
 * Converts a chat/tutor EducationalVisualAid into SummaryVisualAid for unified rendering
 * through SummaryVisualBlock (full-width vertical layout + lightbox + labels).
 */
export function toSummaryVisualAid(
  aid: EducationalVisualAid,
  id: string
): SummaryVisualAid {
  const isSvg = aid.imageUrl.startsWith('data:image/svg+xml');
  const modality: SummaryVisualAid['modality'] =
    aid.modality === 'photography' || (!isSvg && aid.methodUsed === 'retrieval')
      ? 'photography'
      : isSvg
        ? 'diagram'
        : 'photography';

  const mappedType: SummaryVisualAid['visualType'] =
    aid.visualType === 'process_flowchart'
      ? 'process_sequence'
      : aid.visualType === 'historical_scene'
        ? 'timeline'
        : aid.visualType === 'business_economic_visualization' ||
            aid.visualType === 'mathematical_graph' ||
            aid.visualType === 'statistical_chart'
          ? 'chart'
          : aid.visualType === 'comparative_illustration'
            ? 'comparative_visual'
            : isSvg
              ? 'diagram'
              : 'illustration';

  const verifiedLabels =
    aid.labelDetails && aid.labelDetails.length > 0
      ? aid.labelDetails
      : (aid.labels || []).map((label) => ({ label }));

  return {
    id,
    targetSection: 'concepts',
    conceptTitle: aid.title,
    subjectDiscipline:
      aid.discipline || aid.visualType.replace(/_/g, ' ') || 'Academic Studies',
    visualType: mappedType,
    necessityReason: aid.caption,
    visualScore: 95,
    caption: aid.caption,
    generationPrompt: aid.title,
    verifiedLabels,
    aspectRatio: '16:9',
    imageDataUrl: aid.imageUrl,
    resolution: '1K',
    exactResolution:
      aid.exactResolution || (modality === 'photography' ? '1376x768' : '1024x1024'),
    modelUsed: 'Brainstine Universal Visual Learning Engine',
    generatedAt: new Date().toISOString(),
    attribution:
      aid.attribution ||
      (modality === 'photography'
        ? 'Brainstine Visual Learning Studio'
        : 'Brainstine Educational Visual Engine'),
    license:
      aid.license ||
      (modality === 'photography'
        ? 'Open Academic Curriculum Asset'
        : 'Native Algorithmic Vector Asset'),
    modality,
  };
}

interface PersistedVisualEntry {
  visualAids: EducationalVisualAid[];
  updatedAt: number;
}

const MAX_PERSISTED_ENTRIES = 45;

function readStore(storageKey: string): Record<string, PersistedVisualEntry> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PersistedVisualEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(
  storageKey: string,
  store: Record<string, PersistedVisualEntry>
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const entries = Object.entries(store)
      .sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0))
      .slice(0, MAX_PERSISTED_ENTRIES);
    window.localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/**
 * Persists message visuals in localStorage so reloading sessions or swapping temporary optimistic IDs
 * for Supabase UUIDs never causes attached visuals to disappear.
 */
export function saveMessageVisualsToCache(
  storageKey: string,
  messageId: string,
  visualAids: EducationalVisualAid[]
): void {
  if (!messageId || visualAids.length === 0) return;
  const store = readStore(storageKey);
  store[messageId] = {
    visualAids,
    updatedAt: Date.now(),
  };
  writeStore(storageKey, store);
}

/**
 * Migrates cached visuals when an optimistic message ID transitions to a persisted database UUID.
 */
export function migrateCachedMessageVisuals(
  storageKey: string,
  oldMessageId: string,
  newMessageId: string,
  fallbackVisuals?: EducationalVisualAid[]
): EducationalVisualAid[] {
  const store = readStore(storageKey);
  const existing = store[oldMessageId]?.visualAids || fallbackVisuals || [];
  if (oldMessageId && oldMessageId !== newMessageId && store[oldMessageId]) {
    delete store[oldMessageId];
  }
  if (existing.length > 0 && newMessageId) {
    store[newMessageId] = {
      visualAids: existing,
      updatedAt: Date.now(),
    };
  }
  writeStore(storageKey, store);
  return existing;
}

/**
 * Rehydrates persisted visualAids onto messages fetched from database history.
 */
export function rehydrateMessagesWithCachedVisuals(
  storageKey: string,
  messages: AiMessageRecord[]
): AiMessageRecord[] {
  const store = readStore(storageKey);
  return messages.map((msg) => {
    const inMemory = extractMessageVisualAids(msg);
    if (inMemory.length > 0) {
      return {
        ...msg,
        visualAid: inMemory[0],
        visualAids: inMemory,
      };
    }
    const cached = store[msg.id]?.visualAids;
    if (Array.isArray(cached) && cached.length > 0) {
      return {
        ...msg,
        visualAid: cached[0],
        visualAids: cached,
      };
    }
    return msg;
  });
}
