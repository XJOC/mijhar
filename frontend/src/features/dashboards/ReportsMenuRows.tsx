import { Link } from 'react-router';

import type { DashboardView, FilterValues, ReportSchedule } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { DeliveryMark } from '../admin/reports/DeliveryMark';
import { reportPath } from '../admin/reports/reportPaths';
import { deliveryOf } from '../admin/reports/reportStatus';
import { filterTags, sentencePeriod, summaryLine } from '../admin/reports/reportWords';

const ROW =
  'flex w-full items-start gap-3 rounded-sm px-2.5 py-2 text-start text-control text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-panel hover:text-ink focus-visible:bg-panel';

/** The values a new report would copy, in words. */
function filtersLine(dashboard: DashboardView, applied: FilterValues): string {
  if (Object.values(applied).every((values) => values.length === 0)) {
    return t('alert.bell_no_filters');
  }
  const period = sentencePeriod(dashboard, applied);
  const tags = filterTags(dashboard, applied).map((tag) => `${tag.label}: ${tag.value}`);
  return [...(period === null ? [] : [period]), ...tags].join(t('alert.s.comma'));
}

interface ReportsMenuRowsProps {
  dashboard: DashboardView;
  applied: FilterValues;
  reports: readonly ReportSchedule[];
  newTo: string;
  close: () => void;
}

/** This dashboard's reports, each with how its last send ended, then a new one with the filters in view. */
export function ReportsMenuRows({ dashboard, applied, reports, newTo, close }: ReportsMenuRowsProps) {
  const now = new Date();
  return (
    <div className="flex max-h-[50dvh] w-81 flex-col overflow-auto max-phone:w-full">
      <p className="px-2.5 pt-1.5 pb-1 text-label text-muted">{t('report.menu_heading')}</p>
      {reports.map((report) => (
        <Link key={report.id} to={reportPath(report.id)} role="menuitem" onClick={close} className={`${ROW} justify-between`}>
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium text-ink">{report.name}</span>
            <span className="text-label-small text-muted">{summaryLine(report)}</span>
          </span>
          <span className="mt-1 flex shrink-0 flex-col items-end gap-0.5">
            <DeliveryMark delivery={deliveryOf(report.last_run, now)} />
            {report.paused && <span className="text-label-small text-muted">{t('report.paused')}</span>}
          </span>
        </Link>
      ))}
      <hr className="mx-1.5 my-1 border-seam" />
      <Link to={newTo} role="menuitem" onClick={close} className={ROW}>
        <Icon name="plus" size={16} className="mt-1 shrink-0" />
        <span className="flex min-w-0 flex-col">
          <span className="font-medium text-ink">{t('report.menu_new')}</span>
          <span className="text-label-small text-muted">{filtersLine(dashboard, applied)}</span>
        </span>
      </Link>
    </div>
  );
}
