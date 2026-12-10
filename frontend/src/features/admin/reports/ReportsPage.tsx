import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import type { MailStatus, ReportSchedule } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { CountSegments } from '../../mail/CountSegments';
import { fillLtr } from '../../mail/fillLtr';
import { MailOff } from '../../mail/MailOff';
import { useMailStatus } from '../../mail/useMailStatus';
import { useNow } from '../../public/useNow';
import { InspectorSheet } from '../alerts/InspectorSheet';
import { useIsSheet } from '../alerts/useIsSheet';
import { usePlaces } from './places';
import { InspectorSkeleton, ReportInspector } from './ReportInspector';
import { ReportFilterEmpty, ReportListEmpty, ReportListError } from './ReportListStates';
import { REPORTS_PATH } from './reportPaths';
import { filterReports, sortReports, type ListFilter } from './reportStatus';
import { ReportTable, ReportTableSkeleton } from './ReportTable';
import { useReportList } from './useReportList';

const FILTERS = [
  { id: 'all', label: 'alert.filter_all' },
  { id: 'attention', label: 'report.filter_attention' },
  { id: 'paused', label: 'alert.filter_paused' },
] as const;

function Toolbar({ reports, now, filter, onFilter }: { reports: readonly ReportSchedule[]; now: Date; filter: ListFilter; onFilter: (next: ListFilter) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <CountSegments
        label={t('report.filter_label')}
        value={filter}
        onChange={onFilter}
        options={FILTERS.map((option) => ({ id: option.id, label: t(option.label), count: filterReports(reports, option.id, now).length }))}
      />
      <span className="text-label text-muted max-phone:hidden">{t('report.order_note')}</span>
    </div>
  );
}

function positiveId(raw: string | undefined): number | null {
  const id = Number(raw);
  return raw !== undefined && Number.isSafeInteger(id) && id > 0 ? id : null;
}

function Header({ mail, count }: { mail: UseQueryResult<MailStatus>; count: number | null }) {
  const configured = mail.isSuccess && mail.data.configured;
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex flex-col gap-1.5">
        <h1 id="reports-title" className="text-headline font-semibold">
          {t('admin.reports')}
        </h1>
        {mail.isSuccess && mail.data.configured && <p className="text-label text-muted">{fillLtr(t('report.mail_line'), { from: mail.data.from, offset: mail.data.utc_offset })}</p>}
        {mail.isSuccess && !mail.data.configured && count !== null && count > 0 && <p className="text-label text-muted">{t('report.mail_off_note')}</p>}
      </div>
      {configured ? (
        <Link to={`${REPORTS_PATH}/new`} className={`${buttonClass('primary')} no-underline`}>
          <Icon name="plus" />
          {t('report.new')}
        </Link>
      ) : (
        <Button variant="primary" disabled>
          <Icon name="plus" />
          {t('report.new')}
        </Button>
      )}
    </div>
  );
}

interface ListBodyProps {
  reports: UseQueryResult<ReportSchedule[]>;
  shown: number;
  filter: ListFilter;
  mailOff: boolean;
  table: ReactNode;
  onAll: () => void;
}

/** The four states of the list: loading, the error with its retry, empty, and the data. */
function ListBody({ reports, shown, filter, mailOff, table, onAll }: ListBodyProps) {
  if (reports.isPending) {
    return <ReportTableSkeleton />;
  }
  if (reports.isError) {
    return <ReportListError error={reports.error} onRetry={() => void reports.refetch()} />;
  }
  if (reports.data.length === 0) {
    return mailOff ? <MailOff /> : <ReportListEmpty />;
  }
  return shown === 0 && filter !== 'all' ? <ReportFilterEmpty filter={filter} onAll={onAll} /> : table;
}

/** "التقارير المجدولة": the list in the order of the next send, with the selected report in the inspector (docs/design/schedule.md). */
export function ReportsPage() {
  const navigate = useNavigate();
  const routeId = positiveId(useParams().id);
  const [filter, setFilter] = useState<ListFilter>('all');
  const reports = useReportList();
  const mail = useMailStatus();
  const places = usePlaces();
  const sheet = useIsSheet();
  const now = new Date(useNow());
  const mailOn = mail.isSuccess && mail.data.configured;
  const offset = mail.isSuccess && mail.data.configured ? mail.data.utc_offset : '+00:00';
  const shown = reports.isSuccess ? filterReports(sortReports(reports.data), filter, now) : [];
  // On a wide screen the inspector always shows something: the report in the address, else the first of the list.
  const selectedId = routeId ?? (sheet ? null : (shown[0]?.id ?? null));
  const close = () => void navigate(REPORTS_PATH);
  const inspector =
    selectedId === null ? (
      <p className="px-4 py-6 text-control text-ink-2">{t('report.pick_one')}</p>
    ) : (
      <ReportInspector key={selectedId} id={selectedId} places={places} mailOn={mailOn} now={now} offset={offset} onClose={sheet ? close : undefined} />
    );
  const empty = reports.isSuccess && reports.data.length === 0;

  return (
    <div className={`grid gap-6 ${reports.isError || empty ? '' : 'grid-cols-[minmax(0,1fr)_22.5rem] max-sheet:grid-cols-1'}`}>
      <section className="flex min-w-0 flex-col gap-4" aria-labelledby="reports-title">
        <Header mail={mail} count={reports.data?.length ?? null} />
        {reports.isSuccess && reports.data.length > 0 && <Toolbar reports={reports.data} now={now} filter={filter} onFilter={setFilter} />}
        <ListBody
          reports={reports}
          shown={shown.length}
          filter={filter}
          mailOff={mail.isSuccess && !mail.data.configured}
          onAll={() => setFilter('all')}
          table={<ReportTable reports={shown} places={places} selectedId={selectedId} now={now} offset={offset} />}
        />
      </section>
      {!reports.isError && !empty && !sheet && (
        <aside aria-label={t('report.inspector')} className="sticky top-0 max-h-[calc(100dvh-var(--spacing-topbar)-1rem)] self-start overflow-auto rounded-md border border-seam bg-panel">
          {reports.isPending ? <InspectorSkeleton /> : inspector}
        </aside>
      )}
      {!reports.isError && sheet && routeId !== null && (
        <InspectorSheet label={t('report.inspector')} onClose={close}>
          {inspector}
        </InspectorSheet>
      )}
    </div>
  );
}
