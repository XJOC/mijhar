import { useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { useMe } from '../auth/useMe';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { readTableState, writeTableState, type TableState } from './tableState';
import { popTrail, pushTrail, readTrail } from './trail';

export function useTableState(columns: ReadonlySet<string>, projectId: number) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const me = useMe();
  const tree = useWorkspaceTree();
  const database = tree.data?.databases.find((item) => item.id === projectId);
  // The server binds the revision to the session as well as the effective grants.
  const revision = me.data?.access_revision;
  const full = database?.is_active && (database.field_scope === undefined || database.field_scope === 'all');
  const scope = me.isSuccess && tree.isSuccess && revision && full ? { revision, projectId } : null;
  const trail = readTrail(location.state, scope);
  const state = useMemo(() => readTableState(params, columns), [params, columns]);

  if (trail === null) return me.isPending || tree.isPending ? undefined : null;
  const back = scope && popTrail(trail, scope);
  const goBack = back === null ? null : () => void navigate(back.to, { state: back.state });
  const jumpState = scope && pushTrail(trail, location.pathname + location.search, scope);

  function update(next: TableState) {
    // Rebuild only the accepted trail; unrelated history fields never follow a page change.
    const history = scope && back && { ...scope, explorerTrail: trail };
    setParams(writeTableState(next), { state: history });
  }

  return { state, update, jumpState, goBack };
}
