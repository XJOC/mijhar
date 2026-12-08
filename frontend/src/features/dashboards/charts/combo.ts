import type { QueryResult, VisualConfig } from '../../../api/types';
import { toChartData, type ChartData } from './chartData';
import type { ChartProblem } from './problem';

export type SeriesKind = 'bar' | 'line';

export interface Combo {
  data: ChartData;
  /** One per series of `data`, in the order of `visual_config.y`. */
  kinds: SeriesKind[];
  /** Lines get their own axis at the plot's right; bars keep the left. */
  secondAxis: boolean;
}

export type ComboResult = { ok: true; combo: Combo } | { ok: false; problem: ChartProblem };

// The largest values differing by more than this many times turn the second axis on.
const SECOND_AXIS_RATIO = 10;

function largest(data: ChartData, kinds: readonly SeriesKind[], kind: SeriesKind): number {
  return Math.max(
    0,
    ...data.series.flatMap((series, index) => (kinds[index] === kind ? series.values.map((value) => Math.abs(value ?? 0)) : [])),
  );
}

/**
 * The editor's rule for an unset `second_axis`: lines need their own scale when
 * the bars' and the lines' largest values differ by more than 10 times, in
 * either direction. A series that is all zeros has no scale to differ from.
 */
export function autoSecondAxis(data: ChartData, kinds: readonly SeriesKind[]): boolean {
  const bars = largest(data, kinds, 'bar');
  const lines = largest(data, kinds, 'line');
  const [small, big] = bars < lines ? [bars, lines] : [lines, bars];
  return small > 0 && big / small > SECOND_AXIS_RATIO;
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
  const { data } = chart;
  const lines = visual.lines ?? [];
  const kinds = data.series.map((series): SeriesKind => (lines.includes(series.name) ? 'line' : 'bar'));
  if (!kinds.includes('line') || !kinds.includes('bar')) {
    return { ok: false, problem: { kind: 'combo_kinds' } };
  }
  return { ok: true, combo: { data, kinds, secondAxis: visual.second_axis ?? autoSecondAxis(data, kinds) } };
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
