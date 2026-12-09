import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import { findDashboard } from '../workspace/currentProject';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { useEditing } from './editing';
import { MoveDialog } from './MoveDialog';
import { useMoveDashboard } from './useBrowseActions';

const UNDO_SECONDS = 8;

/**
 * Opens the move dialog when a page asks for it, and keeps the move itself, so the
 * toast's "تراجع" still has it after the dialog is gone. A move is reversible, so
 * it takes an undo and no confirmation.
 */
export function MoveHost() {
  const { editing, edit } = useEditing();
  const tree = useWorkspaceTree();
  const move = useMoveDashboard();
  const projects = tree.data?.projects ?? [];
  const placed = editing.kind === 'move' ? findDashboard(projects, editing.dashboardId) : null;
  if (editing.kind !== 'move' || placed === null) {
    return null;
  }
  const { dashboard, folder, project } = placed;
  const close = () => edit({ kind: 'none' });

  function go(folderId: number) {
    const destination = projects.flatMap((item) => item.folders).find((item) => item.id === folderId);
    move.mutate(
      { id: dashboard.id, folderId },
      {
        onSuccess: () => {
          close();
          showToast(
            {
              text: t('browse.moved').replace('{name}', dashboard.title).replace('{folder}', destination?.name ?? ''),
              action: { label: t('browse.undo'), run: () => move.mutate({ id: dashboard.id, folderId: folder.id }) },
            },
            UNDO_SECONDS,
          );
        },
      },
    );
  }

  return <MoveDialog placed={{ dashboard, folder, project }} projects={projects} pending={move.isPending} error={move.error} onMove={go} onClose={close} />;
}
