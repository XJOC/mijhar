import { findDashboard, folderOf } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { useEditing } from './editing';
import { LazyCopyDashboard } from './lazyCopy';

/** Opens the copy dialog for the dashboard a menu picked, on the folder page's tiles and on the dashboard itself. */
export function CopyHost() {
  const { editing, edit } = useEditing();
  const projects = useWorkspaceTree().data?.projects ?? [];
  const placed = editing.kind === 'copy' ? findDashboard(projects, editing.dashboardId) : null;
  if (placed === null) return null;
  const { dashboard, path } = placed;
  return <LazyCopyDashboard key={dashboard.id} dashboard={{ id: dashboard.id, title: dashboard.title, folderId: folderOf(path).id }} onClose={() => edit({ kind: 'none' })} />;
}
