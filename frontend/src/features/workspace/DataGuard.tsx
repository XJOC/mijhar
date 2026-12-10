import { Navigate, Outlet } from 'react-router';

import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { useMe } from '../auth/useMe';
import { seesDatabases } from './treeModel';
import { useWorkspaceTree } from './useWorkspaceTree';

/**
 * A person who may browse no tables has no way to a database, so a database's
 * and a table's pages send them home instead of showing a screen of refused
 * requests. It reads the tree the layout already asked for.
 */
export function DataGuard() {
  const tree = useWorkspaceTree();
  const admin = useMe().data?.role === 'admin';
  if (tree.isPending) {
    return <Skeleton lines={6} />;
  }
  if (tree.isError) {
    return <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />;
  }
  return seesDatabases(tree.data.databases, admin) ? <Outlet /> : <Navigate to="/" replace />;
}
