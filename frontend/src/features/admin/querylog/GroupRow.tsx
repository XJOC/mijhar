import type { LogGroup } from '../../../api/queryLog';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { formatNumber } from '../../dashboards/charts/format';
import { CELL, opensRow, ROW } from './listRows';
import { FAILED, runsText, seconds, stateLine, stateOf, stripAlt, subjectTitle } from './logWords';
import { Dot, Figures } from './marks';
import { RunStrip } from './RunStrip';

export const CARD_COLUMNS = 'grid-cols-[minmax(0,1fr)_8.5rem_11.5rem_5.5rem_6rem]';

interface GroupRowProps {
  group: LogGroup;
  /** Where the card lives, or the database of the runs without one. */
  path: string;
  selected: boolean;
  tabbable: boolean;
  now: Date;
  onOpen: (key: string) => void;
  onPickRun: (key: string, runId: number) => void;
}

/** "134 تشغيلاً · فشل 14 · 0.42 ث": the counts on one line, where the columns are gone. */
function phoneLine(group: LogGroup, duration: string): string {
  const failed = group.failed > 0 ? [fill(t('querylog.failed_n'), { count: formatNumber(group.failed) })] : [];
  return [runsText(group.runs), ...failed, fill(t('querylog.seconds'), { time: duration })].join(' · ');
}

function Figured({ group, duration }: { group: LogGroup; duration: string }) {
  return (
    <>
      <div role="gridcell" className={`${CELL} justify-items-end text-end`}>
        <span className="font-mono text-figure text-ink @max-[640px]:hidden">{formatNumber(group.runs)}</span>
        <span className="text-label-small whitespace-nowrap text-muted @max-[640px]:hidden">{group.failed > 0 && <Figures text={fill(t('querylog.failed_n'), { count: formatNumber(group.failed) })} small />}</span>
      </div>
      <div role="gridcell" className={`${CELL} justify-items-end text-end`}>
        <span className="font-mono text-figure text-ink-2 @max-[640px]:hidden">{duration}</span>
        <span className="text-label-small whitespace-nowrap text-muted @max-[640px]:hidden">
          <Figures text={fill(t('querylog.longest'), { time: seconds(group.max_ms) })} small />
        </span>
      </div>
    </>
  );
}

export function GroupRow({ group, path, selected, tabbable, now, onOpen, onPickRun }: GroupRowProps) {
  const { word, tone } = stateOf(group);
  const duration = group.avg_ok_ms === null ? '—' : seconds(group.avg_ok_ms);
  const failedTicks = group.strip.filter(([, , status]) => FAILED.has(status)).length;
  return (
    <div role="row" data-row tabIndex={tabbable ? 0 : -1} aria-selected={selected} onClick={() => onOpen(group.key)} onKeyDown={(event) => opensRow(event) && onOpen(group.key)} className={`${ROW} ${CARD_COLUMNS}`}>
      <div role="gridcell" className={CELL}>
        <span className={`truncate text-title-card @max-[640px]:col-start-1 @max-[640px]:row-start-1 ${group.source === 'dashboard' ? 'font-medium text-muted' : 'font-semibold'}`}>{subjectTitle(group)}</span>
        <span className="truncate text-label-small text-muted @max-[640px]:col-start-1 @max-[640px]:row-start-2">{path}</span>
      </div>
      <div role="gridcell" className={CELL}>
        <Dot tone={tone} className="@max-[640px]:col-start-2 @max-[640px]:row-start-1 @max-[640px]:justify-self-end">
          {word}
        </Dot>
        <span className="truncate text-label-small text-muted @max-[640px]:col-start-2 @max-[640px]:row-start-2 @max-[640px]:justify-self-end">
          <Figures text={stateLine(group, now)} small />
        </span>
      </div>
      <div role="gridcell" className={CELL}>
        <span className="@max-[640px]:col-start-2 @max-[640px]:row-start-3 @max-[640px]:mt-1">
          <RunStrip strip={group.strip} limit={group.project.query_timeout_ms} size="small" now={now} onPick={(runId) => onPickRun(group.key, runId)} />
          <span className="sr-only">{stripAlt(group.strip.length, failedTicks)}</span>
        </span>
      </div>
      <Figured group={group} duration={duration} />
      <span aria-hidden="true" className="hidden min-w-0 truncate text-label-small text-muted @max-[640px]:col-start-1 @max-[640px]:row-start-3 @max-[640px]:mt-1 @max-[640px]:block @max-[640px]:self-end">
        <Figures text={phoneLine(group, duration)} small />
      </span>
    </div>
  );
}
