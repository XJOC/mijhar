import { useSyncExternalStore } from 'react';

import { queryClient } from '../api/queryClient';
import { accessDenied, currentAccessKey, subscribeAccess } from '../api/session';

export interface Toast {
  id: number;
  text: string;
  /** A second chance, such as "تراجع": pressing it runs `run` and closes the toast. */
  action?: { label: string; run: () => void };
}

// One toast at a time: a newer one replaces the older, so a burst of moves does not stack.
let current: Toast | null = null;
let owner: string | undefined;
let nextId = 1;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function dismissToast() {
  clearTimeout(timer);
  current = null;
  owner = undefined;
  emit();
}

/** Shows `toast` for `seconds`; a toast with an undo is kept long enough to be read and used. */
export function showToast(toast: Omit<Toast, 'id'>, seconds = 4) {
  clearTimeout(timer);
  if (accessDenied()) return;
  owner = currentAccessKey(queryClient);
  const id = nextId++;
  current = { text: toast.text, id };
  const action = toast.action;
  if (action) {
    current.action = {
      label: action.label,
      run: () => {
        if (current?.id === id && !accessDenied() && currentAccessKey(queryClient) === owner) action.run();
      },
    };
  }
  timer = setTimeout(dismissToast, seconds * 1000);
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The host can be unmounted while the session changes.
function checkOwner() {
  if (current && (accessDenied() || currentAccessKey(queryClient) !== owner)) dismissToast();
}

queryClient.getQueryCache().subscribe(checkOwner);
subscribeAccess(checkOwner);

export function getToast() {
  return current;
}

export function useToast(): Toast | null {
  return useSyncExternalStore(subscribe, getToast);
}
