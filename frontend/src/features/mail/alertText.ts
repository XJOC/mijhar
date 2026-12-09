import type { Alert } from '../../api/types';
import { t } from '../../i18n';
import { formatNumber, isDecimalText } from '../dashboards/charts/format';
import { hourLabel } from './alertTime';

/** A number the server sent as text, with thousands separators; text that is not a number stays as it is. */
export function shownNumber(text: string): string {
  return isDecimalText(text) ? formatNumber(text) : text;
}

/** "فوق 50", "تحت 50", or "تظهر صفوف": the condition without the card. */
export function limitWords(alert: Pick<Alert, 'op' | 'limit'>): string {
  if (alert.op === 'rows' || alert.limit === null) {
    return t('alert.op_rows');
  }
  return `${alert.op === 'gt' ? t('alert.op_above') : t('alert.op_below')} ${shownNumber(alert.limit)}`;
}

/** "كل ساعة", or "يومياً، 8:00 ص". */
export function cadenceWords(alert: Pick<Alert, 'frequency' | 'hour'>): string {
  return alert.frequency === 'hourly' || alert.hour === null ? t('alert.s.hourly') : `${t('alert.cadence_daily')}${t('alert.s.comma')}${hourLabel(alert.hour)}`;
}
