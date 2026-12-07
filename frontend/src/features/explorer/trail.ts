// The tables passed through by following relations, kept in the history
// entry's state so the in-page back button and the browser's agree.

/** Older steps are dropped past this, so a long chain of jumps cannot grow the history state without end. */
export const MAX_TRAIL = 20;

export interface TrailState {
  explorerTrail: string[];
}

/** The trail in a history entry's state, or an empty one when the entry has none. */
export function readTrail(state: unknown): string[] {
  if (typeof state !== 'object' || state === null || !('explorerTrail' in state)) {
    return [];
  }
  const trail = state.explorerTrail;
  return Array.isArray(trail) && trail.every((step) => typeof step === 'string') ? trail : [];
}

/** The state for a jump away from `here`. */
export function pushTrail(trail: string[], here: string): TrailState {
  return { explorerTrail: [...trail, here].slice(-MAX_TRAIL) };
}

/** Where the back button goes, and the state to carry there; null when there is nowhere to go back to. */
export function popTrail(trail: string[]): { to: string; state: TrailState } | null {
  const to = trail.at(-1);
  return to === undefined ? null : { to, state: { explorerTrail: trail.slice(0, -1) } };
}
