import { useState } from 'react';
import { Link } from 'react-router';

import type { WorkspaceFolder, WorkspaceProject } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { FilterField } from './FilterField';
import { Monogram } from './Monogram';
import { countClass, groupHeadClass, groupLinkClass, leafItemClass, navItemClass } from './navStyles';
import { Branch, Branches, ContainerRow } from './TreeRows';
import { useOpen, type Open } from './useOpen';
import { dashboardCount, defaultOpen, filterProjects, FILTER_PROJECTS_OVER, folderKey, projectKey, traces } from './treeModel';

function Leaves({ folder, dashboardId }: { folder: WorkspaceFolder; dashboardId: number | null }) {
  const onIndex = folder.dashboards.findIndex((dashboard) => dashboard.id === dashboardId);
  const marks = traces(folder.dashboards.length, onIndex);
  return (
    <Branches>
      {folder.dashboards.map((dashboard, index) => (
        <Branch key={dashboard.id} trace={marks[index] ?? 'none'}>
          <Link
            to={`/dashboards/${String(dashboard.id)}`}
            aria-current={dashboard.id === dashboardId ? 'page' : undefined}
            className={leafItemClass}
          >
            <span className="truncate">{dashboard.title}</span>
          </Link>
        </Branch>
      ))}
    </Branches>
  );
}

function FolderRow({ folder, dashboardId, open }: { folder: WorkspaceFolder; dashboardId: number | null; open: Open }) {
  const key = folderKey(folder.id);
  const expanded = open.isOpen(key);
  return (
    <>
      <ContainerRow open={expanded} onToggle={() => open.toggle(key)}>
        <span className="min-w-0 flex-1 truncate">{folder.name}</span>
        <span className={countClass} aria-label={t('workspace.folder_count')}>
          {folder.dashboards.length}
        </span>
      </ContainerRow>
      {expanded && <Leaves folder={folder} dashboardId={dashboardId} />}
    </>
  );
}

interface FoldersProps {
  folders: readonly WorkspaceFolder[];
  dashboardId: number | null;
  open: Open;
  /** Under a project row the folders hang on its guide line; as the top level of one project they stand alone. */
  hung: boolean;
}

function Folders({ folders, dashboardId, open, hung }: FoldersProps) {
  if (!hung) {
    return (
      <ul>
        {folders.map((folder) => (
          <li key={folder.id}>
            <FolderRow folder={folder} dashboardId={dashboardId} open={open} />
          </li>
        ))}
      </ul>
    );
  }
  const onIndex = folders.findIndex((folder) => folder.dashboards.some((dashboard) => dashboard.id === dashboardId));
  const marks = traces(folders.length, onIndex);
  return (
    <Branches>
      {folders.map((folder, index) => (
        <Branch key={folder.id} trace={marks[index] ?? 'none'}>
          <FolderRow folder={folder} dashboardId={dashboardId} open={open} />
        </Branch>
      ))}
    </Branches>
  );
}

function ProjectRow({ project, dashboardId, open }: { project: WorkspaceProject; dashboardId: number | null; open: Open }) {
  const key = projectKey(project.id);
  const expanded = open.isOpen(key);
  return (
    <li>
      <ContainerRow open={expanded} onToggle={() => open.toggle(key)}>
        <Monogram name={project.name} />
        <span className="min-w-0 flex-1 truncate">{project.name}</span>
        <span className={countClass} aria-label={t('workspace.folder_count')}>
          {dashboardCount(project.folders)}
        </span>
      </ContainerRow>
      {expanded && <Folders folders={project.folders} dashboardId={dashboardId} open={open} hung />}
    </li>
  );
}

function Heading({ label, to }: { label: string; to: string }) {
  return (
    <div className={groupHeadClass}>
      <h2>{label}</h2>
      <Link to={to} className={groupLinkClass}>
        {t('tree.all')}
      </Link>
    </div>
  );
}

/** "المفضلة": the starred dashboards, each with a filled star. The open one is marked once, in the tree below. */
function Favorites({ projects }: { projects: readonly WorkspaceProject[] }) {
  const favorites = projects.flatMap((project) => project.folders.flatMap((folder) => folder.dashboards.filter((dashboard) => dashboard.favorite)));
  if (favorites.length === 0) {
    return null;
  }
  return (
    <section aria-label={t('home.favorites')} className="mb-2.5">
      <div className={groupHeadClass}>
        <h2>{t('home.favorites')}</h2>
      </div>
      <ul>
        {favorites.map((dashboard) => (
          <li key={dashboard.id}>
            <Link to={`/dashboards/${String(dashboard.id)}`} className={navItemClass}>
              <Icon name="star" size={14} fill="currentColor" className="text-accent-text" />
              <span className="truncate">{dashboard.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Every project the person may see in one tree. With one project its level is
 * skipped and its folders sit under its name. Past eight projects a filter
 * field heads the column.
 */
export function DashboardsTree({ projects, dashboardId }: { projects: readonly WorkspaceProject[]; dashboardId: number | null }) {
  const [text, setText] = useState('');
  const shown = filterProjects(projects, text);
  const open = useOpen(defaultOpen(projects, dashboardId), text.trim() !== '');
  const only = projects.length === 1 ? projects[0] : undefined;

  if (projects.length === 0) {
    return <p className="px-2.5 text-label text-muted">{t('workspace.empty')}</p>;
  }
  return (
    <div className="flex flex-col">
      {projects.length > FILTER_PROJECTS_OVER && <FilterField label={t('tree.filter_projects')} value={text} onChange={setText} />}
      <Favorites projects={projects} />
      {only === undefined ? (
        <>
          <Heading label={t('tree.projects')} to="/dashboards" />
          {shown.length === 0 && <p className="px-2.5 py-2 text-label text-muted">{t('tree.no_match')}</p>}
          <ul>
            {shown.map((project) => (
              <ProjectRow key={project.id} project={project} dashboardId={dashboardId} open={open} />
            ))}
          </ul>
        </>
      ) : (
        <>
          <Heading label={only.name} to="/dashboards" />
          <Folders folders={only.folders} dashboardId={dashboardId} open={open} hung={false} />
        </>
      )}
    </div>
  );
}
