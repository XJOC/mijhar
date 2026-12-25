import { Link } from 'react-router';

import type { DashboardView, FilterValues, ReportSchedule } from '../../api/types';
import { Icon } from '../../components/icons';
import { MENU_ROW_TALL } from '../../components/menu';
import { t } from '../../i18n';
import { DeliveryMark } from '../admin/reports/DeliveryMark';
import { reportPath } from '../admin/reports/reportPaths';
import { deliveryOf } from '../admin/reports/reportStatus';
import { filterTags, sentencePeriod, summaryLine } from '../admin/reports/reportWords';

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
      <p className="px-3 pt-1.5 pb-1 text-label text-muted">{t('report.menu_heading')}</p>
      {reports.map((report) => (
        <Link key={report.id} to={reportPath(report.id)} role="menuitem" onClick={close} className={`${MENU_ROW_TALL} justify-between`}>
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{report.name}</span>
            <span className="text-label-small text-muted">{summaryLine(report)}</span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-0.5">
            <DeliveryMark delivery={deliveryOf(report.last_run, now)} />
            {report.paused && <span className="text-label-small text-muted">{t('report.paused')}</span>}
          </span>
        </Link>
      ))}
      <hr className="mx-1.5 my-1 border-seam" />
      <Link to={newTo} role="menuitem" onClick={close} className={MENU_ROW_TALL}>
        <Icon name="plus" />
        <span className="flex min-w-0 flex-col">
          {t('report.menu_new')}
          <span className="text-label-small text-muted">{filtersLine(dashboard, applied)}</span>
        </span>
      </Link>
    </div>
  );
}
