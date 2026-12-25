import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

import type { QueryResult } from '../../../api/types';
import { Amount } from '../../../components/Riyal';
import { t } from '../../../i18n';
import { MarkButton, markRowClass } from '../MarkButton';
import { moveMarkFocus } from '../drill';
import type { Marks } from '../drillContext';
import { barWidth, inlineBar } from './barLayout';
import type { ChartData } from './chartData';
import { barFigure, barTotal, leadingRow, shortFigure } from './hbar';
import { Figure } from './kpiParts';

/** For the few things that are counted in JavaScript and so cannot be left to a style: whether this is the answer stage. */
export function useOnStage(ref: RefObject<HTMLElement | null>): boolean {
  const [onStage, setOnStage] = useState(false);
  useLayoutEffect(() => setOnStage(ref.current?.closest('.answer-stage') != null), [ref]);
  return onStage;
}

// The riyal symbol and its space, in characters of the figure.
const SYMBOL = 2;

/** The longest figure a list writes beside its bars, in characters. */
export function longestFigure(figures: readonly (string | null)[], money: boolean): number {
  return Math.max(0, ...figures.map((figure) => (figure ?? t('value.null')).length)) + (money ? SYMBOL : 0);
}

/** Both widths, so the cell's container query picks one without a re-render. A skeleton has no figure to make room for. */
export function barStyle(value: number | null, largest: number, figure?: number): CSSProperties {
  return {
    '--bar-inline': figure === undefined ? `${barWidth(value, largest, 'inline').toFixed(1)}%` : inlineBar(value, largest, figure),
    '--bar-stacked': `${barWidth(value, largest, 'stacked').toFixed(1)}%`,
  } as CSSProperties;
}

export function BarValue({ text, money }: { text: string | null; money: boolean }) {
  if (text === null) {
    return <>{t('value.null')}</>;
  }
  return money ? <Amount>{text}</Amount> : <>{text}</>;
}

// On a board a row has a tallest height, so a few rows stand together at the top as many do and what is left stays
// under them. On the answer stage the rows share the list's height (`--rows` of them) and their words grow too.
export const ROWS_LIST = 'flex-1 content-start [container-type:size] max-phone:auto-rows-auto max-phone:gap-y-2.5 in-[.answer-stage]:auto-rows-auto in-[.answer-stage]:content-evenly in-[.answer-stage]:gap-y-1';
export const STAGE_NAME = 'in-[.answer-stage]:text-[length:clamp(var(--text-control),min(48cqb/var(--rows),4cqi),20px)]';
export const STAGE_FIGURE = 'in-[.answer-stage]:text-[length:clamp(var(--text-figure),min(48cqb/var(--rows),4cqi),20px)]';
// A row that opens something says so on its bar, which takes the colour under the pointer; the row itself stays clear.
export const ROW_LIGHTS = '[&>button]:hover:bg-transparent';
export const QUIET_BAR = 'bg-pale transition-colors duration-150 ease-standard pointer-fine:in-[li:has(>button:hover)]:bg-series-1';
export const ROW_BAR = 'h-[clamp(22px,50cqb/var(--rows),26px)] in-[.answer-stage]:h-[clamp(22px,62cqb/var(--rows),48px)]';

/** The list's foot: the total of every row where they make one, and how many of them the cell had no room for. */
export function ListFoot({ total, money, more = '' }: { total: number | string | null; money: boolean; more?: string }) {
  if (total === null && more === '') {
    return null;
  }
  return (
    <div className="mt-2.5 flex shrink-0 flex-wrap items-baseline justify-between gap-x-3 text-label text-muted">
      {total !== null && (
        <p>
          {t('chart.total')} <span dir="ltr" className="font-semibold text-ink-2">
            <Figure cell={total} money={money} />
          </span>
        </p>
      )}
      <p className="empty:hidden">{more}</p>
    </div>
  );
}

interface BarListProps {
  result: QueryResult;
  data: ChartData;
  marks: Marks;
}

/**
 * One bar per row: name, bar, value at its end, and the total below. The
 * longest bar takes the series' colour and the rest are pale.
 * In a cell narrower than 320px (a 292px content box) each row stacks: label
 * and value on one line, the bar under them across the row, so a long amount
 * never squeezes the bar to a sliver.
 */
export function BarList({ result, data, marks }: BarListProps) {
  const values = data.series[0]?.values ?? [];
  const money = data.series[0]?.money === true;
  const largest = Math.max(0, ...values.map((value) => value ?? 0));
  const figures = data.labels.map((_, index) => shortFigure(barFigure(result, data, index), values[index] ?? null, largest));
  const figure = longestFigure(figures, money);
  const leading = leadingRow(values, marks.litIndex);
  // The rows scroll and the footer stays: in a short cell the total remains in view.
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul
        onKeyDown={(event) => moveMarkFocus(event, 'y')}
        style={{ '--rows': data.labels.length } as CSSProperties}
        className={`${ROWS_LIST} grid min-h-0 auto-rows-[minmax(auto,40px)] grid-cols-[minmax(56px,max-content)_minmax(0,1fr)] items-center gap-x-4 gap-y-2 overflow-y-auto text-control @max-[292px]:grid-cols-1`}
      >
        {data.labels.map((label, index) => {
          const value = values[index] ?? null;
          const exact = barFigure(result, data, index);
          return (
            <li
              key={`${String(index)}-${label}`}
              className={`${marks.active && marks.target(index) !== null ? 'col-span-2 grid grid-cols-subgrid items-center' : 'contents'} ${markRowClass(marks, index)} ${ROW_LIGHTS} max-phone:[&>button]:-inset-y-[5.5px] @max-[292px]:col-span-1 @max-[292px]:grid @max-[292px]:grid-cols-[minmax(0,1fr)_auto] @max-[292px]:items-center @max-[292px]:gap-x-2.5 @max-[292px]:gap-y-1`}
            >
              <MarkButton marks={marks} index={index} name={label} figure={exact} />
              <span className={`max-w-40 truncate font-medium @max-[292px]:max-w-none in-[.answer-stage]:max-w-[30cqi] ${STAGE_NAME}`} title={label}>
                {label}
              </span>
              <span className="flex min-w-0 items-center gap-2.5 @max-[292px]:contents">
                <span
                  aria-hidden="true"
                  className={`${ROW_BAR} w-(--bar-inline) shrink-0 rounded-hair font-figure text-figure font-semibold ${STAGE_FIGURE} ${index === leading ? 'bg-series-1' : QUIET_BAR} @max-[292px]:col-span-2 @max-[292px]:row-start-2 @max-[292px]:h-2 @max-[292px]:w-(--bar-stacked)`}
                  style={barStyle(value, largest, figure)}
                />
                <span
                  dir="ltr"
                  title={exact ?? undefined}
                  className={`font-figure text-figure font-semibold whitespace-nowrap text-ink @max-[292px]:col-start-2 @max-[292px]:row-start-1 ${STAGE_FIGURE}`}
                >
                  <BarValue text={figures[index] ?? null} money={money} />
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <ListFoot total={barTotal(result, data)} money={money} />
    </div>
  );
}
