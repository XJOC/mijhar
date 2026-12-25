import { errorMessage } from '../../api/errors';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import type { FolderMove } from '../admin/projects/folderInput';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { useEditing } from './editing';
import { hasFolderDestination } from './moveModel';
import type { MenuGroup } from './RowMenu';
import { useReorderFolder } from './useBrowseActions';

/** Whether the folder is the first or the last of its siblings, which decides what "move" offers. */
export interface FolderPlace {
  first: boolean;
  last: boolean;
}

export function placeAmong(siblings: readonly { id: number }[], id: number): FolderPlace {
  return { first: siblings[0]?.id === id, last: siblings[siblings.length - 1]?.id === id };
}

interface FolderMenuState {
  /** Whether the menu offers what is added in the folder; its own page has buttons for that. */
  adding: boolean;
  /** Theirs to rename, order, move and delete: the admin, or who builds above it. */
  managed: boolean;
  place: FolderPlace;
  /** Why there is nowhere to move it, for a builder with no other folder. */
  nowhere?: string | undefined;
}

type FolderActions = Record<'newDashboard' | 'newFolder' | 'rename' | 'move' | 'up' | 'down' | 'remove', () => void>;

/** The "…" of a folder, on its section and on its own page: what is added in it, then what happens to it. */
export function folderMenuGroups({ adding, managed, place, nowhere }: FolderMenuState, run: FolderActions): MenuGroup[] {
  const add: MenuGroup = [
    { label: t('browse.new_dashboard_here'), icon: 'plus', run: run.newDashboard },
    { label: t('browse.new_folder_here'), icon: 'folder', run: run.newFolder },
  ];
  const manage: MenuGroup[] = [
    [
      { label: t('browse.rename'), icon: 'edit', run: run.rename },
      { label: t('browse.move_to'), icon: 'folder', lockedBy: nowhere, run: run.move },
    ],
    [
      { label: t('browse.move_up'), icon: 'arrowUp', disabled: place.first, run: run.up },
      { label: t('browse.move_down'), icon: 'arrowDown', disabled: place.last, run: run.down },
    ],
    [{ label: t('browse.delete_folder'), icon: 'trash', danger: true, run: run.remove }],
  ];
  return [...(adding ? [add] : []), ...(managed ? manage : [])];
}

export function useFolderMenu(folderId: number, state: Omit<FolderMenuState, 'nowhere'>): MenuGroup[] {
  const { edit, admin } = useEditing();
  const reorder = useReorderFolder();
  const projects = useWorkspaceTree().data?.projects ?? [];
  const shift = (move: FolderMove) =>
    reorder.mutate({ id: folderId, move }, { onError: (error) => showToast({ text: errorMessage(error) }) });
  // The admin may always make it a project of its own.
  const nowhere = admin || hasFolderDestination(projects, folderId) ? undefined : t('build.no_other_folder');
  return folderMenuGroups(
    { ...state, nowhere },
    {
      newDashboard: () => edit({ kind: 'new-dashboard', folderId }),
      newFolder: () => edit({ kind: 'new-folder', parentId: folderId }),
      rename: () => edit({ kind: 'rename-folder', folderId }),
      move: () => edit({ kind: 'move-folder', folderId }),
      up: () => shift('up'),
      down: () => shift('down'),
      remove: () => edit({ kind: 'confirm-folder', folderId }),
    },
  );
}
