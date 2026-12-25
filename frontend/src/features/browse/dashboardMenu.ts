import type { DashboardView } from '../../api/types';
import { t } from '../../i18n';
import { findDashboard, folderOf, folderPaths } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import type { MenuGroup, MenuItem } from './RowMenu';

export type DashboardLocks = Pick<DashboardView, 'lock' | 'delete_lock' | 'filters_locked'>;

interface DashboardActions {
  /** On the dashboard's own page, where its cards are. */
  arrange?: (() => void) | undefined;
  rename: () => void;
  move: () => void;
  remove: () => void;
  /** A copy only reads this one, so no lock holds it. */
  copy?: (() => void) | undefined;
  /** Why there is nowhere to move it, for a builder who builds in no other folder. */
  nowhere?: string | undefined;
}

function moveLock({ delete_lock, filters_locked }: DashboardLocks, nowhere: string | undefined): string | undefined {
  if (delete_lock !== null) {
    return t(`lock.move.${delete_lock}`);
  }
  // With alerts and schedules covered by delete_lock, only SQL on a database the role cannot use locks filters.
  return filters_locked ? t('lock.move.sql') : nowhere;
}

export function dashboardGroups(locks: DashboardLocks, run: DashboardActions): MenuGroup[] {
  const { lock, delete_lock } = locks;
  const held = lock === null ? undefined : t('lock.move.public_link');
  const arrange: MenuItem[] = run.arrange === undefined ? [] : [{ label: t('arrange.menu'), icon: 'grid', lockedBy: held, run: run.arrange }];
  const copy: MenuItem[] = run.copy === undefined ? [] : [{ label: t('browse.copy_dashboard'), icon: 'copy', run: run.copy }];
  return [
    [
      ...arrange,
      { label: t('browse.rename'), icon: 'edit', lockedBy: held, run: run.rename },
      { label: t('browse.move_to'), icon: 'folder', lockedBy: moveLock(locks, run.nowhere), run: run.move },
      ...copy,
    ],
    [{ label: t('action.move_to_trash'), icon: 'trash', danger: true, lockedBy: delete_lock === null ? undefined : t(`lock.delete.${delete_lock}`), run: run.remove }],
  ];
}

/** The sentence under "move" for a builder who builds nowhere else; an admin's folders are all open to them. */
export function useNowhereToMove(dashboardId: number, admin: boolean): string | undefined {
  const tree = useWorkspaceTree();
  if (admin || tree.data === undefined) {
    return undefined;
  }
  const own = findDashboard(tree.data.projects, dashboardId)?.path;
  const here = own === undefined ? null : folderOf(own).id;
  const elsewhere = folderPaths(tree.data.projects).some((path) => folderOf(path).can_build === true && folderOf(path).id !== here);
  return elsewhere ? undefined : t('build.no_other_folder');
}
