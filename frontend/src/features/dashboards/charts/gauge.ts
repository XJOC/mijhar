import type { Better, Cell, GaugeRange, QueryResult, VisualConfig } from '../../../api/types';
import type { MessageKey } from '../../../i18n';
import { resolveAxes } from './axes';
import { toNumber } from './format';
import type { ChartProblem } from './problem';

export type BandTone = 'bad' | 'warn' | 'good';

export interface Band {
  name: MessageKey;
  tone: BandTone;
  from: number;
  to: number;
}

export interface Gauge {
  value: Cell;
  valueNumber: number | null;
  min: number;
  max: number;
  cuts: [number, number];
  /** How much of the arc the value fills, 0 to 1. */
  fraction: number;
  /** Past either end of the range; the arc is full or empty and the card says so. */
  beyond: 'above' | 'below' | null;
  /** The three bands from the minimum up; "down" as better reverses their order. */
  bands: [Band, Band, Band];
  /** The index in `bands` the value sits in; null for a NULL value. */
  band: 0 | 1 | 2 | null;
  money: boolean;
}

export type GaugeResult = { ok: true; gauge: Gauge } | { ok: false; problem: ChartProblem };

const BAND_NAMES: Record<Better, [MessageKey, MessageKey, MessageKey]> = {
  up: ['gauge.band_poor', 'gauge.band_mid', 'gauge.band_good'],
  down: ['gauge.band_good', 'gauge.band_mid', 'gauge.band_poor'],
};
const BAND_TONES: Record<Better, [BandTone, BandTone, BandTone]> = {
  up: ['bad', 'warn', 'good'],
  down: ['good', 'warn', 'bad'],
};

export interface Scale {
  min: number;
  max: number;
  cuts: [number, number];
}

/** The range as numbers when min < cuts[0] < cuts[1] < max, which is the rule the server saves by. */
export function readRange(range: GaugeRange | undefined): Scale | null {
  const [low, high] = (range?.cuts ?? []).map(toNumber);
  const min = toNumber(range?.min ?? null);
  const max = toNumber(range?.max ?? null);
  if (min === null || max === null || low === undefined || high === undefined || low === null || high === null) {
    return null;
  }
  return min < low && low < high && high < max ? { min, max, cuts: [low, high] } : null;
}

function bandsOf(scale: Scale, better: Better): Gauge['bands'] {
  const [low, high] = scale.cuts;
  const named = (index: 0 | 1 | 2, from: number, to: number): Band => ({
    name: BAND_NAMES[better][index],
    tone: BAND_TONES[better][index],
    from,
    to,
  });
  return [named(0, scale.min, low), named(1, low, high), named(2, high, scale.max)];
}

function bandIndex(value: number, cuts: [number, number]): 0 | 1 | 2 {
  if (value < cuts[0]) {
    return 0;
  }
  return value < cuts[1] ? 1 : 2;
}

/** The gauge's figures from the first row (charts.md, "Gauge"). */
export function computeGauge(result: QueryResult, visual: VisualConfig): GaugeResult {
  const [column] = resolveAxes(result, 'gauge', visual).y;
  if (column === undefined) {
    return { ok: false, problem: { kind: 'no_value' } };
  }
  const scale = readRange(visual.range);
  if (scale === null) {
    return { ok: false, problem: { kind: 'gauge_range' } };
  }
  if (!result.columns.includes(column)) {
    return { ok: false, problem: { kind: 'missing_column', column } };
  }
  const row = result.rows[0];
  if (row === undefined) {
    return { ok: false, problem: { kind: 'empty' } };
  }
  const value = row[result.columns.indexOf(column)] ?? null;
  const valueNumber = toNumber(value);
  const better = visual.better ?? 'up';
  const fraction = valueNumber === null ? 0 : Math.min(Math.max((valueNumber - scale.min) / (scale.max - scale.min), 0), 1);
  const beyond = valueNumber === null ? null : valueNumber > scale.max ? 'above' : valueNumber < scale.min ? 'below' : null;
  return {
    ok: true,
    gauge: {
      value,
      valueNumber,
      ...scale,
      fraction,
      beyond,
      bands: bandsOf(scale, better),
      band: valueNumber === null ? null : bandIndex(valueNumber, scale.cuts),
      money: visual.money.includes(column),
    },
  };
}

/** What the arc is drawn from, in pixels, for a cell `width` by `height` (charts.md, "Gauge"). */
export interface GaugeGeometry {
  radius: number;
  /** The arc's width: a seventh of the radius, 9 to 14px. */
  stroke: number;
  /** Where the arc's centre sits from the top. */
  centreY: number;
  /** The drawing's own height: the arc, its end labels, and no more. */
  height: number;
  /** Boundary labels outside the ring need 120px of height and 200px of width. */
  labelCuts: boolean;
}

const MAX_RADIUS = 130;
const MIN_RADIUS = 36;
const STROKE_RANGE = { min: 9, max: 14 } as const;

/** A board cell caps the radius; on the answer stage the arc takes what the box gives, and thickens with it. */
export function gaugeGeometry(width: number, height: number, stage = false): GaugeGeometry {
  const labelCuts = height >= 120 && width >= 200;
  const top = labelCuts ? 26 : 8;
  const radius = Math.max(MIN_RADIUS, Math.min(width / 2 - 34, height - top - 26, stage ? Infinity : MAX_RADIUS));
  const centreY = top + radius + 4;
  return {
    radius,
    stroke: Math.max(STROKE_RANGE.min, stage ? radius / 9 : Math.min(STROKE_RANGE.max, radius / 7)),
    centreY,
    height: Math.min(height, centreY + 22),
    labelCuts,
  };
}

interface Point {
  x: number;
  y: number;
}

/** The point at `share` (0 to 1) of the half circle that runs from the left end through the top to the right end. */
export function arcPoint(centre: Point, radius: number, share: number): Point {
  return { x: centre.x - radius * Math.cos(share * Math.PI), y: centre.y - radius * Math.sin(share * Math.PI) };
}

function short(value: number): string {
  return String(Number(value.toFixed(1)));
}

/** An SVG path along the half circle from `from` to `to`, both as shares of it, clockwise. */
export function arcPath(centre: Point, radius: number, from: number, to: number): string {
  const start = arcPoint(centre, radius, from);
  const end = arcPoint(centre, radius, to);
  return `M${short(start.x)},${short(start.y)}A${short(radius)},${short(radius)} 0 0 1 ${short(end.x)},${short(end.y)}`;
}
