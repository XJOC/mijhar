import { useQuery } from '@tanstack/react-query';

import { errorMessage } from '../../api/errors';
import type { WorkspaceDashboard } from '../../api/types';
import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { peekDashboard, peekQueryKey } from '../dashboards/useDashboard';
import { dashboardGroups, useNowhereToMove } from './dashboardMenu';
import { useEditing } from './editing';
import { MenuGroups, RowMenu } from './RowMenu';

type Actions = Parameters<typeof dashboardGroups>[1];

/**
 * The tree carries no locks, so for someone who is not an admin they are read when the menu opens, before any item
 * can be used, and read again at the next opening.
 */
function AskedGroups({ dashboardId, actions, close }: { dashboardId: number; actions: Actions; close: () => void }) {
  const locks = useQuery({ queryKey: peekQueryKey(dashboardId), queryFn: ({ signal }) => peekDashboard(dashboardId, signal), staleTime: 0 });
  if (locks.isPending) {
    return (
      <div role="status" aria-label={t('state.loading')} className="flex w-48 flex-col gap-3 px-2.5 py-2.5 max-phone:w-full">
        <SkeletonBar className="w-2/3" />
        <SkeletonBar className="w-1/2" />
        <SkeletonBar className="w-3/5" />
      </div>
    );
  }
  if (locks.isError) {
    return (
      <div role="alert" className="flex max-w-60 flex-col items-start gap-1 px-2.5 py-2 text-label text-ink-2">
        <p>{errorMessage(locks.error)}</p>
        <button type="button" onClick={() => void locks.refetch()} className="text-accent-text underline">
          {t('action.retry')}
        </button>
      </div>
    );
  }
  return <MenuGroups groups={dashboardGroups(locks.data, actions)} close={close} />;
}

/** The "…" of a dashboard's tile: rename, move and delete. */
export function TileMenu({ dashboard }: { dashboard: WorkspaceDashboard }) {
  const { edit, admin } = useEditing();
  const nowhere = useNowhereToMove(dashboard.id, admin);
  const actions: Actions = {
    rename: () => edit({ kind: 'rename-dashboard', dashboardId: dashboard.id }),
    move: () => edit({ kind: 'move', dashboardId: dashboard.id }),
    copy: () => edit({ kind: 'copy', dashboardId: dashboard.id }),
    remove: () => edit({ kind: 'confirm-dashboard', dashboardId: dashboard.id }),
    nowhere,
  };
  // Nothing locks an admin, so their menu asks for nothing.
  const groups = admin
    ? dashboardGroups({ lock: null, delete_lock: null, filters_locked: false }, actions)
    : (close: () => void) => <AskedGroups dashboardId={dashboard.id} actions={actions} close={close} />;
  return <RowMenu label={t('browse.actions_of').replace('{name}', dashboard.title)} groups={groups} />;
}
