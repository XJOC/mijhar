import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { alertsKey, fetchAlerts } from '../../api/alerts';
import { canRetry, errorMessage } from '../../api/errors';
import type { Alert } from '../../api/types';
import { Icon } from '../../components/icons';
import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { cadenceWords, limitWords } from '../mail/alertText';
import { displayState, STATE_WORD } from '../mail/alertState';
import { StateMark } from '../mail/StateMark';
import { useMailStatus } from '../mail/useMailStatus';
import { alertPath } from './alertLinks';
import type { AlertTool } from './cardTools';
import { fill } from './drill';

const ROW =
  'flex w-full items-start justify-between gap-3 rounded-sm px-3 py-2 text-start text-control text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-panel hover:text-ink focus-visible:bg-panel';

function AlertRow({ alert }: { alert: Alert }) {
  const state = displayState(alert);
  return (
    <Link to={alertPath(alert.id)} className={ROW}>
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium text-ink">{alert.name}</span>
        <span className="text-label-small text-muted">
          {limitWords(alert)}
          {t('alert.s.comma')}
          {cadenceWords(alert)}
        </span>
      </span>
      <span className="mt-1 flex shrink-0 items-center gap-1.5 text-label-small text-ink-2">
        <StateMark state={state} size={10} />
        {t(STATE_WORD[state])}
      </span>
    </Link>
  );
}

function NewItem({ tool }: { tool: AlertTool }) {
  const mail = useMailStatus();
  const off = mail.isSuccess && !mail.data.configured;
  const body = (
    <>
      <Icon name="plus" size={15} className="mt-1 shrink-0" />
      <span className="flex min-w-0 flex-col">
        <span className="font-medium text-ink">{t('alert.bell_new')}</span>
        <span className="text-label-small text-muted">{off ? t('alert.bell_mail_off') : tool.filtersNote}</span>
      </span>
    </>
  );
  return off ? (
    <button type="button" disabled className={`${ROW} cursor-not-allowed justify-start opacity-70`}>
      {body}
    </button>
  ) : (
    <Link to={tool.newTo} className={`${ROW} justify-start`}>
      {body}
    </Link>
  );
}

/**
 * What the bell lists: this card's alerts, then "تنبيه جديد". It asks for the list only when it is drawn, which is
 * when the menu opens, so a board of cards makes no request of its own for alerts.
 */
export function AlertRows({ tool }: { tool: AlertTool }) {
  const alerts = useQuery({ queryKey: alertsKey(tool.widgetId), queryFn: ({ signal }) => fetchAlerts(tool.widgetId, signal) });
  return (
    <div className="flex flex-col">
      <p className="px-3 pt-1.5 pb-1 text-label text-muted">{fill(t('alert.bell_heading'), { card: tool.cardTitle })}</p>
      {alerts.isPending && (
        <div role="status" aria-label={t('state.loading')} className="flex flex-col gap-2.5 px-3 py-2.5">
          <SkeletonBar className="w-2/3" />
          <SkeletonBar className="w-1/2" />
        </div>
      )}
      {alerts.isError && (
        <div role="alert" className="flex flex-col items-start gap-2 px-3 py-2 text-label text-ink-2">
          <p>{errorMessage(alerts.error)}</p>
          {canRetry(alerts.error) && (
            <button type="button" onClick={() => void alerts.refetch()} className="text-accent-text underline">
              {t('action.retry')}
            </button>
          )}
        </div>
      )}
      {alerts.isSuccess && alerts.data.length === 0 && <p className="px-3 py-2 text-label text-ink-2">{t('alert.bell_none')}</p>}
      {alerts.isSuccess && alerts.data.map((alert) => <AlertRow key={alert.id} alert={alert} />)}
      <hr className="mx-1.5 my-1 border-seam" />
      <NewItem tool={tool} />
    </div>
  );
}
