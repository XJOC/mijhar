import type { LogGroup } from '../../../api/queryLog';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { formatNumber } from '../../dashboards/charts/format';
import { parseServerTime } from '../../mail/alertTime';
import { when } from './logTime';
import { ofRunsText, seconds, shortSeconds } from './logWords';

// The sentence that explains a group's state with its own figures.

const SOON_MS = 6 * 60 * 60 * 1000;

function failing(group: LogGroup, now: Date): string {
  const first = fill(t('querylog.verdict.failing'), { when: when(group.streak_started_at ?? group.last_run_at, now), count: formatNumber(group.streak) });
  const last = group.last_ok_at === null ? t('querylog.verdict.never_ok') : fill(t('querylog.verdict.last_ok'), { when: when(group.last_ok_at, now) });
  return `${first} ${last}`;
}

function timingOut(group: LogGroup, now: Date): string {
  const first = fill(t('querylog.verdict.timeout'), {
    timeouts: formatNumber(group.timeouts),
    runs: ofRunsText(group.runs),
    when: when(group.last_timeout_at ?? group.last_run_at, now),
    limit: shortSeconds(group.project.query_timeout_ms),
  });
  return group.avg_ok_ms === null ? first : `${first} ${fill(t('querylog.verdict.timeout_avg'), { avg: seconds(group.avg_ok_ms) })}`;
}

function erroring(group: LogGroup, now: Date): string {
  return fill(t('querylog.verdict.errors'), {
    errors: formatNumber(group.errors),
    runs: ofRunsText(group.runs),
    when: when(group.last_failure_at ?? group.last_run_at, now),
    after: group.streak === 0 ? t('querylog.verdict.recovered') : '',
  });
}

function slow(group: LogGroup): string {
  const limit = group.project.query_timeout_ms;
  const first = fill(t('querylog.verdict.slow'), { avg: seconds(group.avg_ok_ms ?? 0), half: shortSeconds(limit / 2), limit: shortSeconds(limit) });
  return group.card === null ? first : `${first} ${t('querylog.verdict.slow_card')}`;
}

function calm(group: LogGroup, now: Date, scope: string): string {
  if (group.failed === 0) {
    return fill(t('querylog.verdict.fine'), { scope });
  }
  return fill(t(group.streak === 0 ? 'querylog.verdict.passing' : 'querylog.verdict.passing_open'), {
    failed: formatNumber(group.failed),
    runs: ofRunsText(group.runs),
    when: when(group.last_failure_at ?? group.last_run_at, now),
  });
}

/** `scope` is what "all its runs" covers: the period, or the filters. */
export function groupVerdict(group: LogGroup, now: Date, scope: string): string {
  if (group.source === 'editor') {
    return t('querylog.verdict.editor');
  }
  switch (group.state) {
    case 'failing':
      return failing(group, now);
    case 'timeout':
      return timingOut(group, now);
    case 'errors':
      return erroring(group, now);
    case 'slow':
      return slow(group);
    case 'cut':
      return fill(t('querylog.verdict.cut'), { cut: formatNumber(group.truncated), runs: ofRunsText(group.runs) });
    default:
      return calm(group, now, scope);
  }
}

/** When the card was edited, if a failing streak began shortly after: the likely cause. */
export function editBeforeStreak(group: LogGroup): string | null {
  if (group.card === null || group.state !== 'failing' || group.streak_started_at === null) {
    return null;
  }
  const gap = parseServerTime(group.streak_started_at).getTime() - parseServerTime(group.card.updated_at).getTime();
  return gap >= 0 && gap < SOON_MS ? group.card.updated_at : null;
}
