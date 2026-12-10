import { Fragment } from 'react';

import type { LogPage, LogRun } from '../../../api/queryLog';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { formatNumber } from '../../dashboards/charts/format';
import { HEAD, HEAD_CELL, moveRowFocus, SORT_BUTTON } from './listRows';
import { dayHeading, daysApart } from './logTime';
import { ofRunsText } from './logWords';
import { Figures } from './marks';
import { RUN_COLUMNS, RunRow } from './RunRow';
import { useCardPath } from './useCardPath';
import { PAGE_SIZE, type Paging } from './usePaging';

interface RunsTableProps {
  page: LogPage;
  paging: Paging;
  selected: number | null;
  now: Date;
  onOpen: (id: number) => void;
  onMove: (id: number) => void;
}

// Under the tabs and the column headers, wherever those are.
const DAY =
  'sticky top-[4.875rem] z-1 border-b border-seam bg-group-row px-3 py-1.5 text-label-small font-medium text-ink-2 max-phone:top-[8.125rem] @max-[640px]:top-11 max-phone:@max-[640px]:top-24';

function Head({ byDuration, onSort }: { byDuration: boolean; onSort: () => void }) {
  const plain = ['querylog.col.time', 'querylog.col.state', 'querylog.col.what', 'querylog.col.user'] as const;
  return (
    <div role="row" className={`${HEAD} ${RUN_COLUMNS}`}>
      {plain.map((label) => (
        <span key={label} role="columnheader" className={HEAD_CELL}>
          {t(label)}
        </span>
      ))}
      <span role="columnheader" aria-sort={byDuration ? 'descending' : 'none'} className={`${HEAD_CELL} flex justify-end`}>
        <button type="button" aria-pressed={byDuration} onClick={onSort} className={SORT_BUTTON}>
          {t('querylog.col.duration')}
          <Icon name="chevronDown" size={12} className={`text-muted ${byDuration ? '' : 'opacity-45'}`} />
        </button>
      </span>
      <span role="columnheader" className={`${HEAD_CELL} text-end`}>
        {t('querylog.col.rows')}
      </span>
    </div>
  );
}

function Pager({ page, paging }: { page: LogPage; paging: Paging }) {
  const start = paging.page * PAGE_SIZE;
  const next = page.next_cursor;
  if (paging.page === 0 && next === null) {
    return null;
  }
  const range = `${formatNumber(start + 1)}–${formatNumber(start + page.runs.length)}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-seam px-4 py-2.5 text-label text-muted @max-[640px]:px-3.5">
      <span>
        <Figures text={fill(t('querylog.pager'), { range, total: ofRunsText(page.total) })} small />
      </span>
      <span className="flex gap-1.5">
        <Button disabled={paging.page === 0} onClick={paging.newer}>
          {t(paging.byDuration ? 'querylog.previous' : 'querylog.newer')}
        </Button>
        <Button disabled={next === null} onClick={() => next !== null && paging.older(next)}>
          {t(paging.byDuration ? 'querylog.next' : 'querylog.older')}
        </Button>
      </span>
    </div>
  );
}

/** A heading where the day changes; the longest-first list is not in days. */
function dayOf(runs: readonly LogRun[], index: number, now: Date): string | null {
  const run = runs[index];
  const before = runs[index - 1];
  const same = run !== undefined && before !== undefined && daysApart(run.created_at, now) === daysApart(before.created_at, now);
  return run === undefined || same ? null : dayHeading(run.created_at, now);
}

export function RunsTable({ page, paging, selected, now, onOpen, onMove }: RunsTableProps) {
  const cardPath = useCardPath();
  const { byDuration } = paging;
  const tabbable = page.runs.some((run) => run.id === selected) ? selected : page.runs[0]?.id;
  return (
    <>
      <div
        role="grid"
        aria-label={t('querylog.runs_label')}
        aria-readonly="true"
        onKeyDown={(event) => {
          const row = moveRowFocus(event);
          const run = row === null ? undefined : page.runs[[...event.currentTarget.querySelectorAll('[data-row]')].indexOf(row)];
          if (run !== undefined) {
            onMove(run.id);
          }
        }}
      >
        <Head byDuration={byDuration} onSort={paging.toggleDuration} />
        {page.runs.map((run, index) => {
          const day = byDuration ? null : dayOf(page.runs, index, now);
          return (
            <Fragment key={run.id}>
              {day !== null && (
                <div role="row" className={DAY}>
                  <span role="gridcell" aria-colspan={6}>
                    <Figures text={day} small />
                  </span>
                </div>
              )}
              <RunRow run={run} path={run.card === null ? run.project.name : cardPath(run.card)} selected={run.id === selected} tabbable={run.id === tabbable} dated={byDuration} now={now} onOpen={onOpen} />
            </Fragment>
          );
        })}
      </div>
      <Pager page={page} paging={paging} />
    </>
  );
}
