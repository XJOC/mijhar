/** Where the KPI series' line goes in the cell (charts.md, "KPI over a time series"). */
export type KpiLineMode = 'side' | 'below' | 'compact' | 'none';

interface CellBox {
  /** The card's height in board rows. */
  rows: number;
  /** The body's own box in pixels. */
  width: number;
  height: number;
}

// The figure and the change line take this much of the body's height; a short
// line under them needs 40px more.
const FIGURE_BLOCK = 66;
const COMPACT_ROOM = 40;
const SIDE_WIDTH = 400;
const COMPACT_WIDTH = 300;

export function kpiLineMode({ rows, width, height }: CellBox): KpiLineMode {
  if (rows >= 2) {
    return 'below';
  }
  if (width >= SIDE_WIDTH) {
    return 'side';
  }
  return width >= COMPACT_WIDTH && height - FIGURE_BLOCK >= COMPACT_ROOM ? 'compact' : 'none';
}

export interface TrendFrame {
  width: number;
  height: number;
  padX: number;
  padY: number;
  /** From 120px tall the line shows its highest and lowest values on faint rules. */
  rules: boolean;
}

const TALL = 120;

export function trendFrame(width: number, height: number): TrendFrame {
  const tall = height >= TALL;
  return { width, height, padX: 6, padY: tall ? 18 : 8, rules: tall };
}

export interface TrendPoint {
  x: number;
  y: number;
}

function xAt(frame: TrendFrame, index: number, count: number): number {
  return frame.padX + (index * (frame.width - 2 * frame.padX)) / Math.max(count - 1, 1);
}

/** Points spread evenly from edge to edge (time is by order, not by date); a NULL has none. A flat series runs through the middle. */
export function trendPoints(values: readonly (number | null)[], frame: TrendFrame): (TrendPoint | null)[] {
  const known = values.filter((value) => value !== null);
  const low = Math.min(...known);
  const high = Math.max(...known);
  const inner = frame.height - 2 * frame.padY;
  return values.map((value, index) => {
    if (value === null) {
      return null;
    }
    const share = high === low ? 0.5 : (value - low) / (high - low);
    return { x: xAt(frame, index, values.length), y: frame.padY + inner * (1 - share) };
  });
}

function round(value: number): string {
  return String(Number(value.toFixed(1)));
}

/** The line through the points; a NULL lifts the pen, so a gap stays a gap. */
export function trendPath(points: readonly (TrendPoint | null)[]): string {
  let pen = false;
  return points
    .map((point) => {
      if (point === null) {
        pen = false;
        return '';
      }
      const command = pen ? 'L' : 'M';
      pen = true;
      return `${command}${round(point.x)},${round(point.y)}`;
    })
    .join('');
}

/** The pointer at `x` marks that point against the one before it, so the first point is never the marked one. */
export function markedPair(x: number, frame: TrendFrame, count: number): number {
  const step = (frame.width - 2 * frame.padX) / Math.max(count - 1, 1);
  return Math.min(Math.max(Math.round((x - frame.padX) / step), 1), count - 1);
}

export interface TipPlacement {
  /** After the current point, or before the previous one. */
  side: 'after' | 'before';
  /** Pixels from the plot's left edge for `after`, from its right edge for `before`. */
  offset: number;
  /** At the plot's bottom when the pair sits in its upper half, so the tooltip never covers it. */
  edge: 'top' | 'bottom';
}

const FLIP_AT = 0.55;
const TIP_GAP = 14;
// The tooltip's own width (min-w-42 in TrendLine): a side needs this much room.
const TIP_WIDTH = 168;

/**
 * Where the tooltip sits: after the current point, or before the previous one
 * past 55% of the width, never over the pair. A side without room for the
 * tooltip gives way to the other; when neither has it, it stays inside the plot.
 */
export function tipPlacement(pair: { x: number; previousX: number; high: boolean }, frame: TrendFrame): TipPlacement {
  const edge = pair.high ? 'bottom' : 'top';
  const after: TipPlacement = { side: 'after', offset: pair.x + TIP_GAP, edge };
  const before: TipPlacement = { side: 'before', offset: frame.width - pair.previousX + TIP_GAP, edge };
  const fits = (placement: TipPlacement) => placement.offset + TIP_WIDTH <= frame.width;
  const [preferred, other] = pair.x / frame.width > FLIP_AT ? [before, after] : [after, before];
  const chosen = fits(preferred) || !fits(other) ? preferred : other;
  return { ...chosen, offset: Math.max(0, Math.min(chosen.offset, frame.width - TIP_WIDTH)) };
}
