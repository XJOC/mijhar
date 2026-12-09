import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';

import type { WorkspaceFolder, WorkspaceProject, WorkspaceTree } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { plural, t } from '../../i18n';
import { DashboardsAdminPage } from '../admin/dashboards/DashboardsAdminPage';
import { useMe } from '../auth/useMe';
import { dashboardCount } from './treeModel';
import { useWorkspaceTree } from './useWorkspaceTree';

// Plain lists of the same tree, until the browse pages are drawn as maps.
// They show on pages without a column, so they repeat nothing beside them.

const linkClass = 'text-accent-text no-underline hover:underline';

function DashboardLinks({ folder }: { folder: WorkspaceFolder }) {
  return (
    <ul className="flex flex-col gap-1">
      {folder.dashboards.map((dashboard) => (
        <li key={dashboard.id}>
          <Link to={`/dashboards/${String(dashboard.id)}`} className={linkClass}>
            {dashboard.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function FolderGroup({ folder }: { folder: WorkspaceFolder }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="text-title font-semibold">
        <Link to={`/folders/${String(folder.id)}`} className="text-ink no-underline hover:underline">
          {folder.name}
        </Link>
      </h2>
      {folder.dashboards.length === 0 ? <p className="text-control text-muted">{t('dashboards.empty')}</p> : <DashboardLinks folder={folder} />}
    </section>
  );
}

function ProjectList({ projects }: { projects: readonly WorkspaceProject[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {projects.map((project) => (
        <li key={project.id} className="flex flex-col gap-0.5">
          <Link to={`/projects/${String(project.id)}`} className={`${linkClass} text-title font-semibold`}>
            {project.name}
          </Link>
          <span className="text-label text-muted">{plural('browse.dashboards_count', dashboardCount(project.folders), String(dashboardCount(project.folders)))}</span>
        </li>
      ))}
    </ul>
  );
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <h1 className="text-headline font-semibold">{title}</h1>
      {children}
    </div>
  );
}

/** `/dashboards`: an admin keeps today's screen, which also creates dashboards; a viewer gets the projects. */
export function DashboardsBrowsePage() {
  const tree = useWorkspaceTree();
  if (useMe().data?.role === 'admin') {
    return <DashboardsAdminPage />;
  }
  return (
    <Page title={t('nav.dashboards')}>
      <QueryView
        query={tree}
        empty={{ when: (data: WorkspaceTree) => data.projects.length === 0, message: t('workspace.empty') }}
        loading={<Skeleton lines={6} />}
      >
        {(data) => <ProjectList projects={data.projects} />}
      </QueryView>
    </Page>
  );
}

/** `/projects/:id`: the project's folders, each with its dashboards. */
export function ProjectBrowsePage() {
  const id = Number(useParams().id);
  const tree = useWorkspaceTree();
  return (
    <QueryView query={tree} loading={<Skeleton lines={6} />}>
      {(data) => {
        const project = data.projects.find((item) => item.id === id);
        if (project === undefined) {
          return <NotFound message={t('state.not_found')} />;
        }
        return (
          <Page title={project.name}>
            <Breadcrumbs items={[{ label: t('nav.dashboards'), to: '/dashboards' }]} />
            {project.folders.length === 0 ? <p className="text-control text-muted">{t('dashboards.no_folders')}</p> : project.folders.map((folder) => <FolderGroup key={folder.id} folder={folder} />)}
          </Page>
        );
      }}
    </QueryView>
  );
}

/** `/folders/:id`: the folder's dashboards. */
export function FolderBrowsePage() {
  const id = Number(useParams().id);
  const tree = useWorkspaceTree();
  return (
    <QueryView query={tree} loading={<Skeleton lines={6} />}>
      {(data) => {
        const project = data.projects.find((item) => item.folders.some((folder) => folder.id === id));
        const folder = project?.folders.find((item) => item.id === id);
        if (project === undefined || folder === undefined) {
          return <NotFound message={t('state.not_found')} />;
        }
        return (
          <Page title={folder.name}>
            <Breadcrumbs items={[{ label: t('nav.dashboards'), to: '/dashboards' }, { label: project.name, to: `/projects/${String(project.id)}` }]} />
            {folder.dashboards.length === 0 ? <p className="text-control text-muted">{t('dashboards.empty')}</p> : <DashboardLinks folder={folder} />}
          </Page>
        );
      }}
    </QueryView>
  );
}
