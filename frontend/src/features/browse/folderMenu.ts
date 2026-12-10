import { errorMessage } from '../../api/errors';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import type { FolderMove } from '../admin/projects/folderInput';
import { useEditing } from './editing';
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

/**
 * The "…" of a folder, on its section and on its own page: what is added in it, then what happens to it. Someone
 * who builds in it and is not an admin has only a new dashboard to add; the folder itself is not theirs.
 */
export function useFolderMenu(folderId: number, place: FolderPlace, adding: boolean): MenuGroup[] {
  const { edit, admin } = useEditing();
  const reorder = useReorderFolder();
  const shift = (move: FolderMove) =>
    reorder.mutate({ id: folderId, move }, { onError: (error) => showToast({ text: errorMessage(error) }) });
  const newDashboard = { label: t('browse.new_dashboard_here'), icon: 'plus' as const, run: () => edit({ kind: 'new-dashboard', folderId }) };
  if (!admin) {
    return adding ? [[newDashboard]] : [];
  }
  const add: MenuGroup = [newDashboard, { label: t('browse.new_folder_here'), icon: 'folder', run: () => edit({ kind: 'new-folder', parentId: folderId }) }];
  return [
    ...(adding ? [add] : []),
    [
      { label: t('browse.rename'), icon: 'edit', run: () => edit({ kind: 'rename-folder', folderId }) },
      { label: t('browse.move_to'), icon: 'folder', run: () => edit({ kind: 'move-folder', folderId }) },
    ],
    [
      { label: t('browse.move_up'), disabled: place.first, run: () => shift('up') },
      { label: t('browse.move_down'), disabled: place.last, run: () => shift('down') },
    ],
    [{ label: t('browse.delete_folder'), danger: true, run: () => edit({ kind: 'confirm-folder', folderId }) }],
  ];
}
