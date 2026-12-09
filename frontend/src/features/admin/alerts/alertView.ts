import type { Alert, DashboardFilter } from '../../../api/types';
import { fill } from '../../dashboards/drill';
import { codeMessage } from '../../../api/errors';
import { t } from '../../../i18n';
import { shownNumber } from '../../mail/alertText';
import { conditionHolds } from '../../mail/trackGeometry';
import { isNumberCard, type AlertDraft, type CardRef } from './alertDraft';
import { alertSentence, filterWords, type Part } from './alertSentence';
import { distance } from './alertOrder';
import type { CardPlace } from './cardIndex';

/**
 * How far the number is from its limit, in a word and a gap, never a sign (a sign moves to the wrong side in a
 * mail client's right-to-left text): "فوق الحد بـ 7", "أقل من الحد بـ 2". Null where there is no number or no limit.
 */
export function distanceWords(alert: Pick<Alert, 'op' | 'limit' | 'last_value'>): { text: string; holds: boolean } | null {
  if (alert.op === 'rows' || alert.limit === null || alert.last_value === null) {
    return null;
  }
  const gap = distance(alert.last_value, alert.limit);
  if (gap === null) {
    return null;
  }
  const value = Number(alert.last_value);
  const limit = Number(alert.limit);
  if (value === limit) {
    return { text: t('alert.at_limit'), holds: false };
  }
  const holds = conditionHolds(value, limit, alert.op);
  const key = alert.op === 'gt' ? (holds ? 'alert.over_by' : 'alert.short_by') : holds ? 'alert.under_by' : 'alert.above_by';
  return { text: fill(t(key), { gap: shownNumber(gap) }), holds };
}

/** The alert's one sentence. Until the card is known the alert's own name stands in for the card's title. */
export function sentenceOf(alert: Alert, place: CardPlace | undefined): Part[] {
  const column = 'column' in alert.value ? alert.value.column : null;
  const pick = 'pick' in alert.value ? alert.value.pick : 'last';
  return alertSentence({
    cardTitle: place?.card.title ?? alert.name,
    column,
    pick,
    op: alert.op,
    limit: alert.limit ?? '',
    people: alert.recipients.filter((recipient) => !recipient.left).length,
    filters: filterWords(place?.view.filters ?? [], alert.filters),
    frequency: alert.frequency,
    hour: alert.hour,
    repeat: alert.repeat,
    paused: alert.paused,
  });
}

/** What a manual check found, said under the number: the value and whether the condition holds, or why it failed. */
export function checkResult(alert: Pick<Alert, 'state' | 'last_value' | 'last_error_code'>): string {
  if (alert.state === 'failed') {
    return fill(t('alert.check_failed_result'), { cause: codeMessage(alert.last_error_code) });
  }
  const verdict = alert.state === 'met' ? t('alert.verdict_holds') : t('alert.verdict_not');
  return fill(t('alert.check_result'), { value: shownNumber(alert.last_value ?? ''), verdict });
}

/** The sentence under the editor's title, from the draft as it stands; it is re-written at every change. */
export function draftSentence(draft: AlertDraft, card: CardRef | null, defs: readonly DashboardFilter[]): Part[] {
  const watchesColumn = card !== null && !isNumberCard(card.chart_type) && draft.op !== 'rows' && draft.column !== '';
  return alertSentence({
    cardTitle: card?.title ?? t('alert.card_unknown'),
    column: watchesColumn ? draft.column : null,
    pick: draft.pick,
    op: draft.op,
    limit: draft.limit,
    people: draft.recipients.length,
    filters: filterWords(defs, draft.filters),
    frequency: draft.frequency,
    hour: draft.frequency === 'daily' ? draft.hour : null,
    repeat: draft.repeat,
    paused: draft.paused,
  });
}
