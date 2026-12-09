import { Link } from 'react-router';

import type { WorkspaceProject } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { navItemClass, groupHeadClass } from './navStyles';

/** "المفضلة": the starred dashboards, each with a filled star. The open one is marked once, in the projects tree. */
export function Favorites({ projects }: { projects: readonly WorkspaceProject[] }) {
  const favorites = projects.flatMap((project) => project.folders.flatMap((folder) => folder.dashboards.filter((dashboard) => dashboard.favorite)));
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
              <Icon name="star" size={14} fill="currentColor" className="text-accent-text" />
              <span className="truncate">{dashboard.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
