import { Link } from 'react-router';

import type { RecentView } from '../../api/navigation';
import type { WorkspaceTree } from '../../api/types';
import { Icon, type IconName } from '../../components/icons';
import { t } from '../../i18n';
import { findDashboard } from '../workspace/currentProject';
import { placeLine } from './browseModel';
import { agoWords } from './when';

interface Row {
  key: string;
  to: string;
  icon: IconName;
  name: string;
  /** Tables are named in monospace. */
  mono: boolean;
  place: string;
  when: string;
}

/**
 * The recent list as rows. Starred dashboards are left out: they sit right above
 * with their own time, so no dashboard shows twice on the page. What the tree no
 * longer holds is left out too.
 */
export function recentRows(recent: readonly RecentView[], tree: WorkspaceTree): Row[] {
  const single = tree.projects.length === 1;
  return recent.flatMap((view): Row[] => {
    if (view.kind === 'dashboard') {
      const found = findDashboard(tree.projects, view.id);
      if (found === null || found.dashboard.favorite) {
        return [];
      }
      return [{ key: `d${String(view.id)}`, to: `/dashboards/${String(view.id)}`, icon: 'grid', name: found.dashboard.title, mono: false, place: placeLine(found.project, found.folder, single), when: agoWords(view.viewed_at) }];
    }
    const project = tree.projects.find((item) => item.id === view.project_id);
    if (project === undefined) {
      return [];
    }
    return [{ key: `t${String(view.project_id)}:${view.table}`, to: `/data/${String(view.project_id)}/${encodeURIComponent(view.table)}`, icon: 'table', name: view.table, mono: true, place: project.name, when: agoWords(view.viewed_at) }];
  });
}

function Empty({ everyOneStarred }: { everyOneStarred: boolean }) {
  return (
    <div className="rounded-md border border-seam bg-panel px-4.5 py-5.5 text-control text-ink-2">
      <p>{everyOneStarred ? t('home.recent_all_starred') : t('home.recent_none')}</p>
      <p className="mt-1 text-label text-muted">{everyOneStarred ? t('home.recent_all_starred_hint') : t('home.recent_none_hint')}</p>
    </div>
  );
}

export function HomeRecent({ recent, tree }: { recent: readonly RecentView[]; tree: WorkspaceTree }) {
  const rows = recentRows(recent, tree);
  if (rows.length === 0) {
    return <Empty everyOneStarred={recent.length > 0} />;
  }
  return (
    <ul className="overflow-hidden rounded-md border border-seam bg-panel">
      {rows.map((row) => (
        <li key={row.key} className="border-t border-grid first:border-t-0">
          <Link to={row.to} className="flex min-h-13 items-center gap-3 px-3.5 py-2 text-control no-underline transition-colors duration-150 ease-standard hover:bg-panel-2">
            <Icon name={row.icon} className="text-muted" />
            <span className="flex min-w-0 flex-1 flex-col">
              {row.mono ? (
                <bdi dir="ltr" className="truncate text-start font-mono text-figure font-medium text-ink">
                  {row.name}
                </bdi>
              ) : (
                <span className="truncate font-medium text-ink">{row.name}</span>
              )}
              <small className="truncate text-label text-muted">{row.place}</small>
            </span>
            <span className="shrink-0 text-label text-muted">{row.when}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
