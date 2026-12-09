import { apiSend } from '../../../api/client';
import type { FolderGrant, WorkspaceFolder } from '../../../api/types';
import { Checkbox, RequestError } from '../../../components/form';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';

interface BranchProps {
  userId: number;
  folder: WorkspaceFolder;
  granted: ReadonlySet<number>;
  /** The granted folder above this one, which covers it; null with none. */
  coveredBy: WorkspaceFolder | null;
}

/**
 * One folder's box. A folder under a granted one is checked and cannot be
 * changed here: the grant above covers it, and says so.
 */
function Branch({ userId, folder, granted, coveredBy }: BranchProps) {
  const own = granted.has(folder.id);
  const toggle = useAdminMutation(
    (grant: boolean) =>
      grant
        ? apiSend<FolderGrant>('POST', '/admin/permissions/folders', { user_id: userId, folder_id: folder.id } satisfies FolderGrant)
        : apiSend<never>('DELETE', `/admin/permissions/folders/${String(userId)}/${String(folder.id)}`),
    [adminKeys.permissions(userId)],
  );
  const covering = coveredBy ?? (own ? folder : null);
  return (
    <li>
      <div className={`flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 ${coveredBy === null && folder.folders.length > 0 ? 'font-medium' : ''}`}>
        <Checkbox label={folder.name} checked={own || coveredBy !== null} disabled={toggle.isPending || coveredBy !== null} onChange={(checked) => toggle.mutate(checked)} />
        {coveredBy !== null && <span className="text-label text-muted">{t('permissions.inside').replace('{name}', coveredBy.name)}</span>}
        <RequestError error={toggle.error} />
      </div>
      {folder.folders.length > 0 && (
        <ul className="ms-6">
          {folder.folders.map((inner) => (
            <Branch key={inner.id} userId={userId} folder={inner} granted={granted} coveredBy={covering} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** The folder tree with a box on each folder: a checked one holds for everything under it. */
export function FolderGrantTree({ userId, projects, granted }: { userId: number; projects: readonly WorkspaceFolder[]; granted: ReadonlySet<number> }) {
  return (
    <ul className="flex flex-col">
      {projects.map((project) => (
        <Branch key={project.id} userId={userId} folder={project} granted={granted} coveredBy={null} />
      ))}
    </ul>
  );
}
