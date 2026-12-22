import { Link, Navigate, Outlet } from 'react-router';

import { buttonClass } from '../../components/Button';
import { ErrorState, RECOVERY_ACTION } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { buildsSomewhere } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';

/** Why an editor page is closed: they do not build where it would change something. */
export function NotBuilder() {
  return (
    // The editors have no page padding of their own, so this brings it, and the way out.
    <section className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-16 text-center max-phone:px-3.5 max-phone:py-10">
      <h1 className="text-headline font-semibold">{t('admin.forbidden_title')}</h1>
      <p className="text-control text-pretty text-muted">{t('build.forbidden')}</p>
      <Link to="/" className={`${buttonClass()} ${RECOVERY_ACTION} no-underline`}>
        {t('build.back_home')}
      </Link>
    </section>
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
