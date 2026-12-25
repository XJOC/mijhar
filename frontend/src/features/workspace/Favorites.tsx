import { Link } from 'react-router';

import type { WorkspaceFolder } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { navItemClass, groupHeadClass } from './navStyles';
import { allDashboards } from './treeModel';

/** "المفضلة": the starred dashboards, each with a filled star. The open one is marked once, in the projects tree. */
export function Favorites({ projects }: { projects: readonly WorkspaceFolder[] }) {
  const favorites = allDashboards(projects)
    .map((placed) => placed.dashboard)
    .filter((dashboard) => dashboard.favorite);
  if (favorites.length === 0) {
    return null;
  }
  return (
    <section aria-label={t('home.favorites')}>
      <div className={groupHeadClass}>
        <h2>{t('home.favorites')}</h2>
      </div>
      <ul>
        {favorites.map((dashboard) => (
          <li key={dashboard.id}>
            <Link to={`/dashboards/${String(dashboard.id)}`} className={navItemClass}>
              <Icon name="star" size={16} fill="currentColor" className="text-accent-text" />
              <span dir="auto" className="truncate">{dashboard.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
