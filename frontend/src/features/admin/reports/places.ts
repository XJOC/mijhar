import { useMemo } from 'react';

import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { placesByDashboard, type DashboardPlace } from '../alerts/cardIndex';

/** Where each dashboard sits, from the tree the sidebar already holds: no request per dashboard. */
export function usePlaces(): ReadonlyMap<number, DashboardPlace> {
  const tree = useWorkspaceTree();
  return useMemo(() => placesByDashboard(tree.data), [tree.data]);
}
