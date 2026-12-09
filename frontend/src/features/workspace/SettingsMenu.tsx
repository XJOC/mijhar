import { Link, useLocation } from 'react-router';

import { t } from '../../i18n';
import { leafItemClass } from './navStyles';
import { SETTINGS_MENU, settingsItemOf } from './settingsPages';

/** The settings column: the menu of settings pages, in groups. */
export function SettingsMenu() {
  const current = settingsItemOf(useLocation().pathname);
  return (
    <div className="flex flex-col gap-3">
      {SETTINGS_MENU.map((group) => (
        <section key={group.label ?? 'first'} {...(group.label === null ? {} : { 'aria-label': t(group.label) })}>
          {group.label !== null && <h2 className="mb-0.5 ps-2.5 text-label text-muted">{t(group.label)}</h2>}
          <ul>
            {group.items.map((item) => (
              <li key={item.to}>
                <Link to={item.to} aria-current={item === current ? 'page' : undefined} className={leafItemClass}>
                  <span className="truncate ps-1">{t(item.label)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
