import type { Alert, AlertEvent } from '../../../api/types';
import { t } from '../../../i18n';
import { STATE_WORD } from '../../mail/alertState';
import { whenLabel } from '../../mail/alertTime';
import { StateMark } from '../../mail/StateMark';
import { eventLines } from './eventText';

const TONE_STATE = { met: 'met', ok: 'ok', failed: 'failed' } as const;

interface EventListProps {
  alert: Pick<Alert, 'op' | 'limit'>;
  events: readonly AlertEvent[];
  now: Date;
  offset: string;
  /** A manual check in flight shows as a pending line above the history. */
  checking: boolean;
}

const SHOWN = 5;

/** The last five events: a change of state, a message sent, or a check that failed. A check that changed nothing is not recorded. */
export function EventList({ alert, events, now, offset, checking }: EventListProps) {
  return (
    <section className="flex flex-col gap-2 px-4" aria-label={t('alert.events')}>
      <h3 className="text-control font-semibold">{t('alert.events')}</h3>
      <ol className="flex flex-col">
        {checking && (
          <li className="flex flex-col gap-0.5 border-b border-grid py-2.5">
            <span className="flex items-center gap-1.5 text-control text-warn">
              <StateMark state="checking" size={12} />
              {t(STATE_WORD.checking)}
            </span>
            <span className="text-label text-muted">{t('alert.checking_line')}</span>
          </li>
        )}
        {events.slice(0, SHOWN).map((event) => {
          const lines = eventLines(event, alert);
          return (
            <li key={`${event.created_at}-${event.kind}`} className="flex flex-col gap-0.5 border-b border-grid py-2.5 last:border-b-0">
              <span className="flex items-baseline justify-between gap-2">
                <span className="flex items-center gap-1.5 text-control">
                  <StateMark state={TONE_STATE[lines.tone]} size={12} />
                  {lines.title}
                </span>
                <span className="text-label text-muted">
                  {whenLabel(event.created_at, now, offset)}
                  {event.manual && `${t('alert.s.comma')}${t('alert.manual')}`}
                </span>
              </span>
              <span className="text-label text-muted text-pretty">{lines.detail}</span>
            </li>
          );
        })}
        {events.length === 0 && !checking && <li className="py-2 text-label text-muted">{t('alert.events_none')}</li>}
      </ol>
      <p className="text-label-small text-muted text-pretty">{t('alert.events_note')}</p>
    </section>
  );
}
