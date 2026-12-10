import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';

import type { DashboardView } from '../../api/types';
import { t } from '../../i18n';
import { findDashboard } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { EditingScope } from './EditingScope';
import { useEditing } from './editing';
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
  dashboard: Pick<DashboardView, 'id' | 'title' | 'folder_id'>;
  /** The dashboard screen's own items, above "move" and "delete". */
  leading?: (close: () => void) => ReactNode;
}

function Menu({ dashboard, leading }: DashboardMenuProps) {
  const { edit } = useEditing();
  const navigate = useNavigate();
  const groups = [
    [{ label: t('browse.move_to'), icon: 'folder' as const, run: () => edit({ kind: 'move', dashboardId: dashboard.id }) }],
    [
      {
        label: t('browse.delete_dashboard'),
        danger: true,
        // Deleting is irreversible, so it confirms on the folder page, under the tile it removes.
        run: () => void navigate(`/folders/${String(dashboard.folder_id)}`, { state: { confirmDashboard: dashboard.id } }),
      },
    ],
  ];
  // One step above the tab strip, which comes after the title row and would otherwise paint over the open menu.
  return <RowMenu label={t('browse.actions_of').replace('{name}', dashboard.title)} groups={groups} className="z-11 [&>button]:size-8" leading={leading} />;
}

/** "…" at the end of the title row, for admins: what is used monthly or less. */
export function DashboardMenu(props: DashboardMenuProps) {
  return (
    <EditingScope>
      <Menu {...props} />
    </EditingScope>
  );
}
