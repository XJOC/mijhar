import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { DashboardView } from '../../api/types';
import { t } from '../../i18n';
import { AdminPage } from '../admin/AdminPage';
import { NotBuilder } from '../admin/AdminGuard';
import { LockLine } from '../dashboards/Lock';

/** An editor closed by a lock: the sentence, and the way back to the board. */
export function LockedPage({ dashboard, reason }: { dashboard: Pick<DashboardView, 'id' | 'title'>; reason: string }) {
  return (
    <AdminPage title={dashboard.title}>
      <LockLine>{reason}</LockLine>
      <Link to={`/dashboards/${String(dashboard.id)}`} className="text-control text-accent-text">
        {t('editor.open_dashboard')}
      </Link>
    </AdminPage>
  );
}

/** What an editor shows in place of itself when the server says this person changes nothing here; else null. */
export function closedPage(dashboard: DashboardView): ReactNode {
  if (!dashboard.can_build) {
    return <NotBuilder />;
  }
  return dashboard.lock === null ? null : <LockedPage dashboard={dashboard} reason={t('lock.dashboard')} />;
}
