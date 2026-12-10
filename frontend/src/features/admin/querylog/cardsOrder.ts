import type { LogGroup } from '../../../api/queryLog';

// The two groups of the card list, and the order inside them. With no sort, the server's own order stands.

export interface CardSort {
  by: 'runs' | 'duration';
  ascending: boolean;
}

/** A header sorts descending, then ascending, then gives the order back. */
export function nextSort(sort: CardSort | null, by: CardSort['by']): CardSort | null {
  if (sort?.by !== by) {
    return { by, ascending: false };
  }
  return sort.ascending ? null : { by, ascending: true };
}

const figure = (group: LogGroup, by: CardSort['by']) => (by === 'runs' ? group.runs : (group.avg_ok_ms ?? -1));

/** The groups the status filter keeps: those that need attention, then the rest. */
export function splitGroups(groups: readonly LogGroup[], sort: CardSort | null): { attention: LogGroup[]; others: LogGroup[] } {
  const kept = groups.filter((group) => group.matches_status);
  if (sort !== null) {
    const direction = sort.ascending ? 1 : -1;
    kept.sort((a, b) => direction * (figure(a, sort.by) - figure(b, sort.by)));
  }
  return { attention: kept.filter((group) => group.state !== null), others: kept.filter((group) => group.state === null) };
}
