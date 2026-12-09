import { useMemo } from 'react';

import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { dashboardsOf, type DashboardPlace } from '../alerts/cardIndex';

/** Where each dashboard sits, from the tree the sidebar already holds: no request per dashboard. */
export function usePlaces(): ReadonlyMap<number, DashboardPlace> {
  const tree = useWorkspaceTree();
  return useMemo(() => new Map((tree.data === undefined ? [] : dashboardsOf(tree.data)).map((place) => [place.dashboard.id, place])), [tree.data]);
}
