import type { QueryResult, VisualConfig } from '../../../api/types';
import { seriesLabel, toChartData, type ChartData } from './chartData';
import type { ChartProblem } from './problem';

export type SeriesKind = 'bar' | 'line';

export interface Combo {
  data: ChartData;
  /** One per series of `data`, in the order of `visual_config.y`. */
  kinds: SeriesKind[];
  /** Lines get their own axis at the plot's right; bars keep the left. Always so beside shares, which share no unit with a line. */
  secondAxis: boolean;
}

export type ComboResult = { ok: true; combo: Combo } | { ok: false; problem: ChartProblem };

// The largest values differing by more than this many times turn the second axis on.
export const SECOND_AXIS_RATIO = 10;

/** The series of one kind with the largest values, and how large they get. */
function peak(data: ChartData, kinds: readonly SeriesKind[], kind: SeriesKind): { name: string; top: number } {
  const peaks = data.series.flatMap((series, index) =>
    kinds[index] === kind ? [{ name: seriesLabel(series), top: Math.max(0, ...series.values.map((value) => Math.abs(value ?? 0))) }] : [],
  );
  return peaks.reduce((best, one) => (one.top > best.top ? one : best), peaks[0] ?? { name: '', top: 0 });
}

/**
 * The editor's rule for an unset `second_axis`: lines need their own scale when
 * the bars' and the lines' largest values differ by more than 10 times, in
 * either direction. A series that is all zeros has no scale to differ from.
 */
export function autoSecondAxis(data: ChartData, kinds: readonly SeriesKind[]): boolean {
  return secondAxisReason({ data, kinds }) !== null;
}

/** Which series have the largest values on each side of a gap that wide, to tell the admin why the editor proposed a second axis. */
export function secondAxisReason(combo: Pick<Combo, 'data'> & { kinds: readonly SeriesKind[] }): { large: string; small: string } | null {
  const bars = peak(combo.data, combo.kinds, 'bar');
  const lines = peak(combo.data, combo.kinds, 'line');
  const [small, large] = bars.top < lines.top ? [bars, lines] : [lines, bars];
  return small.top > 0 && large.top / small.top > SECOND_AXIS_RATIO ? { large: large.name, small: small.name } : null;
}

/**
 * Bars with a line (charts.md): the series of `lines` are lines, the other
 * value columns bars, and at least one of each is needed.
 */
export function computeCombo(result: QueryResult, visual: VisualConfig): ComboResult {
  const chart = toChartData(result, visual, 'bar');
  if (!chart.ok) {
    return chart;
  }
  const lines = visual.lines ?? [];
  const kinds = chart.data.series.map((series): SeriesKind => (lines.includes(series.name) ? 'line' : 'bar'));
  if (!kinds.includes('line') || !kinds.includes('bar')) {
    return { ok: false, problem: { kind: 'combo_kinds' } };
  }
  // One column has nothing to stand on: it keeps its own values.
  const { stack, ...flat } = chart.data;
  const data: ChartData = stack === undefined || kinds.filter((kind) => kind === 'bar').length < 2 ? flat : chart.data;
  return { ok: true, combo: { data, kinds, secondAxis: data.stack === 'percent' || (visual.second_axis ?? autoSecondAxis(data, kinds)) } };
}

const NICE_STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 10] as const;

/** The smallest round step (1, 1.5, 2, 2.5, 3, 4, 5 or 10 times a power of ten) that is at least `raw`. */
export function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw > 0 ? raw : 1));
  const scaled = (raw > 0 ? raw : 1) / power;
  return (NICE_STEPS.find((step) => scaled <= step) ?? 10) * power;
}

export interface AxisBounds {
  step: number;
  max: number;
}

/**
 * A value axis from zero in `steps` equal steps. Both axes of a combo use the
 * same step count, so the right axis's labels sit on the left axis's
 * gridlines. A negative value needs a lower bound too, so it gets none and
 * Chart.js chooses.
 */
export function axisBounds(values: readonly number[], steps: number): AxisBounds | null {
  if (values.some((value) => value < 0)) {
    return null;
  }
  const step = niceStep(Math.max(0, ...values) / steps);
  return { step, max: step * steps };
}
