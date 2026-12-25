import { Link } from 'react-router';

import type { Alert } from '../../../api/types';
import { SkeletonBar } from '../../../components/Skeleton';
import { inside, plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { alertPath } from '../../dashboards/alertLinks';
import { displayState, STATE_WORD } from '../../mail/alertState';
import { agoLabel, whenLabel, withWhen } from '../../mail/alertTime';
import { cadenceWords, limitWords, shownNumber } from '../../mail/alertText';
import { conditionHolds } from '../../mail/trackGeometry';
import { LimitTrack, trackSentence } from '../../mail/LimitTrack';
import { StateMark } from '../../mail/StateMark';
import { folderOf } from '../../workspace/treeModel';
import type { DashboardPlace } from './cardIndex';

// The one grid of the table and of its skeleton, so nothing moves when the data arrives.
const COLUMNS = ['w-[26.5%]', 'w-[29%]', 'w-[20%]', 'w-[24.5%]'] as const;
const CELL = 'px-3 py-3 align-top text-start first:ps-5 last:pe-5';
const FIGURE = 'font-figure text-figure-lg font-medium';

interface Clock {
  now: Date;
  offset: string;
}

/** "الطلبات اليومية" under the name; the folder and the dashboard come from the workspace tree once it has loaded. */
function PathLine({ place }: { place: DashboardPlace | undefined }) {
  return (
    <span className="text-label text-muted">
      {place === undefined ? ' ' : `${folderOf(place.path).name} › ${place.dashboard.title}`}
    </span>
  );
}

/** The number and its limit, with the track under them; a failed check has no number, so no track (The Failed-Check-Is-Loud Rule). */
function NumberCell({ alert, clock }: { alert: Alert; clock: Clock }) {
  const state = displayState(alert);
  const dim = state === 'paused';
  if (alert.last_value === null || state === 'failed') {
    const known =
      alert.last_value !== null && alert.last_checked_at !== null
        ? withWhen(t('alert.last_known'), whenLabel(alert.last_checked_at, clock.now, clock.offset), { value: shownNumber(alert.last_value) })
        : t('alert.not_checked');
    return (
      <div className="flex flex-col gap-1">
        <span className={`${FIGURE} text-muted`}>{t('alert.no_number')}</span>
        <span className="text-label text-muted">{known}</span>
      </div>
    );
  }
  if (alert.op === 'rows' || alert.limit === null) {
    return (
      <div className={`flex flex-col gap-1 ${dim ? 'opacity-60' : ''}`}>
        <span className={FIGURE}>{plural('alert.ev.rows', Number(alert.last_value), shownNumber(alert.last_value))}</span>
        <span className="text-label text-muted">{t('alert.limit_none')}</span>
      </div>
    );
  }
  const value = Number(alert.last_value);
  const limit = Number(alert.limit);
  return (
    <div className="flex flex-col gap-2">
      <span className="flex flex-wrap items-baseline justify-between gap-x-2.5">
        <span className={FIGURE} dir="ltr">
          {shownNumber(alert.last_value)}
        </span>
        <span className="text-label whitespace-nowrap text-muted">{limitWords(alert)}</span>
      </span>
      {Number.isFinite(value) && Number.isFinite(limit) && (
        <LimitTrack
          value={value}
          limit={limit}
          op={alert.op}
          dim={dim}
          label={trackSentence(shownNumber(alert.last_value), shownNumber(alert.limit), alert.op, conditionHolds(value, limit, alert.op))}
        />
      )}
    </div>
  );
}

function StateCell({ alert, clock }: { alert: Alert; clock: Clock }) {
  const state = displayState(alert);
  return (
    <div className="flex flex-col gap-1">
      <span className={`flex items-start gap-1.5 text-control ${state === 'failed' ? 'font-medium text-down' : state === 'met' ? 'font-medium text-warn' : 'text-ink-2'}`}>
        <StateMark state={state} size={12} className="mt-1.5" />
        {t(STATE_WORD[state])}
      </span>
      {alert.state_since !== null && state !== 'new' && (
        <span className="text-label text-muted">{withWhen(t('alert.since'), whenLabel(alert.state_since, clock.now, clock.offset))}</span>
      )}
    </div>
  );
}

function CheckCell({ alert, clock }: { alert: Alert; clock: Clock }) {
  return (
    <div className="flex flex-col gap-1 text-ink-2">
      <span className="text-control">{cadenceWords(alert)}</span>
      <span className="text-label text-muted">{alert.last_checked_at === null ? t('alert.never_checked') : fill(t('alert.checked_ago'), { ago: inside(agoLabel(alert.last_checked_at, clock.now)) })}</span>
    </div>
  );
}

interface RowProps {
  alert: Alert;
  place: DashboardPlace | undefined;
  selected: boolean;
  clock: Clock;
}

function AlertRow({ alert, place, selected, clock }: RowProps) {
  return (
    <tr aria-selected={selected} className="border-b border-grid last:border-b-0 hover:bg-panel-2 aria-selected:bg-nav-on">
      <td className={CELL}>
        <Link to={alertPath(alert.id)} aria-current={selected ? 'true' : undefined} className="block font-semibold text-balance text-ink no-underline">
          {alert.name}
        </Link>
        <PathLine place={place} />
      </td>
      <td className={CELL}>
        <NumberCell alert={alert} clock={clock} />
      </td>
      <td className={CELL}>
        <StateCell alert={alert} clock={clock} />
      </td>
      <td className={`${CELL} @max-[700px]:hidden`}>
        <CheckCell alert={alert} clock={clock} />
      </td>
    </tr>
  );
}

/** A phone's row: the state first, because the admin is asking whether anything is over. It opens from anywhere on it. */
function AlertCard({ alert, place, selected, clock }: RowProps) {
  const state = displayState(alert);
  return (
    <li aria-selected={selected} className="relative flex flex-col gap-2 border-b border-grid px-4 py-3 last:border-b-0 aria-selected:bg-nav-on">
      <span className="flex items-center justify-between gap-2 text-label">
        <span className={`flex items-center gap-1.5 ${state === 'failed' ? 'font-medium text-down' : state === 'met' ? 'font-medium text-warn' : 'text-ink-2'}`}>
          <StateMark state={state} size={12} />
          {t(STATE_WORD[state])}
        </span>
        {alert.state_since !== null && state !== 'new' && <span className="text-muted">{withWhen(t('alert.since'), whenLabel(alert.state_since, clock.now, clock.offset))}</span>}
      </span>
      <Link to={alertPath(alert.id)} aria-current={selected ? 'true' : undefined} className="font-semibold text-ink no-underline after:absolute after:inset-0">
        {alert.name}
      </Link>
      <NumberCell alert={alert} clock={clock} />
      <PathLine place={place} />
      <span className="text-label text-muted">{fill(t('alert.with_people'), { cadence: cadenceWords(alert), people: plural('alert.people', alert.recipients.length, String(alert.recipients.length)) })}</span>
    </li>
  );
}

interface AlertTableProps {
  alerts: readonly Alert[];
  /** By dashboard id. */
  places: ReadonlyMap<number, DashboardPlace>;
  selectedId: number | null;
  now: Date;
  offset: string;
}

/** The seamed table of alerts, one row each; a list of cards on phones. */
export function AlertTable({ alerts, places, selectedId, now, offset }: AlertTableProps) {
  const clock = { now, offset };
  return (
    <div className="@container overflow-hidden rounded-sheet bg-panel">
      <table aria-label={t('alert.table_label')} className="w-full table-fixed border-collapse max-phone:hidden">
        <thead>
          <tr className="border-b border-seam text-label text-muted">
            {(['alert.col_alert', 'alert.col_number', 'alert.col_state', 'alert.col_check'] as const).map((key, index) => (
              <th key={key} scope="col" className={`${COLUMNS[index] ?? ''} px-3 py-2.5 text-start font-normal first:ps-5 last:pe-5 ${index === 3 ? '@max-[700px]:hidden' : ''}`}>
                {t(key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {alerts.map((alert) => (
            <AlertRow key={alert.id} alert={alert} place={places.get(alert.dashboard_id)} selected={alert.id === selectedId} clock={clock} />
          ))}
        </tbody>
      </table>
      <ul aria-label={t('alert.table_label')} className="hidden max-phone:block">
        {alerts.map((alert) => (
          <AlertCard key={alert.id} alert={alert} place={places.get(alert.dashboard_id)} selected={alert.id === selectedId} clock={clock} />
        ))}
      </ul>
    </div>
  );
}

/** Five rows in the table's own grid, with a bar where the track goes. */
export function AlertTableSkeleton() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className="overflow-hidden rounded-sheet bg-panel">
      {Array.from({ length: 5 }, (_, row) => (
        <div key={row} className="flex border-b border-grid last:border-b-0 max-phone:flex-col max-phone:gap-2">
          {COLUMNS.map((width, column) => (
            <div key={width} className={`${width} flex flex-col gap-2 px-4 py-3.5 phone:px-3 phone:first:ps-5 phone:last:pe-5 max-phone:w-full ${column === 3 ? 'max-phone:hidden' : ''}`}>
              <SkeletonBar className={column === 1 ? 'h-2 w-full' : 'w-3/4'} />
              {column !== 1 && <SkeletonBar className="w-1/2" />}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
