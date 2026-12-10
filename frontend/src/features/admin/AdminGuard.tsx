import { Navigate, Outlet } from 'react-router';

import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { buildsSomewhere } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { AdminPage } from './AdminPage';

/** Why an editor page is closed: they do not build where it would change something. */
export function NotBuilder() {
  return (
    <AdminPage title={t('admin.forbidden_title')}>
      <p className="text-muted">{t('build.forbidden')}</p>
    </AdminPage>
  );
}

/**
 * The editor routes sit behind this as well as behind the server's own check, so someone who types an edit address
 * and builds nowhere sees why the page is closed instead of a screen of failed requests. Each page then asks its
 * own dashboard's `can_build`. It runs inside AuthGuard, where the user is loaded.
 */
export function BuildGuard() {
  const admin = useMe().data?.role === 'admin';
  // The tree is the one the sidebar loads; an admin needs no answer from it.
  const tree = useWorkspaceTree();
  if (admin) {
    return <Outlet />;
  }
  if (tree.isPending) {
    return <Skeleton lines={8} />;
  }
  if (tree.isError) {
    return <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />;
  }
  return buildsSomewhere(tree.data.projects) ? <Outlet /> : <NotBuilder />;
}

/** Settings are for admins: a viewer who types a /settings address lands on the home page. */
export function SettingsGuard() {
  const me = useMe();
  return me.data?.role === 'admin' ? <Outlet /> : <Navigate to="/" replace />;
}
