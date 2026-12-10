import type { RunTick } from '../../../api/queryLog';

// The run strip's measures (DESIGN.md, The Run Strip Rule). A strip has 40 columns, newest at the right.

export const STRIP = 40;

export interface StripSize {
  column: number;
  bar: number;
  height: number;
  /** The least a run is drawn, so a quick one is still seen. */
  floor: number;
}

export const SMALL: StripSize = { column: 4, bar: 3, height: 24, floor: 4 };
export const LARGE: StripSize = { column: 8, bar: 6, height: 64, floor: 5 };

// Most errors fail in milliseconds; a failure this tall reads as a block and stays under the half-limit line.
const FAILED_SHARE = 0.4;

export function tickHeight(failed: boolean, durationMs: number, limitMs: number, size: StripSize): number {
  const share = limitMs > 0 ? Math.min(1, durationMs / limitMs) : 1;
  return Math.max(failed ? size.height * FAILED_SHARE : size.floor, share * size.height);
}

/** A short strip leaves its empty columns at the left. */
export function columnOf(index: number, count: number): number {
  return STRIP - count + index;
}

/** The run under a point `fraction` of the way across the strip, from its left. */
export function indexAt(fraction: number, count: number): number | null {
  const column = Math.min(STRIP - 1, Math.max(0, Math.floor(fraction * STRIP)));
  const index = column - (STRIP - count);
  return index >= 0 && index < count ? index : null;
}

/** The column at whose left edge the card was edited, when that fell between two runs of the strip. */
export function editColumn(strip: readonly RunTick[], editedAt: string | null): number | null {
  if (editedAt === null) {
    return null;
  }
  // Times are "YYYY-MM-DD HH:MM:SS", which sort as text.
  const after = strip.findIndex(([, at]) => at > editedAt);
  return after > 0 ? columnOf(after, strip.length) : null;
}
