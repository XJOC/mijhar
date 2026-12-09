import { useNavigate, useParams } from 'react-router';

import { apiSend } from '../../../api/client';
import type { Project, ProjectFields } from '../../../api/types';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { NotFound } from '../../../components/ErrorState';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { AdminPage, AdminSection } from '../AdminPage';
import { adminKeys, useAdminMutation, useProjects } from '../adminQueries';
import { ConnectionTest } from './ConnectionTest';
import { FoldersSection } from './FoldersSection';
import { ProjectForm } from './ProjectForm';
import { projectToForm } from './projectInput';

/** There is no GET for one project, so the page reads it from the list it shares with the projects screen. */
export function ProjectPage() {
  const id = Number(useParams().id);
  const projects = useProjects();
  return (
    <QueryView query={projects} loading={<Skeleton lines={8} />}>
      {(data) => {
        const project = data.find((item) => item.id === id);
        return project === undefined ? (
          <NotFound message={t('state.not_found')} />
        ) : (
          <ProjectDetails key={project.id} project={project} />
        );
      }}
    </QueryView>
  );
}

function ProjectDetails({ project }: { project: Project }) {
  const navigate = useNavigate();
  const path = `/admin/projects/${String(project.id)}`;
  // Disabling or renaming a project changes the sidebar; deleting it also drops its permissions.
  const update = useAdminMutation(
    (body: ProjectFields) => apiSend<Project>('PUT', path, body),
    [adminKeys.projects, WORKSPACE_TREE_KEY],
  );
  const remove = useAdminMutation(
    () => apiSend<never>('DELETE', path),
    [adminKeys.projects, adminKeys.allPermissions, WORKSPACE_TREE_KEY],
    () => void navigate('/settings/databases'),
  );

  return (
    <AdminPage title={project.name}>
      <AdminSection title={t('projects.edit')}>
        <ProjectForm
          initial={projectToForm(project)}
          hasPassword={project.connection?.has_password ?? false}
          submitLabel={t('action.save')}
          pending={update.isPending}
          error={update.error}
          onSubmit={(body, saved) => update.mutate(body, { onSuccess: saved.clearPassword })}
        />
      </AdminSection>
      <ConnectionTest projectId={project.id} fromScreen={project.connection !== null} />
      <FoldersSection projectId={project.id} />
      <AdminSection title={t('projects.delete')}>
        <p className="text-control text-muted">{t('projects.delete_hint')}</p>
        <ConfirmAction
          label={t('projects.delete')}
          question={t('projects.delete_question')}
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(undefined)}
        />
      </AdminSection>
    </AdminPage>
  );
}
