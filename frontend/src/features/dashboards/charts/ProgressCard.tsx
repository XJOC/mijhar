import type { CSSProperties } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { signEm } from '../../../components/currency';
import { t, type MessageKey } from '../../../i18n';
import { ChartProblemView } from './ChartProblemView';
import { formatFigure } from './figure';
import { formatShare } from './format';
import { COMPARE_TEXT, Figure, KpiFigure, Triangle, Value } from './kpiParts';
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
    <span dir="ltr" className="font-figure">
      <Figure cell={progress.goalCell} money={progress.money} />
    </span>
  );
}

// What "من <goal>" takes beside the figure, in ems of its own text: the word and the gap, then each character of the goal.
const GOAL_WORD_EM = 2.9;
const GOAL_CHAR_EM = 0.6;

/**
 * "من <goal>": beside the figure, or in the foot of a cell under 250px, where
 * the line has no room for both. `word` is what the foot says before the goal
 * in a wider cell.
 */
function FootGoal({ progress, word }: { progress: Progress; word: MessageKey }) {
  return (
    <>
      <span className="@max-[250px]:hidden">{t(word)}</span>
      <span className="hidden @max-[250px]:inline">
        {t('progress.of')} <Goal progress={progress} />
      </span>
    </>
  );
}

/** Under the track: the share and what remains; past the goal, by how much and the goal itself. */
function Foot({ progress }: { progress: Progress }) {
  if (progress.ratio === null) {
    return null;
  }
  if (progress.over && progress.overshoot !== null) {
    const tone = progress.tone === 'bad' ? 'text-down' : 'text-up';
    return (
      <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-muted">
        <span className={`inline-flex items-center gap-0.75 font-medium ${tone}`}>
          <Triangle up />
          <span className="@max-[250px]:hidden">{t('progress.over_by')}</span>
          <span className="hidden @max-[250px]:inline">{t('progress.over_short')}</span>
          <span dir="ltr" className="font-figure">
            {formatShare(progress.overshoot)}
          </span>
        </span>
        <span>
          <span className="@max-[250px]:hidden">
            {t('progress.goal')} <Goal progress={progress} />
          </span>
          <span className="hidden @max-[250px]:inline">
            {t('progress.of')} <Goal progress={progress} />
          </span>
        </span>
      </p>
    );
  }
  return (
    <p className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-muted">
      <span>
        <b dir="ltr" className="font-figure font-medium text-ink">
          {formatShare(progress.ratio)}
        </b>{' '}
        <FootGoal progress={progress} word="progress.of_goal" />
      </span>
      {progress.remaining !== null && (
        <span className="@max-[250px]:hidden">
          {t('progress.remaining')}{' '}
          <span dir="ltr" className="font-figure">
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
  // Without a ratio there is no foot, so the goal stays beside the figure in every cell.
  const moves = progress.ratio !== null;
  const goalEm = GOAL_WORD_EM + formatFigure(progress.goalCell).length * GOAL_CHAR_EM + (progress.money ? signEm() : 0);
  return (
    <div role="group" aria-label={progressText(title, progress)} className={`mt-0.5 flex flex-col gap-1.5 ${COMPARE_TEXT}`}>
      <div
        style={{ '--goal-room': `calc(var(--compare) * ${goalEm.toFixed(2)})` } as CSSProperties}
        className={`flex flex-wrap items-baseline [justify-content:var(--figure-align,flex-start)] gap-x-2 gap-y-0.5 *:self-baseline [--figure-room:var(--goal-room)] ${moves ? '@max-[250px]:[--figure-room:0px]' : ''}`}
      >
        <KpiFigure cell={progress.value} money={progress.money} />
        <span className={`whitespace-nowrap text-muted ${moves ? '@max-[250px]:hidden' : ''}`}>
          {t('progress.of')} <Goal progress={progress} />
        </span>
      </div>
      {progress.ratio !== null && <Track progress={progress} />}
      <Foot progress={progress} />
    </div>
  );
}
