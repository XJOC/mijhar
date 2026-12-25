import type { KeyboardEvent } from 'react';
import { Link } from 'react-router';

import type { ReportSchedule } from '../../../api/types';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { clockLabel, dateTimeLabel, dayLabel, hourLabel, parseServerTime } from '../../mail/alertTime';
import { folderOf } from '../../workspace/treeModel';
import type { DashboardPlace } from '../alerts/cardIndex';
import { DeliveryMark } from './DeliveryMark';
import { reportPath } from './reportPaths';
import { deliveryOf } from './reportStatus';
import { hourAndPeople, peopleWords, receiving } from './reportWords';
import { shortCadence } from './schedule';

// The one grid of the table and of its skeleton, so nothing moves when the data arrives.
const COLUMNS = ['w-[34%]', 'w-[28%]', 'w-[22%]', 'w-[16%]'] as const;
const CELL = 'px-3 py-3 align-top text-start first:ps-5 last:pe-5';

interface Clock {
  now: Date;
  offset: string;
}

interface RowProps {
  report: ReportSchedule;
  place: DashboardPlace | undefined;
  selected: boolean;
  clock: Clock;
}

function PathLine({ place }: { place: DashboardPlace | undefined }) {
  return <span className="block truncate text-label text-muted">{place === undefined ? ' ' : `${folderOf(place.path).name} › ${place.dashboard.title}`}</span>;
}

function LastCell({ report, clock }: { report: ReportSchedule; clock: Clock }) {
  const run = report.last_run;
  return (
    <div className="flex flex-col gap-1">
      <DeliveryMark delivery={deliveryOf(run, clock.now)} />
      {run !== null && <span className="text-label text-muted">{dateTimeLabel(run.started_at, clock.now, clock.offset)}</span>}
    </div>
  );
}

function NextCell({ report, clock }: { report: ReportSchedule; clock: Clock }) {
  if (report.paused || report.next_run_at === null) {
    return <span className="text-control text-muted">{t('report.paused')}</span>;
  }
  const next = parseServerTime(report.next_run_at);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-control text-ink-2">{dayLabel(next, clock.now, clock.offset)}</span>
      <span className="text-label text-muted">{clockLabel(next, clock.offset)}</span>
    </div>
  );
}

function ReportRow({ report, place, selected, clock }: RowProps) {
  return (
    <tr aria-selected={selected} className="border-b border-grid last:border-b-0 hover:bg-panel-2 aria-selected:bg-nav-on">
      <td className={CELL}>
        <Link to={reportPath(report.id)} data-row aria-current={selected ? 'true' : undefined} className="block font-semibold text-balance text-ink no-underline">
          {report.name}
        </Link>
        <PathLine place={place} />
      </td>
      <td className={CELL}>
        <div className="flex flex-col gap-1">
          <span className="text-control text-ink-2">{shortCadence(report)}</span>
          <span className="text-label text-muted">{hourAndPeople(report.hour, receiving(report))}</span>
        </div>
      </td>
      <td className={CELL}>
        <LastCell report={report} clock={clock} />
      </td>
      <td className={CELL}>
        <NextCell report={report} clock={clock} />
      </td>
    </tr>
  );
}

/** A phone's row leads with delivery, because there the admin is checking whether reports arrived. It opens from anywhere on it. */
function ReportCard({ report, place, selected, clock }: RowProps) {
  const run = report.last_run;
  return (
    <li aria-selected={selected} className="relative flex flex-col gap-1.5 border-b border-grid px-4 py-3 last:border-b-0 aria-selected:bg-nav-on">
      <span className="flex items-center justify-between gap-2">
        <DeliveryMark delivery={deliveryOf(run, clock.now)} />
        {run !== null && <span className="text-label text-muted">{dateTimeLabel(run.started_at, clock.now, clock.offset)}</span>}
      </span>
      <Link to={reportPath(report.id)} aria-current={selected ? 'true' : undefined} className="font-semibold text-ink no-underline after:absolute after:inset-0">
        {report.name}
      </Link>
      <span className="text-label font-medium text-ink-2">{`${shortCadence(report)}${t('alert.s.comma')}${hourLabel(report.hour)} · ${peopleWords(receiving(report))}`}</span>
      <PathLine place={place} />
      {report.paused && <span className="text-label text-muted">{t('report.paused')}</span>}
    </li>
  );
}

/** ArrowUp and ArrowDown walk the rows' names, which are the rows' controls. */
function walkRows(event: KeyboardEvent<HTMLTableSectionElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
    return;
  }
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-row]')];
  const next = rows[rows.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1)];
  if (next !== undefined) {
    event.preventDefault();
    next.focus();
  }
}

interface ReportTableProps {
  reports: readonly ReportSchedule[];
  places: ReadonlyMap<number, DashboardPlace>;
  selectedId: number | null;
  now: Date;
  offset: string;
}

const HEADINGS = ['report.col_report', 'report.col_when', 'report.col_last', 'report.col_next'] as const;

/** The seamed table of reports, one row each; a list of cards on phones. */
export function ReportTable({ reports, places, selectedId, now, offset }: ReportTableProps) {
  const clock = { now, offset };
  return (
    <div className="overflow-hidden rounded-sheet bg-panel">
      <table aria-label={t('report.table_label')} className="w-full table-fixed border-collapse max-phone:hidden">
        <thead>
          <tr className="border-b border-seam text-label text-muted">
            {HEADINGS.map((key, index) => (
              <th key={key} scope="col" className={`${COLUMNS[index] ?? ''} px-3 py-2.5 text-start font-normal first:ps-5 last:pe-5`}>
                {t(key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody onKeyDown={walkRows}>
          {reports.map((report) => (
            <ReportRow key={report.id} report={report} place={places.get(report.dashboard_id)} selected={report.id === selectedId} clock={clock} />
          ))}
        </tbody>
      </table>
      <ul aria-label={t('report.table_label')} className="hidden max-phone:block">
        {reports.map((report) => (
          <ReportCard key={report.id} report={report} place={places.get(report.dashboard_id)} selected={report.id === selectedId} clock={clock} />
        ))}
      </ul>
    </div>
  );
}

/** Five rows in the table's own grid. */
export function ReportTableSkeleton() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className="overflow-hidden rounded-sheet bg-panel">
      {Array.from({ length: 5 }, (_, row) => (
        <div key={row} className="flex border-b border-grid last:border-b-0 max-phone:flex-col max-phone:gap-2">
          {COLUMNS.map((width, column) => (
            <div key={width} className={`${width} flex flex-col gap-2 px-4 py-3.5 phone:px-3 phone:first:ps-5 phone:last:pe-5 max-phone:w-full ${column === 3 ? 'max-phone:hidden' : ''}`}>
              <SkeletonBar className="w-3/4" />
              <SkeletonBar className="w-1/2" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
