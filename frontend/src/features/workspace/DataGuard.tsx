import { Navigate, Outlet } from 'react-router';

import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { browsableProjects } from './browsable';
import { useWorkspaceTree } from './useWorkspaceTree';

/**
 * A person who may browse no tables has no data section, so its pages send
 * them home instead of showing a screen of refused requests. It reads the
 * tree the layout already asked for.
 */
export function DataGuard() {
  const tree = useWorkspaceTree();
  if (tree.isPending) {
    return <Skeleton lines={6} />;
  }
  if (tree.isError) {
    return <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />;
  }
  return browsableProjects(tree.data).length === 0 ? <Navigate to="/" replace /> : <Outlet />;
}
