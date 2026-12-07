import { apiSend } from '../../../api/client';
import type { Folder, FolderGrant, NewFolderGrant } from '../../../api/types';
import { Checkbox, RequestError } from '../../../components/form';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation, useFolders } from '../adminQueries';

interface FolderGrantsProps {
  userId: number;
  projectId: number;
  /** The folders of this project the user already holds. */
  folderIds: Set<number>;
}

/** Shown only while "all folders" is off: then these rows are what the user sees. */
export function FolderGrants({ userId, projectId, folderIds }: FolderGrantsProps) {
  const folders = useFolders(projectId);
  return (
    <fieldset className="flex flex-col gap-2 rounded-sm border border-seam p-3">
      <legend className="px-1 text-control font-medium">{t('permissions.folders')}</legend>
      <QueryView
        query={folders}
        empty={{ when: (data) => data.length === 0, message: t('folders.empty') }}
        loading={<Skeleton lines={2} />}
      >
        {(data) =>
          data.map((folder) => (
            <FolderGrantToggle key={folder.id} userId={userId} folder={folder} granted={folderIds.has(folder.id)} />
          ))
        }
      </QueryView>
    </fieldset>
  );
}

interface FolderGrantToggleProps {
  userId: number;
  folder: Folder;
  granted: boolean;
}

function FolderGrantToggle({ userId, folder, granted }: FolderGrantToggleProps) {
  const toggle = useAdminMutation(
    (grant: boolean) =>
      grant
        ? apiSend<FolderGrant>('POST', '/admin/permissions/folders', { user_id: userId, folder_id: folder.id } satisfies NewFolderGrant)
        : apiSend<never>('DELETE', `/admin/permissions/folders/${String(userId)}/${String(folder.id)}`),
    [adminKeys.permissions(userId)],
  );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Checkbox label={folder.name} checked={granted} disabled={toggle.isPending} onChange={(checked) => toggle.mutate(checked)} />
      <RequestError error={toggle.error} />
    </div>
  );
}
