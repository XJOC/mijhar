import { Navigate } from 'react-router';

import { Skeleton } from '../../../components/Skeleton';
import { useRecent } from '../../browse/useFavorite';
import { useWorkspaceTree } from '../useWorkspaceTree';
import { entryDatabase } from './dataModel';

/**
 * `/data`: there is no page of databases, since the sidebar lists them, so it
 * opens one. A failed recent list only costs the choice of the last one.
 */
export function DataEntry() {
  const tree = useWorkspaceTree();
  const recent = useRecent();
  if (tree.isPending || recent.isPending) {
    return <Skeleton lines={6} />;
  }
  const id = entryDatabase(tree.data?.databases ?? [], recent.data);
  return <Navigate to={id === null ? '/' : `/data/${String(id)}`} replace />;
}
