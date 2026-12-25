import { useQuery } from '@tanstack/react-query';
import { createElement } from 'react';
import { matchPath } from 'react-router';

import { checkEarly } from './features/auth/useMe';

export const DASHBOARD_PATH = '/dashboards/:id/arrange?';

// Only fetch the route being opened. Keep its skeleton until the module resolves,
// without waiting for a Suspense boundary to reveal a page that is already ready.
export const loadDashboardScreen = async () => (await import('./features/dashboards/DashboardScreen')).DashboardScreen;

const screens = {
  dashboard: loadDashboardScreen,
  home: async () => (await import('./features/browse/HomePage')).HomePage,
  login: async () => (await import('./features/auth/LoginPage')).LoginPage,
  setup: async () => (await import('./features/auth/SetupPage')).SetupPage,
};

// Only warm code. The route still owns the request for data after its access check.
export function initialScreen(path: string): keyof typeof screens | undefined {
  if (matchPath(DASHBOARD_PATH, path)) {
    return 'dashboard';
  }
  if (matchPath('/login', path)) {
    return 'login';
  }
  return path === '/' ? 'home' : undefined;
}

// Use the page's font stack and a single Arabic glyph to select the right
// unicode-range before the browser lays out the first dashboard labels.
export function warmDashboardFont(name: keyof typeof screens) {
  if (name === 'dashboard' && document.documentElement.lang === 'ar') {
    const family = getComputedStyle(document.body).fontFamily;
    void document.fonts.load(`1em ${family}`, '\u0645').catch(() => undefined);
  }
}

if (typeof window !== 'undefined') {
  const name = initialScreen(window.location.pathname);
  if (name) {
    // Let the current task start the language request before the route takes
    // the remaining connections. The mounted screen handles a failed import.
    setTimeout(() => {
      // Login is the one of these screens that has no session to ask about.
      if (name !== 'login') checkEarly();
      warmDashboardFont(name);
      void screens[name]().catch(() => undefined);
    }, 0);
  }
}

export function useScreen(name: Exclude<keyof typeof screens, 'dashboard'>) {
  const screen = useQuery({
    queryKey: ['screen', name],
    queryFn: screens[name],
    staleTime: Infinity,
  });
  if (screen.isError) {
    throw screen.error;
  }
  return screen.data ? createElement(screen.data) : null;
}
