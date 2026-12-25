import type { LogAround, LogRun } from '../../../api/queryLog';
import { ErrorState } from '../../../components/ErrorState';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { withWhen } from '../../mail/alertTime';
import { formatNumber } from '../../dashboards/charts/format';
import { DetailActions, DetailHead, ErrorBox, Meta, Note } from './DetailParts';
import { InspectorSkeleton } from './LogStates';
import { fullTime, runStamp } from './logTime';
import { actorName, errorSentence, runSubject, seconds, shortSeconds, sourceWord, STATUS_TONE, statusWord, subjectTitle } from './logWords';
import { Dot, Figures } from './marks';
import { runSentence, sqlNote } from './runWords';
import { StripBlock } from './StripBlock';
import { useRunAround } from './useLogData';

interface RunDetailProps {
  id: number;
  now: Date;
  /** The group the run was opened from, null from the run list. */
  from: string | null;
  onBack: (key: string) => void;
  onPickRun: (runId: number) => void;
  onClose: (() => void) | undefined;
}

function source(run: LogRun): string {
  if (run.card === null || run.source !== 'dashboard') {
    return sourceWord(run.source);
  }
  return fill(t('querylog.dashboard_named'), { title: run.card.dashboard_title });
}

function figures(run: LogRun) {
  const figured = (text: string) => <Figures text={text} small />;
  const who = (
    <>
      {actorName(run)}
      {run.user !== null && (
        <span className="block font-mono text-mono-small text-muted">
          <bdi dir="ltr">{run.user.email}</bdi>
        </span>
      )}
    </>
  );
  return [
    [t('querylog.meta.time'), figured(fullTime(run.created_at))],
    [t('querylog.meta.source'), source(run)],
    [t('querylog.meta.user'), who],
    [t('querylog.meta.database'), run.project.name],
    [t('querylog.meta.duration'), figured(fill(t('querylog.seconds'), { time: seconds(run.duration_ms) }))],
    [t('querylog.meta.rows'), figured(formatNumber(run.row_count))],
    [t('querylog.meta.limit'), figured(fill(t('querylog.seconds'), { time: shortSeconds(run.project.query_timeout_ms) }))],
    [t('querylog.meta.id'), <span key="id" className="font-mono text-code">{run.id}</span>],
  ] as const;
}

function Loaded({ around, now, from, onBack, onPickRun, onClose }: Omit<RunDetailProps, 'id'> & { around: LogAround }) {
  const { run } = around;
  const subject = runSubject(run);
  const title = subjectTitle(subject);
  const sentence = errorSentence(run.error_code);
  return (
    <>
      {/* An address may name any group; the way back is offered only to the run's own. */}
      {from === around.key && (
        <button type="button" onClick={() => onBack(around.key)} className="-mx-2 -mt-1.5 -mb-2 inline-flex h-option max-w-full items-center gap-1.5 self-start rounded-sm px-2 text-label font-medium text-ink-2 hover:bg-panel-2 hover:text-ink">
          <Icon name="chevronForward" size={16} className="ltr:-scale-x-100" />
          <span className="truncate">{title}</span>
        </button>
      )}
      <DetailHead title={title} sub={<Figures text={withWhen(t('querylog.run_at'), runStamp(run.created_at, now))} small />} onClose={onClose} />
      <div className="grid gap-1.5">
        <Dot tone={STATUS_TONE[run.status]} className="justify-self-start font-medium">
          {statusWord(run.status)}
        </Dot>
        <p className="text-control text-ink-2 text-pretty">
          <Figures text={runSentence(run)} />
        </p>
      </div>
      {sentence !== null && (
        <ErrorBox>
          <p>{sentence}</p>
        </ErrorBox>
      )}
      <Note icon="info">
        <Figures text={sqlNote(run, now)} small />
      </Note>
      <DetailActions subject={subject} databaseId={run.project.id} />
      <Meta rows={figures(run)} />
      <StripBlock
        heading={fill(t('querylog.around'), { title })}
        strip={around.strip}
        limit={run.project.query_timeout_ms}
        now={now}
        editedAt={run.card?.updated_at ?? null}
        ringed={run.id}
        onPick={onPickRun}
      />
    </>
  );
}

export function RunDetail({ id, ...rest }: RunDetailProps) {
  const around = useRunAround(id);
  if (around.isPending) {
    return <InspectorSkeleton />;
  }
  if (around.isError) {
    return <ErrorState error={around.error} onRetry={() => void around.refetch()} />;
  }
  return <Loaded around={around.data} {...rest} />;
}
