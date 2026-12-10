import { useNavigate } from 'react-router';

import type { DashboardView } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { AdminSection } from '../admin/AdminPage';
import type { FolderPageState } from '../browse/editing';
import { LockLine } from '../dashboards/Lock';

/** "حذف اللوحة" at the foot of edit mode; it confirms on the folder page, under the tile it removes. */
export function DeleteDashboardSection({ dashboard }: { dashboard: DashboardView }) {
  const navigate = useNavigate();
  const remove = () => {
    const state: FolderPageState = { confirmDashboard: dashboard.id };
    void navigate(`/folders/${String(dashboard.folder_id)}`, { state });
  };
  return (
    <AdminSection title={t('browse.delete_dashboard')}>
      {dashboard.delete_lock === null ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-label text-muted">{t('build.delete_note')}</p>
          <Button variant="danger" onClick={remove}>
            {t('browse.delete_dashboard')}
          </Button>
        </div>
      ) : (
        <LockLine>{t(`lock.delete.${dashboard.delete_lock}`)}</LockLine>
      )}
    </AdminSection>
  );
}
