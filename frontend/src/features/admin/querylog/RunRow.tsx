import type { LogRun } from '../../../api/queryLog';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { formatNumber } from '../../dashboards/charts/format';
import { CELL, opensRow, ROW } from './listRows';
import { secondsClock, shortDay } from './logTime';
import { actorName, causeWord, rowsText, runSubject, seconds, sourceTag, STATUS_TONE, statusWord, subjectTitle } from './logWords';
import { Dot, Figures } from './marks';

export const RUN_COLUMNS = 'grid-cols-[6rem_8rem_minmax(0,1fr)_8.5rem_5.75rem_4.75rem]';

interface RunRowProps {
  run: LogRun;
  path: string;
  selected: boolean;
  tabbable: boolean;
  /** Under the time, the day: the longest-first list has no day headings. */
  dated: boolean;
  now: Date;
  onOpen: (id: number) => void;
}

function What({ run, path }: { run: LogRun; path: string }) {
  const subject = runSubject(run);
  return (
    <div role="gridcell" className={CELL}>
      <span className={`truncate text-title-card @max-[640px]:col-start-1 @max-[640px]:row-start-1 ${subject.source === 'dashboard' ? 'font-medium text-muted' : 'font-semibold'}`}>{subjectTitle(subject)}</span>
      <span className="flex min-w-0 items-center gap-1.5 text-label-small text-muted @max-[640px]:col-start-1 @max-[640px]:row-start-2">
        <span className="inline-flex h-4.5 shrink-0 items-center rounded-xs border border-seam-strong px-1.25 leading-none">{sourceTag(run.source)}</span>
        <span className="truncate">{path}</span>
      </span>
    </div>
  );
}

export function RunRow({ run, path, selected, tabbable, dated, now, onOpen }: RunRowProps) {
  const cause = causeWord(run.error_code);
  const duration = seconds(run.duration_ms);
  const actor = actorName(run);
  return (
    <div role="row" data-row={run.id} tabIndex={tabbable ? 0 : -1} aria-selected={selected} onClick={() => onOpen(run.id)} onKeyDown={(event) => opensRow(event) && onOpen(run.id)} className={`${ROW} ${RUN_COLUMNS}`}>
      <div role="gridcell" className={CELL}>
        <span dir="ltr" className="justify-self-end font-figure text-figure text-ink-2 @max-[640px]:col-start-2 @max-[640px]:row-start-2 @max-[640px]:text-figure-small @max-[640px]:text-muted rtl:justify-self-start">
          {secondsClock(run.created_at)}
        </span>
        {dated && (
          <span className="text-label-small text-muted @max-[640px]:hidden">
            <Figures text={shortDay(run.created_at, now)} small />
          </span>
        )}
      </div>
      <div role="gridcell" className={CELL}>
        <Dot tone={STATUS_TONE[run.status]} className="@max-[640px]:col-start-2 @max-[640px]:row-start-1 @max-[640px]:justify-self-end">
          {statusWord(run.status)}
        </Dot>
        {cause !== null && <span className="truncate text-label-small text-muted @max-[640px]:hidden">{cause}</span>}
      </div>
      <What run={run} path={path} />
      <div role="gridcell" className={CELL}>
        <span className={`truncate text-label @max-[640px]:hidden ${run.user === null ? 'text-muted' : 'text-ink-2'}`}>{actor}</span>
      </div>
      <div role="gridcell" className={`${CELL} justify-items-end`}>
        <span className="font-figure text-figure text-ink-2 @max-[640px]:hidden">{duration}</span>
      </div>
      <div role="gridcell" className={`${CELL} justify-items-end`}>
        <span className="font-figure text-figure text-ink-2 @max-[640px]:hidden">{formatNumber(run.row_count)}</span>
      </div>
      <span aria-hidden="true" className="hidden min-w-0 truncate text-label-small text-muted @max-[640px]:col-span-2 @max-[640px]:row-start-3 @max-[640px]:mt-1 @max-[640px]:block">
        {actor} · <Figures text={`${fill(t('querylog.seconds'), { time: duration })} · ${rowsText(run.row_count)}`} small />
      </span>
    </div>
  );
}
