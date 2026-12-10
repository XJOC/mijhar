import { Link, matchPath, useLocation } from 'react-router';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { leafItemClass } from './navStyles';
import { SETTINGS_MENU, settingsItemOf } from './settingsPages';
import { Branch, Branches } from './TreeRows';
import { traces } from './treeModel';

const ITEMS = SETTINGS_MENU.flatMap((group) => group.items);

/** "الإعدادات" at the foot of the sidebar; inside the settings pages its pages open under it. */
export function SettingsGroup() {
  const { pathname } = useLocation();
  const inside = matchPath({ path: '/settings', end: false }, pathname) !== null;
  const current = settingsItemOf(pathname);
  const marks = traces(ITEMS.length, ITEMS.findIndex((item) => item === current));
  return (
    <section aria-label={t('nav.settings')}>
      <Link to="/settings/identity" className={`${leafItemClass} ${inside ? 'font-medium text-ink' : ''}`}>
        <Icon name="settings" size={16} />
        {t('nav.settings')}
      </Link>
      {inside && (
        <Branches>
          {ITEMS.map((item, index) => (
            <Branch key={item.to} trace={marks[index] ?? 'none'}>
              <Link to={item.to} aria-current={item === current ? 'page' : undefined} className={leafItemClass}>
                <span className="truncate">{t(item.label)}</span>
              </Link>
            </Branch>
          ))}
        </Branches>
      )}
    </section>
  );
}
