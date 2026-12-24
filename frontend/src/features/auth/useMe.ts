import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { Me } from '../../api/types';

export const ME_QUERY_KEY = ['auth', 'me'] as const;

let early: { answer: Promise<Me>; abort: () => void; unwatch: () => void } | undefined;

/**
 * Asks who is signed in while the language file is still on its way, before
 * any screen can draw. The guard's first check takes this answer.
 */
export function checkEarly() {
  if (document.hidden) return;
  const request = new AbortController();
  const answer = apiGet<Me>('/auth/me', request.signal);
  // The guard reports a failure when it takes the answer; until then nobody listens.
  answer.catch(() => undefined);
  const abort = () => request.abort();
  // Leaving before the guard is up spoils the check, as leaving after does.
  const unwatch = watchReturn(() => { takeEarly()?.abort(); }, () => undefined);
  early = { answer, abort, unwatch };
}

function takeEarly() {
  const taken = early;
  early = undefined;
  taken?.unwatch();
  return taken;
}

export function readMe({ signal }: { signal: AbortSignal }): Promise<Me> {
  const taken = takeEarly();
  if (taken === undefined) return apiGet<Me>('/auth/me', signal);
  signal.addEventListener('abort', taken.abort, { once: true });
  return taken.answer;
}

export function useMe(guard = false) {
  return useQuery<Me>({
    // Child readers must not trigger another check when the guard reopens.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
    retryOnMount: false,
    // Password sign-in seeds a user without the server's comparison token.
    refetchOnMount: (query) =>
      guard && query.state.status === 'success' && query.state.data?.access_revision === undefined ? 'always' : false,
    queryKey: ME_QUERY_KEY,
    queryFn: readMe,
  });
}

export function watchReturn(cover: () => void, check: () => void) {
  let away = false;
  function leave() {
    if (away) return;
    away = true;
    cover();
  }
  function resume() {
    if (!away || document.hidden) return;
    away = false;
    check();
  }
  function visibility() {
    if (document.hidden) leave();
    else resume();
  }
  window.addEventListener('blur', leave);
  window.addEventListener('focus', resume);
  window.addEventListener('pagehide', leave);
  window.addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', visibility);
  if (document.hidden) leave();
  return () => {
    window.removeEventListener('blur', leave);
    window.removeEventListener('focus', resume);
    window.removeEventListener('pagehide', leave);
    window.removeEventListener('pageshow', resume);
    document.removeEventListener('visibilitychange', visibility);
  };
}
