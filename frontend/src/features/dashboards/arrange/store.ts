/*
 * How the arrange mode, which loads on its own, redraws the board it did not draw: it publishes what each card
 * looks like, and the cards' frames read it. The cards stay mounted through the whole visit, so none runs again.
 */
import { useSyncExternalStore, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';

export interface CardLook {
  /** The cell the card sits in: its place, focus, and gestures. */
  frame: HTMLAttributes<HTMLDivElement> & { className: string; style: CSSProperties; 'data-arrange': number };
  /** What is drawn over the card: grip, resize corner, and its state. */
  overlay: ReactNode;
  width: number;
  height: number;
  /** The card's place in reading order. */
  rank: number;
}

export interface BoardLook {
  stage: string;
  /** Beside the board, such as the rulers of the blueprint view. */
  before: ReactNode;
  grid: string;
  /** Inside the board after the cards: the free cells. */
  after: ReactNode;
  card: (id: number) => CardLook | null;
  /** Called once the board shows this look. */
  settled: (grid: HTMLElement) => void;
}

export interface LookStore {
  get: () => BoardLook | null;
  set: (look: BoardLook | null) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createLookStore(): LookStore {
  let look: BoardLook | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => look,
    set: (next) => {
      look = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Null outside arrange mode. */
export function useLook(store: LookStore): BoardLook | null {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
