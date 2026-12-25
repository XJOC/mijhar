import type { LogFilters, LogGroup, QuerySource } from '../../../api/queryLog';
import { plural, t } from '../../../i18n';
import { joinList } from '../../../i18n/list';
import { fill } from '../../dashboards/drill';
import { withWhen } from '../../mail/alertTime';
import { formatNumber } from '../../dashboards/charts/format';
import { CHART_TYPE_LABEL } from '../../editor/chartTypes';
import { DetailActions, DetailHead, ErrorBox, Meta, Note } from './DetailParts';
import { editBeforeStreak, groupVerdict } from './groupVerdict';
import { when } from './logTime';
import { errorSentence, seconds, shortSeconds, sourceWord, stateOf, subjectTitle } from './logWords';
import { Dot, Figures } from './marks';
import { RecentRuns } from './RecentRuns';
import { StripBlock } from './StripBlock';
import { useCardPath } from './useCardPath';

interface GroupDetailProps {
  group: LogGroup;
  /** The filters of the page, the status left out. */
  filters: LogFilters;
  /** What "all its runs" covers: the period, or the filters. */
  scope: string;
  now: Date;
  onPickRun: (runId: number) => void;
  onAllRuns: () => void;
  onClose: (() => void) | undefined;
}

function Sub({ group }: { group: LogGroup }) {
  const cardPath = useCardPath();
  const { card } = group;
  if (card === null) {
    // Deleted cards and filter lists were both run by dashboards.
    return `${sourceWord(group.source)} · ${group.project.name}`;
  }
  const kind = card.chart_type === 'text' || card.chart_type === 'heading' ? null : t(CHART_TYPE_LABEL[card.chart_type]);
  return kind === null ? cardPath(card) : `${kind} · ${cardPath(card)}`;
}

/** The three commonest errors, each as its sentence with how often it happened. */
function Causes({ codes }: { codes: Record<string, number> }) {
  const causes = Object.entries(codes)
    .sort(([, a], [, b]) => b - a)
    .flatMap(([code, count]) => {
      const sentence = errorSentence(code);
      return sentence === null ? [] : [{ sentence, count }];
    })
    .slice(0, 3);
  if (causes.length === 0) {
    return null;
  }
  return (
    <ErrorBox>
      {causes.map(({ sentence, count }) => (
        <div key={sentence} className="flex items-baseline justify-between gap-3">
          <p>{sentence}</p>
          <span className="shrink-0 text-label-small whitespace-nowrap text-muted">
            <Figures text={plural('querylog.times', count, formatNumber(count))} small />
          </span>
        </div>
      ))}
    </ErrorBox>
  );
}

const NOTES = {
  explorer: 'querylog.explorer_note',
  export: 'querylog.export_note',
  question: 'querylog.question_note',
  dashboard: 'querylog.verdict.no_card',
  editor: null,
} as const;

function GroupNotes({ group, now }: { group: LogGroup; now: Date }) {
  const edited = editBeforeStreak(group);
  const note = group.card === null ? NOTES[group.source] : null;
  return (
    <>
      {edited !== null && (
        <Note icon="edit" warn>
          <Figures text={withWhen(t('querylog.edited_note'), when(edited, now))} small />
        </Note>
      )}
      {note !== null && <Note icon="info">{t(note)}</Note>}
    </>
  );
}

function sourcesText(sources: Partial<Record<QuerySource, number>>): string {
  const used = (Object.entries(sources) as [QuerySource, number][]).sort(([, a], [, b]) => b - a);
  return joinList(used.map(([source, count]) => `${sourceWord(source)} ${formatNumber(count)}`));
}

function figures(group: LogGroup) {
  const time = (ms: number) => <Figures text={fill(t('querylog.seconds'), { time: seconds(ms) })} small />;
  const count = (value: number) => <span className="font-figure text-figure">{formatNumber(value)}</span>;
  return [
    [t('querylog.meta.runs'), count(group.runs)],
    [t('querylog.meta.failed'), count(group.failed)],
    [t('querylog.meta.avg'), group.avg_ok_ms === null ? '—' : time(group.avg_ok_ms)],
    [t('querylog.meta.max'), time(group.max_ms)],
    [t('querylog.meta.users'), count(group.users)],
    [t('querylog.meta.sources'), <Figures key="sources" text={sourcesText(group.sources)} small />],
    [t('querylog.meta.limit'), <Figures key="limit" text={fill(t('querylog.seconds'), { time: shortSeconds(group.project.query_timeout_ms) })} small />],
  ] as const;
}

/** One card's, or one kind's, state with its causes, its actions, its history and its figures. */
export function GroupDetail({ group, filters, scope, now, onPickRun, onAllRuns, onClose }: GroupDetailProps) {
  const { word, tone } = stateOf(group);
  return (
    <>
      <DetailHead title={subjectTitle(group)} sub={<Sub group={group} />} onClose={onClose} />
      <div className="grid gap-1.5">
        <Dot tone={tone} className="justify-self-start font-medium">
          {word}
        </Dot>
        <p className="text-control text-ink-2 text-pretty">
          <Figures text={groupVerdict(group, now, scope)} />
        </p>
      </div>
      <Causes codes={group.error_codes} />
      <GroupNotes group={group} now={now} />
      <DetailActions subject={group} databaseId={group.project.id} />
      <StripBlock
        heading={plural('querylog.last_runs', group.strip.length, formatNumber(group.strip.length))}
        strip={group.strip}
        limit={group.project.query_timeout_ms}
        now={now}
        editedAt={group.card?.updated_at ?? null}
        onPick={onPickRun}
      />
      <Meta rows={figures(group)} />
      <RecentRuns filters={{ ...filters, group: group.key }} total={group.runs} now={now} onPick={onPickRun} onAll={onAllRuns} />
    </>
  );
}
