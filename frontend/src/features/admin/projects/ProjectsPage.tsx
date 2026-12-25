import { Link } from 'react-router';

import { apiSend } from '../../../api/client';
import type { Project, ProjectFields } from '../../../api/types';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { AdminPage, AdminSection } from '../AdminPage';
import { adminKeys, useAdminMutation, useProjects } from '../adminQueries';
import { revealSourceLink } from '../roles/ProtectedDatabase';
import { ProjectForm } from './ProjectForm';
import { EMPTY_PROJECT } from './projectInput';

export function ProjectsPage() {
  const projects = useProjects();
  const create = useAdminMutation(
    (body: ProjectFields) => apiSend<Project>('POST', '/admin/projects', body),
    [adminKeys.projects, WORKSPACE_TREE_KEY],
  );

  return (
    <AdminPage title={t('admin.projects')}>
      <AdminSection title={t('projects.list')}>
        <QueryView
          query={projects}
          empty={{ when: (data) => data.length === 0, message: t('projects.empty') }}
          loading={<Skeleton lines={4} />}
        >
          {(data) => <ProjectsTable projects={data} />}
        </QueryView>
      </AdminSection>
      <AdminSection title={t('projects.add')}>
        <ProjectForm
          initial={EMPTY_PROJECT}
          hasPassword={false}
          submitLabel={t('projects.add')}
          pending={create.isPending}
          error={create.error}
          onSubmit={(body, saved) => create.mutate(body, { onSuccess: saved.reset })}
        />
      </AdminSection>
    </AdminPage>
  );
}

const sourceLink = 'inline-flex min-h-control scroll-mt-16 scroll-mb-2 items-center font-medium text-accent-text max-[320px]:scroll-mt-28';

function ProjectsTable({ projects }: { projects: Project[] }) {
  return (
    <ul className="flex flex-col divide-y divide-seam">
      {projects.map((project) => (
        <li key={project.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 wrap-anywhere">
          <Link
            to={`/settings/databases/${String(project.id)}`}
            onFocus={(event) => revealSourceLink(event.currentTarget)}
            className={sourceLink}
          >
            {project.name}
          </Link>
          <code dir="ltr" className="text-control text-muted">
            {project.slug}
          </code>
          <code dir="ltr" className="text-control text-muted">
            {project.connection === null ? project.env_url_key : `${project.connection.host}:${String(project.connection.port)}`}
          </code>
          {!project.is_active && <span className="text-control text-down">{t('projects.inactive')}</span>}
          {project.kind === 'mysql' && (
            <Link
              to={`/settings/databases/${String(project.id)}/fields`}
              onFocus={(event) => revealSourceLink(event.currentTarget)}
              className={`${sourceLink} ms-auto text-control`}
            >
              {t('fieldNav.title')}
              <span className="sr-only"> {project.name}</span>
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
