import { useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { readTableState, writeTableState, type TableState } from './tableState';
import { popTrail, pushTrail, readTrail, type TrailState } from './trail';

/**
 * The table state from the URL, a setter that adds a history entry so the
 * browser's back button undoes it, and the trail of tables reached by
 * following relations.
 */
export function useTableState(columns: ReadonlySet<string>) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const state = useMemo(() => readTableState(params, columns), [params, columns]);
  const trail = readTrail(location.state);
  const back = popTrail(trail);

  function update(next: TableState) {
    // Paging or sorting within a table keeps the trail that led to it.
    setParams(writeTableState(next), { state: location.state as unknown });
  }

  /** The history state for a link that leaves this table by a relation. */
  function jumpState(): TrailState {
    return pushTrail(trail, location.pathname + location.search);
  }

  const goBack = back === null ? null : () => void navigate(back.to, { state: back.state });

  return { state, update, jumpState, goBack };
}
