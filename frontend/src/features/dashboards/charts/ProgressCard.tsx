import type { QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { ChartProblemView } from './ChartProblemView';
import { formatShare } from './format';
import { Figure, KpiFigure, Triangle, Value } from './kpiParts';
import { computeProgress, type Progress } from './progress';
import { progressText } from './readerText';

interface ProgressCardProps {
  result: QueryResult;
  visual: VisualConfig;
  /** The card's title, for the sentence screen readers get. */
  title: string;
}

/** A 12px track: the accent fill from inline-start, the goal tick, and past the goal a gap and the overshoot. */
function Track({ progress }: { progress: Progress }) {
  const goalAt = `${(progress.goalAt * 100).toFixed(2)}%`;
  const overshoot = progress.tone === 'bad' ? 'bg-down' : 'bg-up';
  return (
    <div aria-hidden="true" className="relative my-1 h-3 rounded-e-[3px] bg-grid">
      <div className="absolute inset-y-0 start-0 rounded-e-[3px] bg-series-1" style={{ width: `${(progress.fill * 100).toFixed(2)}%` }} />
      {progress.over && (
        <div
          className={`absolute inset-y-0 end-0 rounded-e-[3px] ${overshoot}`}
          style={{ insetInlineStart: `calc(${goalAt} + 2px)` }}
        />
      )}
      <div
        className="absolute -inset-y-1.25 -ms-px w-0.5 rounded-hair bg-prev shadow-[0_0_0_2px_var(--color-panel)]"
        style={{ insetInlineStart: goalAt }}
      />
    </div>
  );
}

function Goal({ progress }: { progress: Progress }) {
  return (
    <span dir="ltr" className="font-mono text-figure">
      <Figure cell={progress.goalCell} money={progress.money} />
    </span>
  );
}

/** Under the track: the share and what remains; past the goal, by how much and the goal itself. Under 230px only the first stays. */
function Foot({ progress }: { progress: Progress }) {
  if (progress.ratio === null) {
    return null;
  }
  if (progress.over && progress.overshoot !== null) {
    const tone = progress.tone === 'bad' ? 'text-down' : 'text-up';
    return (
      <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-label text-muted">
        <span className={`inline-flex items-center gap-0.75 font-medium ${tone}`}>
          <Triangle up />
          <span className="@max-[230px]:hidden">{t('progress.over_by')}</span>
          <span className="hidden @max-[230px]:inline">{t('progress.over_short')}</span>
          <span dir="ltr" className="font-mono">
            {formatShare(progress.overshoot)}
          </span>
        </span>
        <span className="@max-[230px]:hidden">
          {t('progress.goal')} <Goal progress={progress} />
        </span>
      </p>
    );
  }
  return (
    <p className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-label text-muted">
      <span>
        <b dir="ltr" className="font-mono font-medium text-ink">
          {formatShare(progress.ratio)}
        </b>{' '}
        {t('progress.of_goal')}
      </span>
      {progress.remaining !== null && (
        <span className="@max-[230px]:hidden">
          {t('progress.remaining')}{' '}
          <span dir="ltr" className="font-mono text-figure">
            <Value value={progress.remaining} money={progress.money} decimals={progress.decimals} />
          </span>
        </span>
      )}
    </p>
  );
}

/** The figure against its goal on a track (charts.md, "Progress bar"). */
export function ProgressCard({ result, visual, title }: ProgressCardProps) {
  const computed = computeProgress(result, visual);
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  const { progress } = computed;
  return (
    <div role="group" aria-label={progressText(title, progress)} className="mt-0.5 flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <KpiFigure cell={progress.value} money={progress.money} />
        <span className="text-label whitespace-nowrap text-muted">
          {t('progress.of')} <Goal progress={progress} />
        </span>
      </div>
      {progress.ratio !== null && <Track progress={progress} />}
      <Foot progress={progress} />
    </div>
  );
}
