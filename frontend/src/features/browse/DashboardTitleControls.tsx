import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';

import type { DashboardView } from '../../api/types';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { findDashboard } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { dashboardGroups, useNowhereToMove, type DashboardLocks } from './dashboardMenu';
import { EditingScope } from './EditingScope';
import { useEditing, type FolderPageState } from './editing';
import { RowMenu } from './RowMenu';
import { StarButton } from './StarButton';

/** The favourite star beside the title; it waits for the tree, which carries the flag. */
export function DashboardStar({ dashboard }: { dashboard: Pick<DashboardView, 'id' | 'title'> }) {
  const tree = useWorkspaceTree();
  const found = tree.data === undefined ? null : findDashboard(tree.data.projects, dashboard.id);
  if (found === null) {
    return null;
  }
  return <StarButton id={dashboard.id} title={dashboard.title} favorite={found.dashboard.favorite} />;
}

interface DashboardMenuProps {
  dashboard: Pick<DashboardView, 'id' | 'title' | 'folder_id'> & DashboardLocks;
  /** The dashboard screen's own items, above the rest. */
  leading?: ((close: () => void) => ReactNode) | undefined;
  /** Opens arrange mode, where the row has no button for it. */
  onArrange: (() => void) | undefined;
}

function Menu({ dashboard, leading, onArrange }: DashboardMenuProps) {
  const { edit } = useEditing();
  const navigate = useNavigate();
  const nowhere = useNowhereToMove(dashboard.id, useMe().data?.role === 'admin');
  const onFolderPage = (state: FolderPageState) => void navigate(`/folders/${String(dashboard.folder_id)}`, { state });
  const groups = dashboardGroups(dashboard, {
    arrange: onArrange,
    rename: () => onFolderPage({ renameDashboard: dashboard.id }),
    move: () => edit({ kind: 'move', dashboardId: dashboard.id }),
    copy: () => edit({ kind: 'copy', dashboardId: dashboard.id }),
    // Deleting is irreversible, so it confirms on the folder page, under the tile it removes.
    remove: () => onFolderPage({ confirmDashboard: dashboard.id }),
    nowhere,
  });
  // One step above the tab strip, which comes after the title row and would otherwise paint over the open menu.
  return <RowMenu label={t('browse.actions_of').replace('{name}', dashboard.title)} groups={groups} className="z-11 [&>button]:size-control" leading={leading} />;
}

/** "…" at the end of the title row, for whoever builds there: what is used monthly or less. */
export function DashboardMenu(props: DashboardMenuProps) {
  return (
    <EditingScope>
      <Menu {...props} />
    </EditingScope>
  );
}
