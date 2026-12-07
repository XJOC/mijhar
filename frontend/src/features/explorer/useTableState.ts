import { useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { readTableState, writeTableState, type TableState } from './tableState';

/** The table state from the URL, and a setter that adds a history entry so the browser's back button undoes it. */
export function useTableState(columns: ReadonlySet<string>) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const state = useMemo(() => readTableState(params, columns), [params, columns]);

  function update(next: TableState) {
    // The history state carries the relation trail; paging within a table keeps it.
    setParams(writeTableState(next), { state: location.state as unknown });
  }

  return { state, update };
}
