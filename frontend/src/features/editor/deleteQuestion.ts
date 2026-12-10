import type { CardAlerts } from '../../api/types';
import { plural, t } from '../../i18n';

/**
 * What the card's delete confirmation asks. A card's alerts go with it, and an alert that outlived its card would be
 * a silent failure nobody owns, so the question says how many go (docs/design/alerts.md, open question 10).
 */
export function deleteQuestion(alerts: CardAlerts | undefined, saved = false): string {
  // A saved question's card goes from this board alone, and the question stays.
  const asked = t(saved ? 'question.remove_card' : 'widgets.delete_question');
  if (alerts === undefined || alerts.count === 0) {
    return asked;
  }
  return `${asked} ${plural('widgets.delete_alerts', alerts.count, String(alerts.count))}`;
}
