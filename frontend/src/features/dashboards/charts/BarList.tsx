import { useLayoutEffect, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';

import type { QueryResult } from '../../../api/types';
import { Amount } from '../../../components/Riyal';
import { t } from '../../../i18n';
import { MarkButton, markRowClass } from '../MarkButton';
import { moveMarkFocus } from '../drill';
import type { Marks } from '../drillContext';
import { barWidth, inlineBar } from './barLayout';
import type { ChartData } from './chartData';
import { barFigure, barTotal } from './hbar';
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

// On the answer stage the rows share the list's height (`--rows` of them): bars and words grow with each row's
// share, and with many rows fall back to a board's sizes and scroll. A board cell matches none of these.
export const STAGE_LIST = 'in-[.answer-stage]:flex-1 in-[.answer-stage]:content-evenly in-[.answer-stage]:[container-type:size] in-[.answer-stage]:gap-y-1';
export const STAGE_NAME = 'in-[.answer-stage]:text-[length:clamp(var(--text-control),min(48cqb/var(--rows),4cqi),20px)]';
export const STAGE_FIGURE = 'in-[.answer-stage]:text-[length:clamp(var(--text-figure),min(48cqb/var(--rows),4cqi),20px)]';
export const STAGE_BAR = 'in-[.answer-stage]:h-[clamp(16px,62cqb/var(--rows),48px)]';

interface BarListProps {
  result: QueryResult;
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
export function BarList({ result, data, marks, stamp }: BarListProps) {
  const values = data.series[0]?.values ?? [];
  const money = data.series[0]?.money === true;
  const largest = Math.max(0, ...values.map((value) => value ?? 0));
  const total = barTotal(result, data);
  const figure = longestFigure(data.labels.map((_, index) => barFigure(result, data, index)), money);
  // The rows scroll and the footer stays: in a short cell the total and its time remain in view.
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul
        onKeyDown={(event) => moveMarkFocus(event, 'y')}
        style={{ '--rows': data.labels.length } as CSSProperties}
        className={`${STAGE_LIST} grid min-h-0 grid-cols-[minmax(56px,max-content)_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2.75 overflow-y-auto pt-1 text-control @max-[292px]:grid-cols-1`}
      >
        {data.labels.map((label, index) => {
          const value = values[index] ?? null;
          const text = barFigure(result, data, index);
          return (
            <li
              key={`${String(index)}-${label}`}
              className={`${marks.active && marks.target(index) !== null ? 'col-span-2 grid grid-cols-subgrid items-center' : 'contents'} ${markRowClass(marks, index)} max-phone:[&>button]:-inset-y-[5.5px] @max-[292px]:col-span-1 @max-[292px]:grid @max-[292px]:grid-cols-[minmax(0,1fr)_auto] @max-[292px]:items-center @max-[292px]:gap-x-2.5 @max-[292px]:gap-y-1`}
            >
              <MarkButton marks={marks} index={index} name={label} figure={text} />
              <span className={`max-w-40 truncate @max-[292px]:max-w-none in-[.answer-stage]:max-w-[30cqi] ${STAGE_NAME}`} title={label}>
                {label}
              </span>
              <span className="flex min-w-0 items-center gap-2 @max-[292px]:contents">
                <span
                  aria-hidden="true"
                  className={`h-4 w-(--bar-inline) shrink-0 rounded-e-[3px] font-mono text-figure ${STAGE_FIGURE} bg-series-1 @max-[292px]:col-span-2 @max-[292px]:row-start-2 @max-[292px]:h-2 @max-[292px]:w-(--bar-stacked) ${STAGE_BAR}`}
                  style={barStyle(value, largest, figure)}
                />
                <span
                  dir="ltr"
                  className={`font-mono text-figure whitespace-nowrap text-ink-2 @max-[292px]:col-start-2 @max-[292px]:row-start-1 ${STAGE_FIGURE}`}
                >
                  <BarValue text={text} money={money} />
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-3.5 flex shrink-0 flex-wrap items-baseline justify-between gap-x-3 border-t border-seam pt-2.5 text-label text-muted">
        <p>
          {t('chart.total')} <span dir="ltr" className="font-mono text-figure">
            <Figure cell={total} money={money} />
          </span>
        </p>
        {stamp}
      </div>
    </div>
  );
}
