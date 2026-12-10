import { Link, useLocation } from 'react-router';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { groupHeadClass, leafItemClass } from './navStyles';
import { SETTINGS_MENU, settingsItemOf } from './settingsPages';

const ITEMS = SETTINGS_MENU.flatMap((group) => group.items);

/** The settings pages: on their own screens the sidebar lists these and nothing else. */
export function SettingsMenu() {
  const { pathname } = useLocation();
  const current = settingsItemOf(pathname);
  return (
    <section aria-label={t('nav.settings')}>
      <h2 className={groupHeadClass}>{t('nav.settings')}</h2>
      <ul>
        {ITEMS.map((item) => (
          <li key={item.to}>
            <Link to={item.to} aria-current={item === current ? 'page' : undefined} className={leafItemClass}>
              <Icon name={item.icon} />
              <span className="truncate">{t(item.label)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
