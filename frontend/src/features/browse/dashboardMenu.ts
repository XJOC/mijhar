import type { DashboardView } from '../../api/types';
import { t } from '../../i18n';
import { findDashboard, folderOf, folderPaths } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import type { MenuGroup, MenuItem } from './RowMenu';

/** What the server says holds a builder on one dashboard; both are null for an admin. */
export type DashboardLocks = Pick<DashboardView, 'lock' | 'delete_lock'>;

interface DashboardActions {
  /** On the dashboard's own page, where its cards are. */
  arrange?: (() => void) | undefined;
  rename: () => void;
  move: () => void;
  remove: () => void;
  /** Why there is nowhere to move it, for a builder who builds in no other folder. */
  nowhere?: string | undefined;
}

/**
 * The "…" of a dashboard. A public link holds everything on it; an alert or a scheduled report holds moving and
 * deleting, and each held item says which it is.
 */
export function dashboardGroups({ lock, delete_lock }: DashboardLocks, run: DashboardActions): MenuGroup[] {
  const held = lock === null ? undefined : t('lock.move.public_link');
  const arrange: MenuItem[] = run.arrange === undefined ? [] : [{ label: t('arrange.menu'), icon: 'grid', lockedBy: held, run: run.arrange }];
  return [
    [
      ...arrange,
      { label: t('browse.rename'), icon: 'edit', lockedBy: held, run: run.rename },
      { label: t('browse.move_to'), icon: 'folder', lockedBy: delete_lock === null ? run.nowhere : t(`lock.move.${delete_lock}`), run: run.move },
    ],
    [{ label: t('browse.delete_dashboard'), danger: true, lockedBy: delete_lock === null ? undefined : t(`lock.delete.${delete_lock}`), run: run.remove }],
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
