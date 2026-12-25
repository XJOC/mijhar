import { Link, useNavigate } from 'react-router';

import { apiSend } from '../../../api/client';
import type { Project, ProjectFields } from '../../../api/types';
import { buttonClass } from '../../../components/Button';
import { QueryView } from '../../../components/QueryView';
import { t } from '../../../i18n';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { AdminPage } from '../AdminPage';
import { adminKeys, useAdminMutation, useProjects } from '../adminQueries';
import { RowsLoading } from '../RowsLoading';
import { ProjectForm } from './ProjectForm';
import { EMPTY_PROJECT } from './projectInput';

/** Adds a database, then goes to its own page, which says whether it can be reached. */
function NewProject({ others }: { others: readonly Project[] }) {
  const navigate = useNavigate();
  const create = useAdminMutation(
    (body: ProjectFields) => apiSend<Project>('POST', '/admin/projects', body),
    [adminKeys.projects, WORKSPACE_TREE_KEY],
  );
  return (
    <ProjectForm
      initial={EMPTY_PROJECT}
      hasPassword={false}
      others={others}
      adding
      submitLabel={t('projects.add')}
      pending={create.isPending}
      error={create.error}
      beside={() => <Link to="/settings/databases" className={`${buttonClass()} no-underline`}>{t('action.cancel')}</Link>}
      onSubmit={(body) => create.mutate({ ...body, is_active: true }, {
        // In place of the empty form, so going back leads to the list.
        onSuccess: (project) => project !== null && void navigate(`/settings/databases/${String(project.id)}`, { replace: true, state: { added: true } }),
      })}
    />
  );
}

export function NewProjectPage() {
  const projects = useProjects();
  return (
    <AdminPage title={t('projects.add')}>
      <QueryView query={projects} loading={<RowsLoading />} failed={t('projects.failed_title')}>
        {(data) => <NewProject others={data} />}
      </QueryView>
    </AdminPage>
  );
}
