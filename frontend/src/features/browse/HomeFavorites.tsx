import type { RecentView } from '../../api/navigation';
import type { WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { Icon } from '../../components/icons';
import { seamedGridClass } from '../workspace/data/grids';
import { allDashboards, placeLine } from './browseModel';
import { DashboardTile } from './DashboardTile';
import { agoWords } from './when';

/** Four across, three at 1240px and below, one on phones. */
export const FAVORITE_COLUMNS = 'grid-cols-4 max-sheet:grid-cols-3 max-phone:grid-cols-1';

/** The last time each dashboard was opened, from the recent list; a dashboard opened long ago is not in it. */
function openedAt(recent: readonly RecentView[] | undefined): Map<number, string> {
  const times = new Map<number, string>();
  recent?.forEach((view) => {
    if (view.kind === 'dashboard') {
      times.set(view.id, view.viewed_at);
    }
  });
  return times;
}

/**
 * The starred dashboards as tiles, with the place on one line and, when it was
 * opened lately, "فتحتها قبل 20 دقيقة" on its own, so the time is never cut.
 * With none, it says how to add one.
 */
export function HomeFavorites({ tree, recent }: { tree: WorkspaceTree; recent: readonly RecentView[] | undefined }) {
  const favorites = allDashboards(tree.projects).filter((item) => item.dashboard.favorite);
  const opened = openedAt(recent);
  if (favorites.length === 0) {
    return (
      <div className="rounded-md border border-seam bg-panel px-4.5 py-5.5 text-control text-ink-2">
        <p>{t('home.no_favorites')}</p>
        <p className="mt-1 text-label text-muted">
          {t('home.no_favorites_before')} <Icon name="star" size={14} className="inline align-text-bottom text-accent-text" /> {t('home.no_favorites_after')}
        </p>
      </div>
    );
  }
  return (
    <ul className={`${seamedGridClass} ${FAVORITE_COLUMNS}`}>
      {favorites.map(({ dashboard, folder, project }) => {
        const viewed = opened.get(dashboard.id);
        const lines = [placeLine(project, folder, tree.projects.length === 1)];
        if (viewed !== undefined) {
          lines.push(t('home.opened').replace('{when}', agoWords(viewed)));
        }
        return <DashboardTile key={dashboard.id} dashboard={dashboard} lines={lines} menu={false} />;
      })}
    </ul>
  );
}
