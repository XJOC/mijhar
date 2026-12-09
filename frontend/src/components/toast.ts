import { useSyncExternalStore } from 'react';

export interface Toast {
  id: number;
  text: string;
  /** A second chance, such as "تراجع": pressing it runs `run` and closes the toast. */
  action?: { label: string; run: () => void };
}

// One toast at a time: a newer one replaces the older, so a burst of moves does not stack.
let current: Toast | null = null;
let nextId = 1;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function dismissToast() {
  clearTimeout(timer);
  current = null;
  emit();
}

/** Shows `toast` for `seconds`; a toast with an undo is kept long enough to be read and used. */
export function showToast(toast: Omit<Toast, 'id'>, seconds = 4) {
  clearTimeout(timer);
  current = { ...toast, id: nextId++ };
  timer = setTimeout(dismissToast, seconds * 1000);
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useToast(): Toast | null {
  return useSyncExternalStore(subscribe, () => current);
}
