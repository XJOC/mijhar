import type { WorkspaceFolder } from '../../api/types';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import { findDashboard, findFolder, folderOf, projectOf, type FolderPath, type Placed } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { useEditing } from './editing';
import { MoveDialog, TOP, type Destination } from './MoveDialog';
import { useMoveDashboard, useMoveFolder } from './useBrowseActions';

const UNDO_SECONDS = 8;

/** The toast of a move, with the way back for a few seconds. */
function moved(name: string, destination: string, undo: () => void) {
  showToast(
    {
      text: t('browse.moved').replace('{name}', name).replace('{folder}', destination),
      action: { label: t('browse.undo'), run: undo },
    },
    UNDO_SECONDS,
  );
}

interface HostProps {
  projects: readonly WorkspaceFolder[];
}

function MoveDashboard({ projects, placed }: HostProps & { placed: Placed }) {
  const { edit } = useEditing();
  const move = useMoveDashboard();
  const { dashboard, path } = placed;
  const folder = folderOf(path);

  function note(chosen: Destination): string | null {
    const target = chosen === TOP ? null : findFolder(projects, chosen);
    if (target === null || projectOf(target).id === projectOf(path).id) {
      return null;
    }
    return t('browse.move_other_project').replace('{project}', projectOf(target).name);
  }

  function go(chosen: Destination) {
    if (chosen === TOP) {
      return;
    }
    const name = findFolder(projects, chosen)?.at(-1)?.name ?? '';
    const back = () => move.mutate({ id: dashboard.id, folderId: folder.id });
    move.mutate(
      { id: dashboard.id, folderId: chosen },
      {
        onSuccess: () => {
          edit({ kind: 'none' });
          moved(dashboard.title, name, back);
        },
      },
    );
  }

  return (
    <MoveDialog
      title={t('browse.move_title').replace('{name}', dashboard.title)}
      hint={t('browse.move_hint')}
      projects={projects}
      current={folder.id}
      // A builder moves a dashboard between folders they build in; an admin builds in every one.
      choosable={(target) => target.can_build === true}
      note={note}
      pending={move.isPending}
      error={move.error}
      onMove={go}
      onClose={() => edit({ kind: 'none' })}
    />
  );
}

function MoveFolder({ projects, path }: HostProps & { path: FolderPath }) {
  const { edit, admin } = useEditing();
  const move = useMoveFolder();
  const folder = folderOf(path);
  const parent = path.at(-2)?.id ?? null;

  function go(chosen: Destination) {
    const parentId = chosen === TOP ? null : chosen;
    const name = parentId === null ? t('browse.move_top') : (findFolder(projects, parentId)?.at(-1)?.name ?? '');
    const back = () => move.mutate({ id: folder.id, parentId: parent });
    move.mutate(
      { id: folder.id, parentId },
      {
        onSuccess: () => {
          edit({ kind: 'none' });
          moved(folder.name, name, back);
        },
      },
    );
  }

  return (
    <MoveDialog
      title={t('browse.move_folder_title').replace('{name}', folder.name)}
      hint={t('browse.move_folder_hint')}
      projects={projects}
      current={parent}
      without={folder.id}
      // Only the admin makes a project; a builder moves a folder between folders they build in.
      offerTop={admin}
      choosable={admin ? undefined : (target) => target.can_build === true}
      lockedText={t('build.folder_locked')}
      note={() => t('browse.move_folder_note')}
      pending={move.isPending}
      error={move.error}
      onMove={go}
      onClose={() => edit({ kind: 'none' })}
    />
  );
}

/**
 * Opens the move dialog when a page asks for it, and keeps the move itself, so
 * the toast's "تراجع" still has it after the dialog is gone. A move is
 * reversible, so it takes an undo and no confirmation.
 */
export function MoveHost() {
  const { editing } = useEditing();
  const tree = useWorkspaceTree();
  const projects = tree.data?.projects ?? [];
  if (editing.kind === 'move') {
    const placed = findDashboard(projects, editing.dashboardId);
    return placed === null ? null : <MoveDashboard key={placed.dashboard.id} projects={projects} placed={placed} />;
  }
  if (editing.kind === 'move-folder') {
    const path = findFolder(projects, editing.folderId);
    return path === null ? null : <MoveFolder key={editing.folderId} projects={projects} path={path} />;
  }
  return null;
}
