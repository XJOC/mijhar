import type { LogFacets, LogGroup, LogRun, QueryStatus } from '../../../api/queryLog';
import { STATUSES, type LogView } from './logView';
import { FAILED, runGroupKey } from './logWords';

// What the page shows, worked out from its address and what the server sent.

/** Runs and failed runs under every filter, from the counts by status, which leave the status filter out. */
export function runCounts(facets: LogFacets, picked: readonly QueryStatus[]): { runs: number; failed: number } {
  const statuses = picked.length > 0 ? picked : STATUSES;
  const sum = (list: readonly QueryStatus[]) => list.reduce((total, status) => total + facets.status[status], 0);
  return { runs: sum(statuses), failed: sum(statuses.filter((status) => FAILED.has(status))) };
}

export type Shown = { kind: 'group'; group: LogGroup } | { kind: 'run'; id: number; from: string | null };

/**
 * What the inspector holds. A wide screen always shows something, the first row by default; a sheet opens only
 * for what the address names.
 */
export function shownSelection(view: LogView, sheet: boolean, groups: readonly LogGroup[], runs: readonly LogRun[]): Shown | null {
  const { selection } = view;
  if (selection?.kind === 'run') {
    return selection;
  }
  if (view.tab === 'cards') {
    const picked = selection === null ? undefined : groups.find((group) => group.key === selection.key);
    const group = picked ?? (sheet ? undefined : groups[0]);
    return group === undefined ? null : { kind: 'group', group };
  }
  const first = sheet ? undefined : runs[0];
  return first === undefined ? null : { kind: 'run', id: first.id, from: null };
}

/** The title of the one group the log is narrowed to, from whatever on screen knows it. */
export function narrowedTo(key: string, groups: readonly LogGroup[], runs: readonly LogRun[]): LogGroup | LogRun | null {
  return groups.find((group) => group.key === key) ?? runs.find((run) => runGroupKey(run) === key) ?? null;
}
