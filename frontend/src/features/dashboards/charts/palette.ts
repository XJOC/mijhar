/**
 * Chart colors from the theme's roles (DESIGN.md): the primary series is the
 * accent and a second series is the previous period in `prev`. DESIGN.md
 * defines no palette past two series, so further series and pie slices step
 * the accent toward the panel, keeping the one-accent rule.
 */
export interface Palette {
  accent: string;
  prev: string;
  panel: string;
}

// How far each further color moves from the accent toward the panel.
const RAMP = [0, 0.3, 0.5, 0.65, 0.78] as const;

function channels(hex: string): [number, number, number] | null {
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(hex);
  const parts = long?.slice(1) ?? short?.slice(1).map((digit) => digit + digit);
  if (parts === undefined) {
    return null;
  }
  const [r = '0', g = '0', b = '0'] = parts;
  return [parseInt(r, 16), parseInt(g, 16), parseInt(b, 16)];
}

/** `from` moved `amount` (0..1) of the way to `to`; a color that is not hex comes back unchanged. */
export function mixHex(from: string, to: string, amount: number): string {
  const a = channels(from);
  const b = channels(to);
  if (a === null || b === null) {
    return from;
  }
  const mixed = a.map((value, index) => Math.round(value + ((b[index] ?? value) - value) * amount));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

function ramp(palette: Palette, count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    mixHex(palette.accent, palette.panel, RAMP[index % RAMP.length] ?? 0),
  );
}

/** Colors for the series of a line, area or bar chart. */
export function seriesColors(palette: Palette, count: number): string[] {
  if (count === 2) {
    return [palette.accent, palette.prev];
  }
  return ramp(palette, count);
}

/** Colors for the slices of a pie. */
export function sliceColors(palette: Palette, count: number): string[] {
  return ramp(palette, count);
}
