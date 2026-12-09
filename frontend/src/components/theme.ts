import { useSyncExternalStore } from 'react';

export type Theme = 'dark' | 'light';
/** What the person picked: a fixed theme, or "auto", which follows the device. */
export type ThemeChoice = Theme | 'auto';

const STORAGE_KEY = 'mijhar.theme';
const LIGHT_QUERY = '(prefers-color-scheme: light)';

const listeners = new Set<() => void>();

// Kept here as well as in storage, so a blocked storage still lets the choice
// hold until the page reloads.
let choice: ThemeChoice = 'auto';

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
  choice = storedTheme() ?? 'auto';
  apply(choice === 'auto' ? systemTheme() : choice);
  window.matchMedia(LIGHT_QUERY).addEventListener('change', () => {
    if (choice === 'auto') {
      apply(systemTheme());
    }
  });
}

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

/** "auto" forgets the saved theme, so the device decides again. */
export function setThemeChoice(next: ThemeChoice) {
  choice = next;
  try {
    if (next === 'auto') {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, next);
    }
  } catch {
    // Not saved; the switch still holds until the page reloads.
  }
  apply(next === 'auto' ? systemTheme() : next);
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

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, () => choice, () => 'auto');
}
