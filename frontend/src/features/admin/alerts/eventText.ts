import type { Alert, AlertEvent } from '../../../api/types';
import { codeMessage } from '../../../api/errors';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { shownNumber } from '../../mail/alertText';

export interface EventLines {
  title: string;
  /** The state the event moved the alert to, for the mark beside it. */
  tone: 'met' | 'ok' | 'failed';
  detail: string;
}

function reached(event: AlertEvent): string {
  const sent = fill(t('alert.ev.sent'), { sent: String(event.sent_count), total: String(event.recipient_count) });
  const rejected = event.rejected_user_ids.length;
  return rejected === 0 ? sent : `${sent}${t('alert.s.comma')}${plural('alert.ev.rejected', rejected, String(rejected))}`;
}

function firedDetail(event: AlertEvent, alert: Pick<Alert, 'op' | 'limit'>): string {
  const value = shownNumber(event.value ?? '');
  const stand =
    alert.op === 'rows' || alert.limit === null
      ? plural('alert.ev.rows', Number(event.value), value)
      : fill(t(alert.op === 'gt' ? 'alert.ev.over_limit' : 'alert.ev.under_limit'), { value, limit: shownNumber(alert.limit) });
  return `${stand}. ${reached(event)}`;
}

/**
 * An event as the inspector writes it: a change of state, a message sent, or a check that failed. A failed
 * check says its cause in words; a code the screen has no words for reads as the generic error, never as the code.
 */
export function eventLines(event: AlertEvent, alert: Pick<Alert, 'op' | 'limit'>): EventLines {
  switch (event.kind) {
    case 'fired':
      return { title: t('alert.ev.fired'), tone: 'met', detail: firedDetail(event, alert) };
    case 'reminded':
      return { title: t('alert.ev.reminded'), tone: 'met', detail: firedDetail(event, alert) };
    case 'recovered':
      return { title: t('alert.ev.recovered'), tone: 'ok', detail: fill(t('alert.ev.recovered_detail'), { value: shownNumber(event.value ?? '') }) };
    case 'failed':
      return { title: t('alert.ev.failed'), tone: 'failed', detail: codeMessage(event.error_code) };
    case 'resumed':
      return { title: t('alert.ev.resumed'), tone: 'ok', detail: fill(t('alert.ev.resumed_detail'), { value: shownNumber(event.value ?? '') }) };
  }
}
