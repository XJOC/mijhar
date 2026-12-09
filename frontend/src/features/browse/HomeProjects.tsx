import { Link } from 'react-router';

import type { WorkspaceProject } from '../../api/types';
import { plural } from '../../i18n';
import { seamedCellClass, seamedGridClass } from '../workspace/data/grids';
import { Monogram } from '../workspace/Monogram';
import { dashboardCount } from '../workspace/treeModel';

/** Two across, three at 1060px and below (where the page is one column), one on phones. */
export const PROJECT_COLUMNS = 'grid-cols-2 max-[1060px]:grid-cols-3 max-phone:grid-cols-1';

/** A seamed grid of project cells (a short last row is its own strip); each opens the project's map. */
export function HomeProjects({ projects }: { projects: readonly WorkspaceProject[] }) {
  return (
    <ul className={`${seamedGridClass} ${PROJECT_COLUMNS}`}>
      {projects.map((project) => {
        const dashboards = dashboardCount(project.folders);
        return (
          <li key={project.id} className={seamedCellClass}>
            <Link to={`/projects/${String(project.id)}`} className="flex min-h-17 items-center gap-3 px-3.5 py-3 no-underline">
              <Monogram name={project.name} size="lg" />
              <span className="flex min-w-0 flex-col">
                <b className="truncate font-medium text-ink">{project.name}</b>
                <small className="text-label text-muted">
                  {plural('browse.folders_count', project.folders.length, String(project.folders.length))} · {plural('browse.dashboards_count', dashboards, String(dashboards))}
                </small>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
