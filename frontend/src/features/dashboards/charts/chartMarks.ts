import { useMemo } from 'react';

import type { QueryResult } from '../../../api/types';
import { t } from '../../../i18n';
import { useMarks, type Marks } from '../drillContext';
import type { ChartDrill } from './chartDrill';
import type { ChartData } from './chartData';
import { figureText } from './figure';

/** The marks of a plot as its labels and series: one per label, or on a split chart one per label and series. */
export interface PlotMarks {
  marks: Marks;
  /** The series' names on a split chart, where each is a mark of its own. */
  series: string[] | undefined;
  /** The label kept at full strength. */
  litLabel: number | null;
  figure: (index: number) => string | null;
  /** What a click at this label does, for the tooltip, which speaks for all its series. */
  hintAt: (label: number) => string | null;
  drill: ChartDrill | undefined;
}

/** Actions must use the original rows even when the pie folded nonadjacent categories or a split gathered rows under one label. */
export function usePlotMarks(result: QueryResult, column: string | null, data: ChartData | undefined): PlotMarks {
  const sliceRows = data?.sliceRows;
  const split = data?.split;
  const source = useMemo(() => sliceRows === undefined ? result : {
    ...result, rows: sliceRows.map((index) => result.rows[index] ?? []),
  }, [result, sliceRows]);
  const marks = useMarks(source, column, sliceRows?.length, 'all', split);
  return useMemo(() => {
    const series = split === undefined ? undefined : (data?.series ?? []).map(({ name }) => name);
    const each = series?.length ?? 1;
    const figure = (index: number) => figureText(data?.series[index % each], Math.floor(index / each));
    const litLabel = marks.litIndex === null ? null : Math.floor(marks.litIndex / each);
    return {
      marks,
      series,
      litLabel,
      figure,
      hintAt: (label) => Array.from({ length: each }, (_, at) => marks.hint(label * each + at)).find((hint) => hint !== null) ?? null,
      drill: !marks.active ? undefined : {
        clickable: (index) => marks.target(index) !== null,
        pick: (index, native, canvas) => marks.pick(index, native, canvas, menuFigure(marks, split !== undefined, index, figure)),
        lit: litLabel,
        ...(series !== undefined && { series: each }),
      },
    };
  }, [marks, data, split]);
}

/** The figure a click carries: none for a series that stands for no one value, whose name the menu does not say. */
export function menuFigure(marks: Marks, split: boolean, index: number, figure: (index: number) => string | null): string | null {
  return split && marks.target(index)?.split === undefined ? null : figure(index);
}

/** The name a screen reader gets for a mark: its label, and its series on a split chart. */
export function markName(names: readonly string[], series: readonly string[] | undefined, index: number): string {
  return series === undefined
    ? (names[index] ?? '')
    : [names[Math.floor(index / series.length)] ?? '', series[index % series.length] ?? ''].join(`${t('list.comma')} `);
}
