import { lazy, Suspense, useState } from 'react';
import { useNavigate } from 'react-router';

import { canRetry, errorMessage } from '../../api/errors';
import type { DashboardView, FilterValues } from '../../api/types';
import { Icon } from '../../components/icons';
import { popoverItemClass } from '../../components/Popover';
import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useReportList } from '../admin/reports/useReportList';
import { newReportPath } from './alertLinks';

// The rows and their words load only when a dashboard that has reports is asked about them.
const ReportsMenuRows = lazy(() => import('./ReportsMenuRows').then((module) => ({ default: module.ReportsMenuRows })));

function Loading() {
  return (
    <div role="status" aria-label={t('state.loading')} className="flex w-81 flex-col gap-2.5 px-2.5 py-2.5 max-phone:w-full">
      <SkeletonBar className="w-2/3" />
      <SkeletonBar className="w-1/2" />
    </div>
  );
}

interface ReportsMenuItemProps {
  dashboard: DashboardView;
  applied: FilterValues;
  close: () => void;
}

/**
 * "التقارير المجدولة" in the dashboard's "…" menu, with the number of this dashboard's reports. With none it opens
 * the editor on the filters in view; with some it lists them in place. It is drawn only while the menu is open, so
 * a board asks for nothing about reports until then.
 */
export function ReportsMenuItem({ dashboard, applied, close }: ReportsMenuItemProps) {
  const reports = useReportList();
  const navigate = useNavigate();
  const [listed, setListed] = useState(false);
  const here = reports.data?.filter((report) => report.dashboard_id === dashboard.id) ?? [];
  const newTo = newReportPath(dashboard.id, applied);
  const choose = () => {
    if (here.length > 0) {
      setListed(!listed);
    } else {
      close();
      void navigate(newTo);
    }
  };
  return (
    <>
      <button type="button" role="menuitem" disabled={!reports.isSuccess} aria-expanded={here.length > 0 ? listed : undefined} onClick={choose} className={`${popoverItemClass} max-phone:h-11`}>
        <Icon name="send" />
        <span className="flex-1">{t('admin.reports')}</span>
        {reports.isPending && <Icon name="refresh" size={14} className="animate-spin text-muted motion-reduce:animate-none" />}
        {here.length > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full border border-seam bg-panel px-1.5 font-figure text-figure-small text-ink-2">{here.length}</span>}
      </button>
      {reports.isError && (
        <div role="alert" className="flex flex-col items-start gap-1 px-2.5 pb-1.5 text-label text-ink-2">
          <p className="max-w-56">{errorMessage(reports.error)}</p>
          {canRetry(reports.error) && (
            <button type="button" onClick={() => void reports.refetch()} className="text-accent-text underline">
              {t('action.retry')}
            </button>
          )}
        </div>
      )}
      {listed && here.length > 0 && (
        <Suspense fallback={<Loading />}>
          <ReportsMenuRows dashboard={dashboard} applied={applied} reports={here} newTo={newTo} close={close} />
        </Suspense>
      )}
    </>
  );
}
