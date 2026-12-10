import css from '../../styles/tokens.css?raw';
import type { Themed } from './derive';

/** A theme's custom properties by name, such as `--color-panel`. */
export type Variables = Readonly<Record<string, string>>;

/** The declarations of the block that `opening` starts. The theme blocks hold no nested braces. */
function blockOf(source: string, opening: string): Record<string, string> {
  const start = source.indexOf(opening);
  const body = start === -1 ? '' : source.slice(start + opening.length, source.indexOf('}', start));
  const declarations = body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g);
  return Object.fromEntries(Array.from(declarations, ([, name = '', value = '']) => [name, value.trim()]));
}

/** Both themes as tokens.css declares them: the light one is the dark one with its own values over it. */
export function parseThemes(source: string): Themed<Variables> {
  const dark = blockOf(source, '@theme static {');
  return { dark, light: { ...dark, ...blockOf(source, "[data-theme='light'] {") } };
}

// Read from the one tokens file, so the identity screen can draw both themes at
// once, and the chart rule knows the fixed palette of the theme the page is not
// in. Only the identity screen and a client's colours load this.
export const THEMES = parseThemes(css);

/** `--color-chart-1` to `--color-chart-5` of a theme. */
export function chartSlots(themes: Themed<Variables>, theme: keyof Themed<Variables>): string[] {
  return [1, 2, 3, 4, 5].map((slot) => themes[theme][`--color-chart-${String(slot)}`] ?? '');
}
