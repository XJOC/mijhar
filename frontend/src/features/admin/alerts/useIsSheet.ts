import { useSyncExternalStore } from 'react';

// DESIGN.md's first layout step: at 1240px and below the inspector is a bottom sheet.
const SHEET_QUERY = '(max-width: 1240px)';

function subscribe(notify: () => void): () => void {
  const query = window.matchMedia(SHEET_QUERY);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}

/** Whether the screen is narrow enough that the inspector is a sheet over the list and not a column beside it. */
export function useIsSheet(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(SHEET_QUERY).matches, () => false);
}
