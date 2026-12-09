const STORAGE_KEY = 'mijhar.column.hidden';

// Storage can be blocked; the choice then lasts for this visit only.
export function readColumnHidden(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveColumnHidden(hidden: boolean): void {
  try {
    if (hidden) {
      window.localStorage.setItem(STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Kept in memory by the caller.
  }
}
