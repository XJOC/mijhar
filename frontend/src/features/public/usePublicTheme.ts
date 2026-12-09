import { useLayoutEffect, useSyncExternalStore } from 'react';

import type { Theme } from '../../components/theme';

const LIGHT_QUERY = '(prefers-color-scheme: light)';

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(LIGHT_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function systemTheme(): Theme {
  return window.matchMedia(LIGHT_QUERY).matches ? 'light' : 'dark';
}

/**
 * The visitor's own system theme, dark when the system says nothing. A saved
 * choice in this browser is for the signed-in app and is not read here: the
 * page belongs to whoever opens the link, and an admin who previews it sees
 * what a visitor sees. The theme the page was loaded with comes back on the
 * next full page load.
 */
export function usePublicTheme(): Theme {
  const theme = useSyncExternalStore(subscribe, systemTheme, (): Theme => 'dark');
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return theme;
}
