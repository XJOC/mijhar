import type { BuilderDef } from '../../api/builder';

export interface History {
  past: BuilderDef[];
  future: BuilderDef[];
}

export const initialHistory: History = { past: [], future: [] };

export function record(history: History, current: BuilderDef): History {
  return { past: [...history.past.slice(-29), current], future: [] };
}

export function travel(history: History, current: BuilderDef, back: boolean) {
  const { past, future } = history;
  const next = (back ? past : future).at(-1);
  if (!next) return null;
  const state = back
    ? { past: past.slice(0, -1), future: [...future, current] }
    : { past: [...past, current], future: future.slice(0, -1) };
  return { state, next };
}
