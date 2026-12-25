import { useSyncExternalStore } from 'react';

export const PHONE = '(max-width: 760px)';

function subscribe(notify: () => void): () => void {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}

/** For what is a different tree on a phone, not the same one styled: it is never drawn twice and hidden once. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches, () => false);
}
