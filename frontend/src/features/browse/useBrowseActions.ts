import { apiGet, apiSend } from '../../api/client';
import type { Dashboard, Folder, FolderUpdate } from '../../api/types';
import { adminKeys, useAdminMutation } from '../admin/adminQueries';
import { peekDashboard } from '../dashboards/useDashboard';
import { toDashboardUpdate, toNewDashboard } from '../admin/dashboards/dashboardInput';
import { moveFolder, toNewFolder, type FolderMove } from '../admin/projects/folderInput';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';

// Every change here reloads the tree, which is the one list the maps and the column draw.
const TREE = [WORKSPACE_TREE_KEY, adminKeys.allFolders] as const;
// A dashboard that was renamed, moved or deleted may be open or cached under `['dashboards', id]`.
const TREE_AND_BOARDS = [WORKSPACE_TREE_KEY, ['dashboards']] as const;

async function folderRows(projectId: number): Promise<Folder[]> {
  return apiGet<Folder[]>(`/admin/folders?project_id=${String(projectId)}`);
}

/** A new folder goes after the last one, whose number the tree does not carry. */
export function useCreateFolder() {
  return useAdminMutation(async ({ projectId, name }: { projectId: number; name: string }) => {
    const body = toNewFolder(projectId, name, await folderRows(projectId));
    return apiSend<Folder>('POST', '/admin/folders', body);
  }, TREE);
}

/** PUT replaces the folder's order too, so the saved one is read and sent back. */
export function useRenameFolder() {
  return useAdminMutation(async ({ projectId, id, name }: { projectId: number; id: number; name: string }) => {
    const saved = (await folderRows(projectId)).find((folder) => folder.id === id);
    const body: FolderUpdate = { name: name.trim(), sort_order: saved?.sort_order ?? 0 };
    return apiSend<Folder>('PUT', `/admin/folders/${String(id)}`, body);
  }, TREE);
}

/** Moves a folder one place by renumbering the folders that change; each is its own PUT, which replaces the name too. */
export function useMoveFolder() {
  return useAdminMutation(async ({ projectId, id, move }: { projectId: number; id: number; move: FolderMove }) => {
    for (const { id: folderId, ...body } of moveFolder(await folderRows(projectId), id, move)) {
      await apiSend<Folder>('PUT', `/admin/folders/${String(folderId)}`, body);
    }
  }, TREE);
}

/** A folder that still holds dashboards answers 409 `not_empty`; the screen says move them first. */
export function useDeleteFolder(before: () => void) {
  return useAdminMutation((id: number) => apiSend<never>('DELETE', `/admin/folders/${String(id)}`), TREE, before);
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

/** Moving to another project is allowed; permissions follow the folder. */
export function useMoveDashboard() {
  return useAdminMutation(({ id, folderId }: { id: number; folderId: number }) => putDashboard(id, { folderId }), TREE_AND_BOARDS);
}

/** `before` runs ahead of the reload, which drops the deleted item's screen along with any callback passed to `mutate`. */
export function useDeleteDashboard(before: () => void) {
  return useAdminMutation(
    (id: number) => apiSend<never>('DELETE', `/admin/dashboards/${String(id)}`),
    TREE_AND_BOARDS,
    before,
  );
}
