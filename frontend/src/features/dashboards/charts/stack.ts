import type { ChartDataset } from 'chart.js';

import { axisWord, type AxisType } from './chartConfig';
import type { ChartData, Series } from './chartData';
import { NUMBER_LOCALE } from './format';

const PILE = 'pile';
// The panel shows between two parts that touch, so neighbours are told apart without their colours.
const SEAM = 2;

const shareFormat = new Intl.NumberFormat(NUMBER_LOCALE, { style: 'percent', maximumFractionDigits: 0 });

/** What the parts at one label add up to; null where none has a value. */
export function pileTotal(series: readonly Series[], index: number): number | null {
  const known = series.map(({ values }) => values[index] ?? null).filter((value) => value !== null);
  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0);
}

/** A part's share of its pile; null where there is nothing to share. */
export function pileShare(series: readonly Series[], at: number, index: number): number | null {
  const value = series[at]?.values[index] ?? null;
  const total = pileTotal(series, index);
  return value === null || total === null || total === 0 ? null : value / total;
}

/** The heights a series is drawn with. A stacked area takes a missing value as nothing, or every part over it would break off there. */
export function pileHeights(series: readonly Series[], at: number, stack: ChartData['stack'], area: boolean): (number | null)[] {
  return (series[at]?.values ?? []).map((value, index) => {
    const height = stack === 'percent' ? pileShare(series, at, index) : value;
    return area ? (height ?? 0) : height;
  });
}

/** The series that ends the pile at a label, whose edge meets no other. */
function topOf(series: readonly Series[], index: number): number {
  return series.reduce((top, { values }, at) => ((values[index] ?? 0) > 0 ? at : top), -1);
}

/** A side-by-side dataset laid on the ones before it. */
export function piled<T extends ChartDataset<AxisType>>(dataset: T, series: readonly Series[], at: number, stack: 'stacked' | 'percent', panel: string): T {
  const area = dataset.type === 'line';
  const data = pileHeights(series, at, stack, area);
  if (area) {
    return { ...dataset, data, stack: PILE, fill: 'stack', borderColor: panel, borderWidth: 1.5 };
  }
  return { ...dataset, data, stack: PILE, borderColor: panel, borderWidth: data.map((_, index) => (topOf(series, index) === at ? 0 : { top: SEAM })) };
}

export function shareLabel(value: number | string): string {
  return axisWord(shareFormat.format(Number(value)));
}

export function shareText(share: number): string {
  return shareFormat.format(share);
}
