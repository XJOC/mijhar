import { Navigate, Outlet } from 'react-router';

import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { AdminPage } from './AdminPage';

/**
 * The editor routes sit behind this as well as behind the server's own check,
 * so a viewer who types an edit address sees why the page is closed instead of
 * a screen of failed requests. It runs inside AuthGuard, where the user is loaded.
 */
export function AdminGuard() {
  const me = useMe();
  if (me.data?.role !== 'admin') {
    return (
      <AdminPage title={t('admin.forbidden_title')}>
        <p className="text-muted">{t('admin.forbidden')}</p>
      </AdminPage>
    );
  }
  return <Outlet />;
}

/** Settings are for admins: a viewer who types a /settings address lands on the home page. */
export function SettingsGuard() {
  const me = useMe();
  return me.data?.role === 'admin' ? <Outlet /> : <Navigate to="/" replace />;
}
