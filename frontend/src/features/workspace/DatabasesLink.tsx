import { Link, matchPath, useLocation } from 'react-router';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { sectionItemClass } from './navStyles';

/**
 * "قواعد البيانات": the one way to the databases. The list of them is the
 * page's, so a database or a table leaves this link as the current section
 * (DESIGN.md, Navigation).
 */
export function DatabasesLink() {
  const { pathname } = useLocation();
  const onList = matchPath('/data', pathname) !== null;
  const inside = matchPath({ path: '/data', end: false }, pathname) !== null;
  return (
    <Link to="/data" aria-current={onList ? 'page' : inside ? 'true' : undefined} className={sectionItemClass}>
      <Icon name="database" size={16} />
      {t('nav.data')}
    </Link>
  );
}
