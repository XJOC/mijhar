import { apiSend } from '../../../api/client';
import type { Project, ProjectGrant, ProjectGrantUpdate } from '../../../api/types';
import { Button } from '../../../components/Button';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { Checkbox, RequestError } from '../../../components/form';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { FolderGrants } from './FolderGrants';
import { grantUpdate, newProjectGrant } from './permissionInput';

interface ProjectGrantCardProps {
  userId: number;
  project: Project;
  grant: ProjectGrant | undefined;
  folderIds: Set<number>;
}

export function ProjectGrantCard({ userId, project, grant, folderIds }: ProjectGrantCardProps) {
  return (
    <li className="flex flex-col gap-3 rounded-sm border border-seam p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">{project.name}</h3>
        {!project.is_active && <span className="text-control text-down">{t('projects.inactive')}</span>}
      </div>
      {grant === undefined ? (
        <GrantProject userId={userId} projectId={project.id} />
      ) : (
        <GrantDetails grant={grant} folderIds={folderIds} />
      )}
    </li>
  );
}

function GrantProject({ userId, projectId }: { userId: number; projectId: number }) {
  const grant = useAdminMutation(
    (body: ProjectGrant) => apiSend<ProjectGrant>('POST', '/admin/permissions/projects', body),
    [adminKeys.permissions(userId)],
  );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-control text-muted">{t('permissions.none')}</span>
      <Button disabled={grant.isPending} onClick={() => grant.mutate(newProjectGrant(userId, projectId))}>
        {t('permissions.grant_project')}
      </Button>
      <RequestError error={grant.error} />
    </div>
  );
}

function GrantDetails({ grant, folderIds }: { grant: ProjectGrant; folderIds: Set<number> }) {
  const path = `/admin/permissions/projects/${String(grant.user_id)}/${String(grant.project_id)}`;
  const invalidate = [adminKeys.permissions(grant.user_id)];
  const update = useAdminMutation((body: ProjectGrantUpdate) => apiSend<ProjectGrant>('PUT', path, body), invalidate);
  const revoke = useAdminMutation(() => apiSend<never>('DELETE', path), invalidate);

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <Checkbox
          label={t('permissions.all_folders')}
          checked={grant.all_folders}
          disabled={update.isPending}
          onChange={(checked) => update.mutate(grantUpdate(grant, { all_folders: checked }))}
        />
        <Checkbox
          label={t('permissions.can_browse_tables')}
          checked={grant.can_browse_tables}
          disabled={update.isPending}
          onChange={(checked) => update.mutate(grantUpdate(grant, { can_browse_tables: checked }))}
        />
        <RequestError error={update.error} />
      </div>
      {!grant.all_folders && <FolderGrants userId={grant.user_id} projectId={grant.project_id} folderIds={folderIds} />}
      <ConfirmAction
        label={t('permissions.revoke_project')}
        question={t('permissions.revoke_question')}
        pending={revoke.isPending}
        error={revoke.error}
        onConfirm={() => revoke.mutate(undefined)}
      />
    </>
  );
}
