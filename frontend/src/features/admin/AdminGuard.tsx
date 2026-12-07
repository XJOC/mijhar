import { Outlet } from 'react-router';

import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { AdminPage } from './AdminPage';

/**
 * Admin routes sit behind this as well as behind the server's own check, so a
 * viewer who types an /admin address sees why the page is closed instead of a
 * screen of failed requests. It runs inside AuthGuard, where the user is loaded.
 */
export function AdminGuard() {
  const me = useMe();
  if (me.data?.role !== 'admin') {
    return (
      <AdminPage title={t('admin.forbidden_title')}>
        <p className="text-text-muted">{t('admin.forbidden')}</p>
      </AdminPage>
    );
  }
  return <Outlet />;
}
