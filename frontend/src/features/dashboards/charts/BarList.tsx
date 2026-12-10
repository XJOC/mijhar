import type { CSSProperties, ReactNode } from 'react';

import { Amount } from '../../../components/Riyal';
import { t } from '../../../i18n';
import { MarkButton, markRowClass } from '../MarkButton';
import { moveMarkFocus } from '../drill';
import type { Marks } from '../drillContext';
import { barWidth } from './barLayout';
import type { ChartData } from './chartData';
import { figureText } from './figure';
import { formatFixed } from './format';

function Figure({ value, money, decimals }: { value: number; money: boolean; decimals: number | null }) {
  const text = formatFixed(value, decimals);
  return money ? <Amount>{text}</Amount> : <>{text}</>;
}

/** Both widths, so the cell's container query picks one without a re-render. */
export function barStyle(value: number | null, largest: number): CSSProperties {
  return {
    '--bar-inline': `${barWidth(value, largest, 'inline').toFixed(1)}%`,
    '--bar-stacked': `${barWidth(value, largest, 'stacked').toFixed(1)}%`,
  } as CSSProperties;
}

interface BarListProps {
  data: ChartData;
  marks: Marks;
  /** When the result arrived, at the footer's end beside the total (DESIGN.md, Bar list). */
  stamp?: ReactNode;
}

/**
 * One bar per row: label, accent bar, value in mono at its end, and the total below.
 * In a cell narrower than 320px (a 292px content box inside the cell's 14px
 * padding) each row stacks: label and value on one line, the bar under them
 * across the row, so a long amount never squeezes the bar to a sliver.
 */
export function BarList({ data, marks, stamp }: BarListProps) {
  const values = data.series[0]?.values ?? [];
  const money = data.series[0]?.money === true;
  const decimals = data.series[0]?.decimals ?? null;
  const largest = Math.max(0, ...values.map((value) => value ?? 0));
  const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  // The rows scroll and the footer stays: in a short cell the total and its time remain in view.
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul
        onKeyDown={(event) => moveMarkFocus(event, 'y')}
        className="grid min-h-0 grid-cols-[minmax(56px,max-content)_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2.75 overflow-y-auto pt-1 text-control @max-[292px]:grid-cols-1"
      >
        {data.labels.map((label, index) => {
          const value = values[index] ?? null;
          return (
            <li
              key={`${String(index)}-${label}`}
              className={`${marks.active && marks.target(index) !== null ? 'col-span-2 grid grid-cols-subgrid items-center' : 'contents'} ${markRowClass(marks, index)} @max-[292px]:col-span-1 @max-[292px]:grid @max-[292px]:grid-cols-[minmax(0,1fr)_auto] @max-[292px]:items-center @max-[292px]:gap-x-2.5 @max-[292px]:gap-y-1`}
            >
              <MarkButton marks={marks} index={index} name={label} figure={figureText(data.series[0], index)} />
              <span className="max-w-40 truncate @max-[292px]:max-w-none" title={label}>
                {label}
              </span>
              <span className="flex min-w-0 items-center gap-2 @max-[292px]:contents">
                <span
                  aria-hidden="true"
                  className="h-4 w-(--bar-inline) min-w-0 rounded-e-[3px] bg-series-1 @max-[292px]:col-span-2 @max-[292px]:row-start-2 @max-[292px]:h-2 @max-[292px]:w-(--bar-stacked)"
                  style={barStyle(value, largest)}
                />
                <span
                  dir="ltr"
                  className="font-mono text-figure whitespace-nowrap text-ink-2 @max-[292px]:col-start-2 @max-[292px]:row-start-1"
                >
                  {value === null ? t('value.null') : <Figure value={value} money={money} decimals={decimals} />}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-3.5 flex shrink-0 flex-wrap items-baseline justify-between gap-x-3 border-t border-seam pt-2.5 text-label text-muted">
        <p>
          {t('chart.total')} <span dir="ltr" className="font-mono text-figure">
            <Figure value={total} money={money} decimals={decimals} />
          </span>
        </p>
        {stamp}
      </div>
    </div>
  );
}
