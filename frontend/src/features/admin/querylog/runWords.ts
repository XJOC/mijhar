import type { LogRun } from '../../../api/queryLog';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { withWhen } from '../../mail/alertTime';
import { when } from './logTime';
import { rowsText, seconds, shortSeconds } from './logWords';

// The sentences of one run's detail.

export function runSentence(run: LogRun): string {
  const values = { time: seconds(run.duration_ms), rows: rowsText(run.row_count), limit: shortSeconds(run.project.query_timeout_ms) };
  return fill(t(`querylog.run_text.${run.status}`), values);
}

/** The log keeps no query text: what can still be said about it, from when the card was last edited. */
export function sqlNote(run: LogRun, now: Date): string {
  if (run.card !== null) {
    // Times are "YYYY-MM-DD HH:MM:SS", which sort as text.
    return run.card.updated_at > run.created_at ? withWhen(t('querylog.sql_note.edited'), when(run.card.updated_at, now)) : t('querylog.sql_note.same');
  }
  if (run.source === 'explorer' || run.source === 'export') {
    return t('querylog.sql_note.table');
  }
  if (run.source === 'question') {
    return t('querylog.sql_note.question');
  }
  return t(run.source === 'editor' ? 'querylog.sql_note.unsaved' : 'querylog.sql_note.no_card');
}
