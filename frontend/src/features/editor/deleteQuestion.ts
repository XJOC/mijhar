import type { CardAlerts } from '../../api/types';
import { plural, t } from '../../i18n';

/**
 * What the card's delete confirmation asks. A card's alerts go with it, and an alert that outlived its card would be
 * a silent failure nobody owns, so the question says how many go (docs/design/alerts.md, open question 10).
 */
export function deleteQuestion(alerts: CardAlerts | undefined): string {
  if (alerts === undefined || alerts.count === 0) {
    return t('widgets.delete_question');
  }
  return `${t('widgets.delete_question')} ${plural('widgets.delete_alerts', alerts.count, String(alerts.count))}`;
}
