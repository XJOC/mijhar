import { Outlet, useLocation } from 'react-router';

import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { t } from '../../i18n';
import { pageLayout } from './pageLayout';
import { hasOwnHeader, settingsItemOf } from './settingsPages';

/** The settings pages under one trail: "الإعدادات" then the page. A database's own page links back to the list. */
export function SettingsLayout() {
  const { pathname } = useLocation();
  const item = settingsItemOf(pathname);
  const crumbs: Crumb[] = [{ label: t('nav.settings') }];
  if (item !== undefined) {
    crumbs.push(pathname === item.to ? { label: t(item.label) } : { label: t(item.label), to: item.to });
  }
  // A page that runs to the edges takes the whole height, to scroll its own columns.
  const tall = pageLayout(pathname).fullBleed;
  return (
    <div className={tall ? 'flex h-full min-h-0 flex-col max-phone:h-auto' : 'flex flex-col gap-3'}>
      {!hasOwnHeader(pathname) && <Breadcrumbs items={crumbs} />}
      <Outlet />
    </div>
  );
}
