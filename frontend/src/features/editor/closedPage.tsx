import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { DashboardView } from '../../api/types';
import { t } from '../../i18n';
import { AdminPage } from '../admin/AdminPage';
import { NotBuilder } from '../admin/AdminGuard';
import { LockLine } from '../dashboards/Lock';

interface ClosedByLockProps {
  title: string;
  reason: string;
  back: { to: string; label: string };
}

/** An editor closed by a lock: the sentence, and the way back to what it would have changed. */
export function ClosedByLock({ title, reason, back }: ClosedByLockProps) {
  return (
    <AdminPage title={title}>
      <LockLine>{reason}</LockLine>
      <Link to={back.to} className="text-control text-accent-text">
        {back.label}
      </Link>
    </AdminPage>
  );
}

export function LockedPage({ dashboard, reason }: { dashboard: Pick<DashboardView, 'id' | 'title'>; reason: string }) {
  return <ClosedByLock title={dashboard.title} reason={reason} back={{ to: `/dashboards/${String(dashboard.id)}`, label: t('rows.back') }} />;
}

/** What an editor shows in place of itself when the server says this person changes nothing here; else null. */
export function closedPage(dashboard: DashboardView): ReactNode {
  if (!dashboard.can_build) {
    return <NotBuilder />;
  }
  return dashboard.lock === null ? null : <LockedPage dashboard={dashboard} reason={t('lock.dashboard')} />;
}
