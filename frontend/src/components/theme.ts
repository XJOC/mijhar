import { useSyncExternalStore } from 'react';

export type Theme = 'dark' | 'light';

const STORAGE_KEY = 'mijhar.theme';
const LIGHT_QUERY = '(prefers-color-scheme: light)';

const listeners = new Set<() => void>();

// Storage can be blocked (private windows, strict settings); the theme then
// follows the system for this visit only.
function storedTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

function systemTheme(): Theme {
  return window.matchMedia(LIGHT_QUERY).matches ? 'light' : 'dark';
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  listeners.forEach((listener) => listener());
}

/**
 * Sets the theme before the first render: the saved choice, else the
 * system's, else dark. Without a saved choice it keeps following the system.
 */
export function initTheme() {
  apply(storedTheme() ?? systemTheme());
  window.matchMedia(LIGHT_QUERY).addEventListener('change', () => {
    if (storedTheme() === null) {
      apply(systemTheme());
    }
  });
}

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function setTheme(theme: Theme) {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Not saved; the switch still holds until the page reloads.
  }
  apply(theme);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The active theme; components that draw with token colors re-read them when it changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, () => 'dark');
}
