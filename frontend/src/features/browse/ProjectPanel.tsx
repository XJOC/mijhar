import { Link } from 'react-router';

import type { WorkspaceDashboard } from '../../api/types';
import { plural, t } from '../../i18n';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { seamedCellClass } from '../workspace/data/grids';
import { Monogram } from '../workspace/Monogram';
import { dashboardCount } from '../workspace/treeModel';
import { PANEL_BOARDS, projectDashboards, type PanelMatch } from './browseModel';
import { Mini } from './Mini';

/** A board in miniature with its name under it: a miniature without a name cannot be recognised. */
function Board({ dashboard }: { dashboard: WorkspaceDashboard }) {
  const layout = useBoardLayout();
  return (
    <li className="flex min-w-0 flex-col gap-1">
      <Mini outline={dashboard.outline} layout={layout} />
      <span className="truncate text-label-small text-ink-2">{dashboard.title}</span>
    </li>
  );
}

/** The line under the boards: the dashboards a filter found, as links, or the folder names. */
function Foot({ match }: { match: PanelMatch }) {
  if (match.hits !== null) {
    return (
      <p className="truncate text-label text-muted">
        {t('browse.found_in')}{' '}
        {match.hits.slice(0, PANEL_BOARDS).map((dashboard, index) => (
          <span key={dashboard.id}>
            {index > 0 && t('browse.list_separator')}
            <Link to={`/dashboards/${String(dashboard.id)}`} className="relative z-10 text-accent-text hover:underline">
              {dashboard.title}
            </Link>
          </span>
        ))}
      </p>
    );
  }
  const names = match.project.folders.map((folder) => folder.name).join(' · ');
  return <p className="truncate text-label text-muted">{names === '' ? t('browse.no_folders_yet') : names}</p>;
}

/**
 * One project of `/dashboards`: its monogram, name and counts, up to three of its
 * boards in miniature with their names, and its folders. The name's link
 * stretches over the panel, so the whole panel opens the project.
 */
export function ProjectPanel({ match }: { match: PanelMatch }) {
  const { project, hits } = match;
  const boards = (hits ?? projectDashboards(project)).slice(0, PANEL_BOARDS);
  const dashboards = dashboardCount(project.folders);
  return (
    <li className={`${seamedCellClass} flex min-w-0 flex-col gap-3 px-4 pt-3.5 pb-4 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-accent`}>
      <div className="flex min-w-0 items-center gap-3">
        <Monogram name={project.name} size="lg" />
        <div className="flex min-w-0 flex-col">
          <h2 className="truncate text-title font-semibold">
            <Link to={`/projects/${String(project.id)}`} className="text-ink no-underline outline-none after:absolute after:inset-0 after:content-['']">
              {project.name}
            </Link>
          </h2>
          <small className="text-label text-muted">
            {plural('browse.folders_count', project.folders.length, String(project.folders.length))} · {plural('browse.dashboards_count', dashboards, String(dashboards))}
          </small>
        </div>
      </div>
      {boards.length === 0 ? (
        <p className="rounded-sm border border-seam bg-bg px-3.5 py-3.5 text-label text-muted">{t('browse.no_boards_yet')}</p>
      ) : (
        <ul className="grid grid-cols-3 gap-2">
          {boards.map((dashboard) => (
            <Board key={dashboard.id} dashboard={dashboard} />
          ))}
        </ul>
      )}
      <Foot match={match} />
    </li>
  );
}
