import { useState } from 'react';
import { Link } from 'react-router';

import { apiSend } from '../../../api/client';
import type { Dashboard, NewDashboard, WorkspaceFolder, WorkspaceProject } from '../../../api/types';
import { Button } from '../../../components/Button';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { WORKSPACE_TREE_KEY, useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { AdminPage, AdminSection } from '../AdminPage';
import { useAdminMutation } from '../adminQueries';
import { DashboardForm } from './DashboardForm';
import { DashboardRow } from './DashboardRow';
import { EMPTY_DASHBOARD, toNewDashboard } from './dashboardInput';

/** Admins see every project and folder in the tree, so it doubles as the list of dashboards. */
export function DashboardsAdminPage() {
  const tree = useWorkspaceTree();
  return (
    <AdminPage title={t('admin.dashboards')}>
      <QueryView
        query={tree}
        empty={{ when: (data) => data.projects.length === 0, message: t('projects.empty') }}
        loading={<Skeleton lines={6} />}
      >
        {(data) => data.projects.map((project) => <ProjectDashboards key={project.id} project={project} />)}
      </QueryView>
    </AdminPage>
  );
}

function ProjectDashboards({ project }: { project: WorkspaceProject }) {
  return (
    <AdminSection title={project.name}>
      {project.folders.length === 0 ? (
        <p className="text-sm text-text-muted">
          {t('dashboards.no_folders')}{' '}
          <Link to={`/admin/projects/${String(project.id)}`} className="text-accent underline">
            {t('dashboards.open_project')}
          </Link>
        </p>
      ) : (
        project.folders.map((folder) => <FolderDashboards key={folder.id} folder={folder} />)
      )}
    </AdminSection>
  );
}

function FolderDashboards({ folder }: { folder: WorkspaceFolder }) {
  const [adding, setAdding] = useState(false);
  const create = useAdminMutation(
    (body: NewDashboard) => apiSend<Dashboard>('POST', '/admin/dashboards', body),
    [WORKSPACE_TREE_KEY],
  );

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex-1 font-medium text-text-muted">{folder.name}</h3>
        {!adding && <Button onClick={() => setAdding(true)}>{t('dashboards.add')}</Button>}
      </div>
      {folder.dashboards.length === 0 ? (
        <p className="text-sm text-text-muted">{t('dashboards.empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {folder.dashboards.map((dashboard) => (
            <DashboardRow key={dashboard.id} dashboard={dashboard} />
          ))}
        </ul>
      )}
      {adding && (
        <DashboardForm
          initial={EMPTY_DASHBOARD}
          submitLabel={t('dashboards.add')}
          pending={create.isPending}
          error={create.error}
          onSubmit={(form) => create.mutate(toNewDashboard(folder.id, form), { onSuccess: () => setAdding(false) })}
          onCancel={() => setAdding(false)}
        />
      )}
    </div>
  );
}
