import { fromLch, lch, normalizeHex } from '../../identity/colorMath';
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
  /** The slices of a small pie after its largest, a step paler each: `--color-slice-2` to `--color-slice-5`. */
  rest: readonly string[];
}

/**
 * The same roles as CSS variables, for drawings made of HTML that can take a
 * colour from the page's own theme; a canvas needs the resolved values.
 */
export const CSS_PALETTE: Palette = {
  accent: 'var(--color-series-1)',
  prev: 'var(--color-prev)',
  slots: [1, 2, 3, 4, 5].map((slot) => `var(--color-series-${String(slot)})`),
  rest: [2, 3, 4, 5].map((slice) => `var(--color-slice-${String(slice)})`),
};

// DESIGN.md, Chart Palette: five slots; a sixth series and beyond fold into one.
export const PALETTE_SLOTS = 5;

// A series compared against, as the KPI names it (`previous_value`): the
// previous period is drawn in prev and takes no slot.
const COMPARISON = /^previous_/i;

export function isComparison(name: string): boolean {
  return COMPARISON.test(name);
}

/** Continue a pie's palette from the current theme. Rotate each new group by the golden angle. */
function sliceColor(palette: Palette, index: number): string {
  const source = palette.slots[index % palette.slots.length] ?? palette.accent;
  const hex = normalizeHex(source);
  if (hex === null) {
    return source;
  }
  const group = Math.floor(index / palette.slots.length);
  const [light, chroma, hue] = lch(hex);
  const shade = light + (group % 2 === 1 ? -0.08 : 0.08);
  return fromLch(Math.max(0.35, Math.min(0.85, shade)), chroma, hue + group * Math.PI * (3 - Math.sqrt(5)));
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
    const color = palette.slots[slot] ?? sliceColor(palette, slot);
    slot += 1;
    return color;
  });
}

/** The previous period or "أخرى": drawn in prev, and as a thinner line. */
export function isQuietSeries(data: ChartData, index: number): boolean {
  const series = data.series[index];
  return series !== undefined && ((data.split === undefined && isComparison(series.name)) || (data.other && index === data.series.length - 1));
}

/** Whether a pie has few enough slices to be told apart by one colour and its paler steps, in the order of its names. */
export function isSmallPie(palette: Palette, data: ChartData): boolean {
  return data.labels.length <= palette.rest.length + 1;
}

/** The largest slice takes the accent, or the lit one while a filter holds it; the rest are paler by size. */
function smallPie(palette: Palette, data: ChartData, lit: number | null): string[] {
  const values = data.series[0]?.values ?? [];
  const bySize = values.map((_, index) => index).sort((a, b) => (values[b] ?? 0) - (values[a] ?? 0));
  const leading = lit ?? bySize[0];
  const others = bySize.filter((index) => index !== leading);
  return values.map((_, index) => (index === leading ? palette.accent : (palette.rest[others.indexOf(index)] ?? palette.prev)));
}

/** Colours per series for a line, area or bar chart, or per slice for a pie. */
export function plotColors(palette: Palette, data: ChartData, type: PlotType, lit: number | null = null): string[] {
  if (type === 'pie' && isSmallPie(palette, data)) {
    return smallPie(palette, data, lit);
  }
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
