import type { LogFilters, LogRun } from '../../../api/queryLog';
import { ErrorState } from '../../../components/ErrorState';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { formatNumber } from '../../dashboards/charts/format';
import { when } from './logTime';
import { actorName, STATUS_TONE, statusWord } from './logWords';
import { Dot, Figures } from './marks';
import { useLogRuns } from './useLogData';

const SHOWN = 6;

function Row({ run, now, onPick }: { run: LogRun; now: Date; onPick: (id: number) => void }) {
  return (
    <button
      type="button"
      onClick={() => onPick(run.id)}
      className="grid min-h-field w-full grid-cols-[6.5rem_minmax(0,1fr)_auto] items-center gap-2.5 px-2.5 text-start text-label text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 focus-visible:-outline-offset-2"
    >
      <span className="whitespace-nowrap text-muted">
        <Figures text={when(run.created_at, now)} small />
      </span>
      <span className="truncate">{actorName(run)}</span>
      <Dot tone={STATUS_TONE[run.status]}>{statusWord(run.status)}</Dot>
    </button>
  );
}

interface RecentRunsProps {
  /** The group's runs under every filter but the status, as its figures are. */
  filters: LogFilters;
  total: number;
  now: Date;
  onPick: (id: number) => void;
  onAll: () => void;
}

/** The group's last runs, who ran them and how they ended, with the way to all of them. */
export function RecentRuns({ filters, total, now, onPick, onAll }: RecentRunsProps) {
  const runs = useLogRuns({ ...filters, limit: SHOWN }, true);
  return (
    <section className="grid gap-2">
      <h3 className="text-label font-medium text-muted">{t('querylog.col.strip')}</h3>
      {runs.isPending && <Skeleton lines={3} />}
      {runs.isError && <ErrorState error={runs.error} onRetry={() => void runs.refetch()} />}
      {runs.isSuccess && (
        <ul className="divide-y divide-grid overflow-hidden rounded-md border border-seam">
          {runs.data.runs.map((run) => (
            <li key={run.id}>
              <Row run={run} now={now} onPick={onPick} />
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={onAll} className="justify-self-start text-label text-accent-text underline underline-offset-3">
        <Figures text={fill(t('querylog.all_runs'), { count: formatNumber(total) })} small />
      </button>
    </section>
  );
}
