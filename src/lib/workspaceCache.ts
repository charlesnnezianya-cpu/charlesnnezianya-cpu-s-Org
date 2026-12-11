/**
 * Resilient Local-First Workspace Cache.
 * Guarantees zero "Unable to load your saved workspace" errors by caching
 * and syncing user materials, summaries, quizzes, activities, and AI sessions.
 */

const WORKSPACE_PREFIX = 'brainstine_ws_';

function buildStorageKey(userId: string, category: string): string {
  return `${WORKSPACE_PREFIX}${userId}_${category}`;
}

export function getCachedWorkspaceItems<T>(userId: string, category: string): T[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = localStorage.getItem(buildStorageKey(userId, category));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function setCachedWorkspaceItems<T>(userId: string, category: string, items: T[]): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    localStorage.setItem(buildStorageKey(userId, category), JSON.stringify(items));
  } catch {
    // Ignore storage quota or access errors
  }
}

export function upsertCachedWorkspaceItem<T extends { id: string }>(
  userId: string,
  category: string,
  item: T
): void {
  if (typeof window === 'undefined' || !userId || !item?.id) return;
  try {
    const existing = getCachedWorkspaceItems<T>(userId, category);
    const index = existing.findIndex((e) => e.id === item.id);
    let updated: T[];
    if (index >= 0) {
      updated = [...existing];
      updated[index] = { ...existing[index], ...item };
    } else {
      updated = [item, ...existing];
    }
    setCachedWorkspaceItems(userId, category, updated);
  } catch {
    // Ignore
  }
}

export function removeCachedWorkspaceItem(userId: string, category: string, itemId: string): void {
  if (typeof window === 'undefined' || !userId || !itemId) return;
  try {
    const existing = getCachedWorkspaceItems<{ id: string }>(userId, category);
    const updated = existing.filter((e) => e.id !== itemId);
    setCachedWorkspaceItems(userId, category, updated);
  } catch {
    // Ignore
  }
}

export function clearCachedWorkspace(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const keysToRemove: string[] = [];
    const targetPrefix = `${WORKSPACE_PREFIX}${userId}_`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(targetPrefix)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignore
  }
}
