import { useState } from 'react';

export const PAGE_SIZE = 50;

/**
 * Where the run list stands. A cursor belongs to its order and its filters, so a change of either starts again at
 * the first page; the cursors behind are kept to walk back.
 */
export function usePaging(filtersKey: string) {
  const [state, setState] = useState<{ key: string; byDuration: boolean; cursors: readonly string[] }>({ key: filtersKey, byDuration: false, cursors: [] });
  const cursors = state.key === filtersKey ? state.cursors : [];
  const { byDuration } = state;
  const move = (next: { byDuration?: boolean; cursors: readonly string[] }) => setState({ key: filtersKey, byDuration, ...next });
  return {
    byDuration,
    page: cursors.length,
    cursor: cursors.at(-1),
    older: (next: string) => move({ cursors: [...cursors, next] }),
    newer: () => move({ cursors: cursors.slice(0, -1) }),
    toggleDuration: () => move({ byDuration: !byDuration, cursors: [] }),
  };
}

export type Paging = ReturnType<typeof usePaging>;
