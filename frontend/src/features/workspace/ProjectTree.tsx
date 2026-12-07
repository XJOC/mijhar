import { NavLink } from 'react-router';

import type { WorkspaceProject } from '../../api/types';
import { t } from '../../i18n';

export function navLinkClass({ isActive }: { isActive: boolean }): string {
  return isActive
    ? 'block rounded px-2 py-1 bg-accent text-on-accent'
    : 'block rounded px-2 py-1 hover:bg-surface';
}

interface ProjectTreeProps {
  projects: WorkspaceProject[];
}

export function ProjectTree({ projects }: ProjectTreeProps) {
  return (
    <ul className="flex flex-col gap-4">
      {projects.map((project) => (
        <li key={project.id}>
          <h2 className="mb-1 px-2 font-semibold">{project.name}</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {project.can_browse_tables && (
              <li>
                <NavLink to={`/projects/${String(project.id)}/tables`} className={navLinkClass}>
                  {t('workspace.tables')}
                </NavLink>
              </li>
            )}
            {project.folders.map((folder) => (
              <li key={folder.id}>
                <h3 className="px-2 pt-2 text-text-muted">{folder.name}</h3>
                <ul className="flex flex-col gap-1 ps-2">
                  {folder.dashboards.map((dashboard) => (
                    <li key={dashboard.id}>
                      <NavLink to={`/dashboards/${String(dashboard.id)}`} className={navLinkClass}>
                        {dashboard.title}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
