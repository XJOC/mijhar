import { useState } from 'react';
import { Link } from 'react-router';

import type { WorkspaceFolder, WorkspaceProject } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { RoutePlace } from './currentProject';
import { FilterField } from './FilterField';
import { Monogram } from './Monogram';
import { countClass, groupHeadClass, leafItemClass, projectItemClass } from './navStyles';
import { Branch, Branches } from './TreeRows';
import { dashboardCount, defaultOpen, filterProjects, FILTER_PROJECTS_OVER, holdsOpenDashboard, projectKey, traces } from './treeModel';
import { useOpen, type Open } from './useOpen';

interface Context {
  place: RoutePlace;
  /** A filter is typing: every folder lists the dashboards that matched, since they would not be reachable otherwise. */
  filtering: boolean;
}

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

/** A folder is a link to its page; its dashboards hang under it only while one of them is open. */
function FolderRow({ folder, context }: { folder: WorkspaceFolder; context: Context }) {
  const { place, filtering } = context;
  return (
    <>
      <Link
        to={`/folders/${String(folder.id)}`}
        aria-current={place.folderId === folder.id ? 'page' : undefined}
        className={leafItemClass}
      >
        <Icon name="folder" size={14} className="text-muted" />
        <span className="min-w-0 flex-1 truncate">{folder.name}</span>
        <span className={countClass} aria-label={t('workspace.folder_count')}>
          {folder.dashboards.length}
        </span>
      </Link>
      {(filtering || holdsOpenDashboard(folder, place.dashboardId)) && <Leaves folder={folder} dashboardId={place.dashboardId} />}
    </>
  );
}

interface FoldersProps {
  folders: readonly WorkspaceFolder[];
  context: Context;
  /** Under a project row the folders hang on its guide line; as the top level of one project they stand alone. */
  hung: boolean;
}

function Folders({ folders, context, hung }: FoldersProps) {
  if (!hung) {
    return (
      <ul>
        {folders.map((folder) => (
          <li key={folder.id}>
            <FolderRow folder={folder} context={context} />
          </li>
        ))}
      </ul>
    );
  }
  const { place } = context;
  const onIndex = folders.findIndex((folder) => place.folderId === folder.id || holdsOpenDashboard(folder, place.dashboardId));
  const marks = traces(folders.length, onIndex);
  return (
    <Branches>
      {folders.map((folder, index) => (
        <Branch key={folder.id} trace={marks[index] ?? 'none'}>
          <FolderRow folder={folder} context={context} />
        </Branch>
      ))}
    </Branches>
  );
}

/** A project: the name opens its page, the chevron over the row's start opens and closes its folders. */
function ProjectRow({ project, context, open }: { project: WorkspaceProject; context: Context; open: Open }) {
  const key = projectKey(project.id);
  const expanded = open.isOpen(key);
  return (
    <li>
      <div className="relative">
        <Link
          to={`/projects/${String(project.id)}`}
          aria-current={context.place.browseProjectId === project.id ? 'page' : undefined}
          className={projectItemClass}
        >
          <Monogram name={project.name} />
          <span className="min-w-0 flex-1 truncate">{project.name}</span>
          <span className={countClass} aria-label={t('workspace.folder_count')}>
            {dashboardCount(project.folders)}
          </span>
        </Link>
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={t(expanded ? 'tree.collapse' : 'tree.expand').replace('{name}', project.name)}
          onClick={() => open.toggle(key)}
          className="absolute start-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard hover:text-ink max-phone:size-10"
        >
          <Icon name={expanded ? 'chevronDown' : 'chevronForward'} size={14} className={expanded ? '' : 'rtl:-scale-x-100'} />
        </button>
      </div>
      {expanded && <Folders folders={project.folders} context={context} hung />}
    </li>
  );
}

/**
 * The projects the person may see, each with its folders. With one project its
 * level is skipped: its name heads the group and its folders sit under it.
 * Past eight projects a filter field heads the group.
 */
export function ProjectsTree({ projects, place }: { projects: readonly WorkspaceProject[]; place: RoutePlace }) {
  const [text, setText] = useState('');
  const filtering = text.trim() !== '';
  const shown = filterProjects(projects, text);
  const open = useOpen(defaultOpen(projects, place), filtering);
  const context: Context = { place, filtering };
  const only = projects.length === 1 ? projects[0] : undefined;

  if (projects.length === 0) {
    return <p className="px-2.5 text-label text-muted">{t('workspace.empty')}</p>;
  }
  if (only !== undefined) {
    return (
      <section aria-label={only.name}>
        <div className={groupHeadClass}>
          <h2 className="min-w-0 truncate">
            <Link
              to={`/projects/${String(only.id)}`}
              aria-current={place.browseProjectId === only.id ? 'page' : undefined}
              className="text-muted no-underline hover:text-ink aria-[current=page]:text-ink"
            >
              {only.name}
            </Link>
          </h2>
        </div>
        <Folders folders={only.folders} context={context} hung={false} />
      </section>
    );
  }
  return (
    <section aria-label={t('tree.projects')}>
      <div className={groupHeadClass}>
        <h2>{t('tree.projects')}</h2>
      </div>
      {projects.length > FILTER_PROJECTS_OVER && <FilterField label={t('tree.filter_projects')} value={text} onChange={setText} />}
      {shown.length === 0 && <p className="px-2.5 py-2 text-label text-muted">{t('tree.no_match')}</p>}
      <ul>
        {shown.map((project) => (
          <ProjectRow key={project.id} project={project} context={context} open={open} />
        ))}
      </ul>
    </section>
  );
}
