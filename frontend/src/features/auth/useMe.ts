import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { Me } from '../../api/types';

export const ME_QUERY_KEY = ['auth', 'me'] as const;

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
    queryFn: ({ signal }) => apiGet<Me>('/auth/me', signal),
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
