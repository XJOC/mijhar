import { Outlet, useLocation } from 'react-router';

import { Breadcrumbs } from '../../components/Breadcrumbs';
import { ShowColumnButton } from '../../components/ShowColumnButton';
import { t } from '../../i18n';
import { pageLayout } from './pageLayout';
import { hasOwnHeader, settingsParent } from './settingsPages';

/**
 * The settings pages. A section's own page has its name in its headline and lit in the menu beside it, so only a page
 * under one, such as a database's, has a trail, which leads back.
 */
export function SettingsLayout() {
  const { pathname } = useLocation();
  const parent = settingsParent(pathname);
  // A page laid out edge to edge takes the whole height, and scrolls its own columns.
  const height = pageLayout(pathname).fullBleed ? 'h-full max-phone:h-auto' : '';
  return (
    <div className={`flex flex-col gap-3 ${height}`}>
      {!hasOwnHeader(pathname) && (parent === undefined ? <ShowColumnButton /> : <Breadcrumbs items={[{ label: t(parent.label), to: parent.to }]} />)}
      <Outlet />
    </div>
  );
}
