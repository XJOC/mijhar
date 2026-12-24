import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { alertsKey, fetchAlerts } from '../../../api/alerts';
import type { Alert, MailStatus } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import { formatNumber } from '../../dashboards/charts/format';
import { fillLtr } from '../../mail/fillLtr';
import { MailOff } from '../../mail/MailOff';
import { useMailStatus } from '../../mail/useMailStatus';
import { useNow } from '../../public/useNow';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { alertCounts, filterAlerts, sortAlerts, type ListFilter } from './alertOrder';
import { AlertInspector, InspectorSkeleton } from './AlertInspector';
import { FilterEmpty, ListEmpty, ListError } from './AlertListStates';
import { AlertTable, AlertTableSkeleton } from './AlertTable';
import { placesByDashboard } from './cardIndex';
import { InspectorSheet } from './InspectorSheet';
import { useIsSheet } from './useIsSheet';

const FILTERS: readonly { id: ListFilter; label: MessageKey }[] = [
  { id: 'all', label: 'alert.filter_all' },
  { id: 'met', label: 'alert.filter_met' },
  { id: 'failed', label: 'alert.filter_failed' },
  { id: 'paused', label: 'alert.filter_paused' },
];

function Toolbar({ counts, filter, onFilter }: { counts: Record<ListFilter, number>; filter: ListFilter; onFilter: (next: ListFilter) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div role="group" aria-label={t('alert.filter_label')} className="flex rounded-md border border-seam bg-panel p-0.75 max-phone:w-full">
        {FILTERS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={filter === option.id}
            onClick={() => onFilter(option.id)}
            className="inline-flex h-option items-center gap-1.5 rounded-sm px-2.5 text-control text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:ring-1 aria-pressed:ring-seam-strong aria-pressed:ring-inset max-phone:h-field max-phone:flex-1 max-phone:justify-center"
          >
            {t(option.label)}
            <span className="font-figure text-figure-small">{formatNumber(counts[option.id])}</span>
          </button>
        ))}
      </div>
      <span className="text-label text-muted max-phone:hidden">{t('alert.order_note')}</span>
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
        <h1 id="alerts-title" className="text-headline font-semibold">
          {t('alert.title')}
        </h1>
        {mail.isSuccess && mail.data.configured && <p className="text-label text-muted">{fillLtr(t('alert.mail_line'), { from: mail.data.from, offset: mail.data.utc_offset })}</p>}
        {mail.isSuccess && !mail.data.configured && count !== null && count > 0 && <p className="text-label text-muted">{t('alert.mail_off_note')}</p>}
      </div>
      {configured ? (
        <Link to="/settings/alerts/new" className={`${buttonClass('primary')} no-underline`}>
          <Icon name="plus" />
          {t('alert.new')}
        </Link>
      ) : (
        <Button variant="primary" disabled>
          <Icon name="plus" />
          {t('alert.new')}
        </Button>
      )}
    </div>
  );
}

interface ListBodyProps {
  alerts: UseQueryResult<Alert[]>;
  shown: readonly Alert[];
  filter: ListFilter;
  mailConfigured: boolean | null;
  table: ReactNode;
  onAll: () => void;
}

/** The four states of the list: loading, the error with its retry, empty, and the data. */
function ListBody({ alerts, shown, filter, mailConfigured, table, onAll }: ListBodyProps) {
  if (alerts.isPending) {
    return <AlertTableSkeleton />;
  }
  if (alerts.isError) {
    return <ListError error={alerts.error} onRetry={() => void alerts.refetch()} />;
  }
  if (alerts.data.length === 0) {
    return mailConfigured === false ? <MailOff /> : <ListEmpty />;
  }
  return shown.length === 0 && filter !== 'all' ? <FilterEmpty filter={filter} onAll={onAll} /> : table;
}

/** "التنبيهات": the list of numbers on limit tracks, with the selected alert in the inspector (docs/design/alerts.md). */
export function AlertsPage() {
  const navigate = useNavigate();
  const routeId = positiveId(useParams().id);
  const [filter, setFilter] = useState<ListFilter>('all');
  const alerts = useQuery({ queryKey: alertsKey(null), queryFn: ({ signal }) => fetchAlerts(null, signal) });
  const mail = useMailStatus();
  const places = placesByDashboard(useWorkspaceTree().data);
  const sheet = useIsSheet();
  const now = new Date(useNow());
  const mailOn = mail.isSuccess && mail.data.configured;
  const offset = mail.isSuccess && mail.data.configured ? mail.data.utc_offset : '+00:00';
  const sorted = alerts.isSuccess ? sortAlerts(alerts.data) : [];
  const shown = filterAlerts(sorted, filter);
  // On a wide screen the inspector always shows something: the alert in the address, else the first of the list.
  const selectedId = routeId ?? (sheet ? null : (shown[0]?.id ?? null));
  const selected = alerts.data?.find((alert) => alert.id === selectedId);
  const close = () => void navigate('/settings/alerts');
  const inspector =
    selectedId === null ? (
      <p className="px-4 py-6 text-control text-ink-2">{t('alert.pick_one')}</p>
    ) : (
      <AlertInspector id={selectedId} place={selected === undefined ? undefined : places.get(selected.dashboard_id)} mailOn={mailOn} now={now} offset={offset} onClose={sheet ? close : undefined} />
    );

  return (
    <div className={`grid gap-6 ${alerts.isError ? '' : 'grid-cols-[minmax(0,1fr)_22.5rem] max-sheet:grid-cols-1'}`}>
      <section className="flex min-w-0 flex-col gap-4" aria-labelledby="alerts-title">
        <Header mail={mail} count={alerts.data?.length ?? null} />
        {alerts.isSuccess && alerts.data.length > 0 && <Toolbar counts={alertCounts(sorted)} filter={filter} onFilter={setFilter} />}
        <ListBody
          alerts={alerts}
          shown={shown}
          filter={filter}
          mailConfigured={mail.isSuccess ? mail.data.configured : null}
          onAll={() => setFilter('all')}
          table={<AlertTable alerts={shown} places={places} selectedId={selectedId} now={now} offset={offset} />}
        />
      </section>
      {!alerts.isError && !sheet && (
        <aside aria-label={t('alert.inspector')} className="sticky top-0 max-h-[calc(100dvh-var(--spacing-topbar)-1rem)] self-start overflow-auto rounded-md border border-seam bg-panel">
          {alerts.isPending ? <InspectorSkeleton /> : inspector}
        </aside>
      )}
      {!alerts.isError && sheet && routeId !== null && <InspectorSheet onClose={close}>{inspector}</InspectorSheet>}
    </div>
  );
}
