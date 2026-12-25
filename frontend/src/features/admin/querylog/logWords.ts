import type { Attention, LogCard, LogGroup, LogRun, QuerySource, QueryStatus } from '../../../api/queryLog';
import { isMessageKey, plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { formatNumber } from '../../dashboards/charts/format';
import { withWhen } from '../../mail/alertTime';
import { relative, when } from './logTime';
import type { LogViewFilters } from './logView';

// The words of the log in one place: statuses, sources, states and who ran what.

export type Tone = 'quiet' | 'warn' | 'down';

export const FAILED: ReadonlySet<QueryStatus> = new Set(['error', 'timeout', 'blocked']);

export const STATUS_TONE: Record<QueryStatus, Tone> = { ok: 'quiet', truncated: 'warn', error: 'down', timeout: 'down', blocked: 'down' };

const ATTENTION_TONE: Record<Attention, Tone> = { failing: 'down', timeout: 'down', errors: 'down', slow: 'warn', cut: 'warn' };

export const statusWord = (status: QueryStatus) => t(`querylog.status.${status}`);
export const statusHelp = (status: QueryStatus) => t(`querylog.status_help.${status}`);
export const sourceWord = (source: QuerySource) => t(`querylog.source.${source}`);
export const sourceTag = (source: QuerySource) => t(`querylog.tag.${source}`);

/** "0.42" */
export const seconds = (ms: number) => (ms / 1000).toFixed(2);
/** "10" or "2.5": a time limit, which is a round setting. */
export const shortSeconds = (ms: number) => String(Number((ms / 1000).toFixed(2)));

export const runsText = (count: number) => plural('querylog.runs', count, formatNumber(count));
/** The count after "من", which Arabic inflects. */
export const ofRunsText = (count: number) => plural('querylog.of_runs', count, formatNumber(count));
export const rowsText = (count: number) => plural('table.rows', count, formatNumber(count));

/** The list's few words under a status; a code without them shows the status alone. */
export function causeWord(code: string | null): string | null {
  const key = `querylog.cause.${code ?? ''}`;
  return isMessageKey(key) ? t(key) : null;
}

/** The sentence of an error code. The code itself is never shown. */
export function errorSentence(code: string | null): string | null {
  const key = `errors.${code ?? ''}`;
  return isMessageKey(key) ? t(key) : null;
}

/** Who ran it. A run with no user is told by its source: nobody signs in for a link, a report or an alert. */
export function actorName(run: Pick<LogRun, 'user' | 'source'>): string {
  if (run.user !== null) {
    return run.user.name === '' ? run.user.email : run.user.name;
  }
  const { source } = run;
  return source === 'public' || source === 'schedule' || source === 'alert' ? t(`querylog.who.${source}`) : t('querylog.deleted_user');
}

/** What a group or a run is about: a card, or one kind of run without a card. */
export type Subject = { source: null; card: LogCard } | { source: 'dashboard' | 'explorer' | 'editor' | 'export' | 'question'; card: null };

export function runSubject(run: LogRun): Subject {
  if (run.card !== null) {
    return { source: null, card: run.card };
  }
  const { source } = run;
  return { source: source === 'explorer' || source === 'editor' || source === 'export' || source === 'question' ? source : 'dashboard', card: null };
}

/** The key of a run's group, which a listed run does not carry. */
export function runGroupKey(run: LogRun): string {
  const subject = runSubject(run);
  if (subject.card !== null) {
    return `w${String(subject.card.id)}`;
  }
  const prefix = subject.source === 'dashboard' ? 'deleted' : subject.source;
  return `${prefix}:${String(run.project.id)}`;
}

export function subjectTitle(subject: Subject): string {
  if (subject.card !== null) {
    return subject.card.title;
  }
  return t(`querylog.group.${subject.source === 'dashboard' ? 'deleted' : subject.source}`);
}

/** A row that needs no attention claims no more than it knows. */
function calmWord(group: LogGroup): string {
  if (group.source === 'editor') {
    return t('querylog.state.quiet');
  }
  if (group.source === 'dashboard') {
    return t('querylog.state.no_card');
  }
  return t(group.failed > 0 ? 'querylog.state.passing' : 'querylog.state.fine');
}

export function stateOf(group: LogGroup): { word: string; tone: Tone } {
  if (group.state === null) {
    return { word: calmWord(group), tone: 'quiet' };
  }
  return { word: t(`querylog.state.${group.state}`), tone: ATTENTION_TONE[group.state] };
}

/** The muted line under a row's state. */
export function stateLine(group: LogGroup, now: Date): string {
  const at = (key: 'querylog.line.since' | 'querylog.line.latest_timeout' | 'querylog.line.latest_failure', time: string | null) =>
    withWhen(t(key), when(time ?? group.last_run_at, now));
  switch (group.state) {
    case 'failing':
      return at('querylog.line.since', group.streak_started_at);
    case 'timeout':
      return at('querylog.line.latest_timeout', group.last_timeout_at);
    case 'errors':
      return at('querylog.line.latest_timeout', group.last_failure_at);
    case 'slow':
      return t('querylog.line.slow');
    case 'cut':
      return t('querylog.line.cut');
    default: {
      const passing = group.failed > 0 && group.source !== 'editor' && group.source !== 'dashboard';
      return passing ? at('querylog.line.latest_failure', group.last_failure_at) : relative(group.last_run_at, now);
    }
  }
}

/** "آخر 14 تشغيلاً، فشل منها 3": the strip in words. */
export function stripAlt(count: number, failed: number): string {
  return fill(t('querylog.strip_alt'), { runs: plural('querylog.last_runs', count, formatNumber(count)), failed: formatNumber(failed) });
}

/** What "all of them" covers: the filters when any narrows the figures, else the period. */
export function scopeText(view: LogViewFilters, statusNarrows: boolean): string {
  const filtered = view.source.length > 0 || view.user !== null || view.project !== null || (statusNarrows && view.status.length > 0);
  return filtered ? t('querylog.scope_filtered') : t(`querylog.scope.${view.period}`);
}
