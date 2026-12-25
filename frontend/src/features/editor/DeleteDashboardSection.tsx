import { useNavigate } from 'react-router';

import type { DashboardView } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import type { FolderPageState } from '../browse/editing';
import { LockLine } from '../dashboards/Lock';

/** "نقل إلى المهملات" at the foot of edit mode; it confirms on the folder page, under the tile it removes. */
export function DeleteDashboardSection({ dashboard }: { dashboard: DashboardView }) {
  const navigate = useNavigate();
  const remove = () => {
    const state: FolderPageState = { confirmDashboard: dashboard.id };
    void navigate(`/folders/${String(dashboard.folder_id)}`, { state });
  };
  if (dashboard.delete_lock !== null) {
    return <LockLine>{t(`lock.delete.${dashboard.delete_lock}`)}</LockLine>;
  }
  return (
    <section className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-t border-seam-strong pt-5">
      <p className="max-w-[75ch] text-label text-pretty text-muted">{t('browse.trash_dashboard_detail')}</p>
      <Button variant="danger" onClick={remove}>
        {t('editor.trash_dashboard')}
      </Button>
    </section>
  );
}
