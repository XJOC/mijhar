import { apiGet, apiSend } from '../../api/client';
import { questionKeys } from '../../api/questions';
import type { Dashboard, Folder, FolderFields } from '../../api/types';
import { adminKeys, useAdminMutation } from '../admin/adminQueries';
import { peekDashboard } from '../dashboards/useDashboard';
import { toDashboardUpdate, toNewDashboard } from '../admin/dashboards/dashboardInput';
import { reorderFolder, toMovedFolder, toNewFolder, type FolderMove } from '../admin/projects/folderInput';
import { ITEM_VIEWS } from '../trash/itemViews';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';

// Every change here reloads the tree, which is the one list the pages and the column draw.
const TREE = [WORKSPACE_TREE_KEY] as const;
// A dashboard that was renamed or moved may be open or cached under `['dashboards', id]`, and is named on
// the pages of its questions.
const TREE_AND_BOARDS = [WORKSPACE_TREE_KEY, ['dashboards'], questionKeys.all] as const;

/** The tree does not carry the folders' order numbers, so a change reads them first. */
async function folderRows(): Promise<Folder[]> {
  return apiGet<Folder[]>('/admin/folders');
}

async function savedFolder(id: number): Promise<{ folder: Folder; all: Folder[] }> {
  const all = await folderRows();
  const folder = all.find((item) => item.id === id) ?? { id, parent_id: null, name: '', sort_order: 0 };
  return { folder, all };
}

function putFolder(id: number, body: FolderFields): Promise<Folder | null> {
  return apiSend<Folder>('PUT', `/admin/folders/${String(id)}`, body);
}

/** A new project (`parentId` null) or a folder in one, after its last sibling. */
export function useCreateFolder() {
  return useAdminMutation(async ({ parentId, name }: { parentId: number | null; name: string }) => {
    return apiSend<Folder>('POST', '/admin/folders', toNewFolder(parentId, name, await folderRows()));
  }, TREE);
}

/** PUT replaces the parent and the order too, so the saved ones are read and sent back. */
export function useRenameFolder() {
  return useAdminMutation(async ({ id, name }: { id: number; name: string }) => {
    const { folder } = await savedFolder(id);
    return putFolder(id, { parent_id: folder.parent_id, name: name.trim(), sort_order: folder.sort_order });
  }, TREE);
}

/** Moves a folder, and what is in it, under another one or to the top. */
export function useMoveFolder() {
  return useAdminMutation(async ({ id, parentId }: { id: number; parentId: number | null }) => {
    const { folder, all } = await savedFolder(id);
    return putFolder(id, toMovedFolder(folder, parentId, all));
  }, TREE);
}

/** Moves a folder one place among its siblings by renumbering those that change; each is its own PUT. */
export function useReorderFolder() {
  return useAdminMutation(async ({ id, move }: { id: number; move: FolderMove }) => {
    for (const { id: folderId, ...body } of reorderFolder(await folderRows(), id, move)) {
      await putFolder(folderId, body);
    }
  }, TREE);
}

/** A folder that still holds folders or dashboards answers 409 `not_empty`; the screen says move them first. */
export function useDeleteFolder(before: () => void) {
  // A role that granted it has one grant fewer.
  return useAdminMutation((id: number) => apiSend<never>('DELETE', `/admin/folders/${String(id)}`), [...TREE, adminKeys.roles], before);
}

/** Opens empty; its cards are added from the editor. */
export function useCreateDashboard() {
  return useAdminMutation(
    ({ folderId, title }: { folderId: number; title: string }) =>
      apiSend<Dashboard>('POST', '/admin/dashboards', toNewDashboard(folderId, { title, description: '' })),
    [WORKSPACE_TREE_KEY],
  );
}

/** PUT replaces the filters and the description too, so the dashboard is read fresh and sent back with the change. */
async function putDashboard(id: number, change: { title?: string; folderId?: number }): Promise<Dashboard | null> {
  const current = await peekDashboard(id);
  const body = toDashboardUpdate(current, { title: change.title ?? current.title, description: current.description });
  return apiSend<Dashboard>('PUT', `/admin/dashboards/${String(id)}`, change.folderId === undefined ? body : { ...body, folder_id: change.folderId });
}

export function useRenameDashboard() {
  return useAdminMutation(
    ({ id, title }: { id: number; title: string }) => putDashboard(id, { title }),
    TREE_AND_BOARDS,
  );
}

/** Moving to a folder of another project is allowed; who sees it follows the folder. */
export function useMoveDashboard() {
  return useAdminMutation(({ id, folderId }: { id: number; folderId: number }) => putDashboard(id, { folderId }), TREE_AND_BOARDS);
}

/** `before` runs ahead of the reload, which drops the deleted item's screen along with any callback passed to `mutate`. */
export function useTrashDashboard(before: () => void) {
  return useAdminMutation(
    // The server moves it to the trash.
    (id: number) => apiSend<never>('DELETE', `/admin/dashboards/${String(id)}`),
    ITEM_VIEWS,
    before,
  );
}
