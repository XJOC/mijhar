import type { ChartData, PlotType } from './chartData';

/**
 * Chart colours from tokens.css (DESIGN.md, Chart colour modes): one series is
 * the first series colour; more take them in order, never cycled. The previous
 * period and the folded "أخرى" take `prev`.
 */
export interface Palette {
  /** `--color-series-1`: the brand's fill while charts follow it, the first chart slot with the fixed palette. */
  accent: string;
  prev: string;
  /** `--color-series-1` to `--color-series-5`. */
  slots: readonly string[];
}

/**
 * The same roles as CSS variables, for drawings made of HTML that can take a
 * colour from the page's own theme; a canvas needs the resolved values.
 */
export const CSS_PALETTE: Palette = {
  accent: 'var(--color-series-1)',
  prev: 'var(--color-prev)',
  slots: [1, 2, 3, 4, 5].map((slot) => `var(--color-series-${String(slot)})`),
};

// A series compared against, as the KPI names it (`previous_value`): the
// previous period is drawn in prev and takes no slot.
const COMPARISON = /^previous_/i;

export function isComparison(name: string): boolean {
  return COMPARISON.test(name);
}

/**
 * One colour per entry. `fixed` entries (comparison or "أخرى") are prev; a
 * single other entry is the accent; several take the slots in order.
 */
function colorsFor(palette: Palette, fixed: readonly boolean[]): string[] {
  const plotted = fixed.filter((isFixed) => !isFixed).length;
  let slot = 0;
  return fixed.map((isFixed) => {
    if (isFixed) {
      return palette.prev;
    }
    if (plotted === 1) {
      return palette.accent;
    }
    const color = palette.slots[slot] ?? palette.prev;
    slot += 1;
    return color;
  });
}

/** The previous period or "أخرى": drawn in prev, and as a thinner line. */
export function isQuietSeries(data: ChartData, index: number): boolean {
  const series = data.series[index];
  return series !== undefined && (isComparison(series.name) || (data.other && index === data.series.length - 1));
}

/** Colours per series for a line, area or bar chart, or per slice for a pie. */
export function plotColors(palette: Palette, data: ChartData, type: PlotType): string[] {
  if (type === 'pie') {
    return colorsFor(
      palette,
      data.labels.map((_, index) => data.other && index === data.labels.length - 1),
    );
  }
  return colorsFor(
    palette,
    data.series.map((_, index) => isQuietSeries(data, index)),
  );
}
