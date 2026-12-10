import { useMemo } from 'react';

import type { LogCard } from '../../../api/queryLog';
import { allDashboards, pathName } from '../../workspace/treeModel';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';

/** "المتجر › المبيعات › مبيعات الشهر": where a card lives, its folders from the tree and then its dashboard. */
export function useCardPath(): (card: LogCard) => string {
  const tree = useWorkspaceTree();
  const places = useMemo(() => new Map(allDashboards(tree.data?.projects ?? []).map((place) => [place.dashboard.id, place])), [tree.data]);
  return (card) => {
    const place = places.get(card.dashboard_id);
    // Until the tree is in, the folder the card itself names stands for the way down.
    return place === undefined ? `${card.folder_name} › ${card.dashboard_title}` : `${pathName(place.path)} › ${place.dashboard.title}`;
  };
}
