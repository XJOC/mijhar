import type { WorkspaceDatabase } from '../../api/types';

const STORAGE_KEY = 'mijhar.editor.database';

/** The database of the last card this browser saved, or null. */
export function readLastDatabase(): number | null {
  try {
    const stored = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isSafeInteger(stored) && stored > 0 ? stored : null;
  } catch {
    // Storage can be blocked; a new card then starts on the first database.
    return null;
  }
}

export function saveLastDatabase(id: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(id));
  } catch {
    // Only a convenience for the next card.
  }
}

/**
 * Where a new card or values query starts: the last database used, else the
 * first by name, one that is on before one that is off. Null with none.
 */
export function startingDatabase(databases: readonly Pick<WorkspaceDatabase, 'id' | 'name' | 'is_active'>[], last: number | null): number | null {
  const kept = databases.find((database) => database.id === last);
  const [first] = [...databases].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name));
  return (kept ?? first)?.id ?? null;
}
