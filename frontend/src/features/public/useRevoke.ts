import { useEffect, useRef, useState } from 'react';

import { useRefreshLinks, useRevokePublicLink } from './linkQueries';

/** How long a revoked row takes to close before the list is read again without it. */
export const COLLAPSE_MS = 160;

/**
 * Revoking one link, in two steps: asking, then the request. The row stays on
 * screen while the request runs and closes over `COLLAPSE_MS` after it
 * succeeds, and only then is the list read again, so the row does not vanish
 * before it has finished closing.
 */
export function useRevoke(id: number, onRevoked: () => void) {
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const refresh = useRefreshLinks();
  const timer = useRef<number | undefined>(undefined);
  const revoke = useRevokePublicLink();

  // The list read below outlives this row, but the timer must not outlive the page.
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function confirm() {
    revoke.mutate(id, {
      onSuccess: () => {
        setLeaving(true);
        onRevoked();
        timer.current = window.setTimeout(refresh, COLLAPSE_MS);
      },
    });
  }
  return { asking, leaving, pending: revoke.isPending, failed: revoke.isError, ask: () => setAsking(true), undo: () => setAsking(false), confirm };
}
