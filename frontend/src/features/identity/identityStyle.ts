import type { IdentityTokens } from '../../api/identity';
import type { Themed } from './derive';

/** What `--color-series-1` to `-5` are set to, or null to leave tokens.css's own: the accent, then slots 2 to 5. */
export type Series = Themed<readonly string[]> | null;

const FIXED_SLOTS = [1, 2, 3, 4, 5].map((slot) => `var(--color-chart-${String(slot)})`);

/** The Chart Palette from slot 1, single-series charts included. */
export const FIXED_SERIES: Series = { dark: FIXED_SLOTS, light: FIXED_SLOTS };

function declarations(tokens: IdentityTokens | undefined, series: readonly string[] | undefined): string {
  const accent =
    tokens === undefined
      ? []
      : [`--color-accent:${tokens.accent}`, `--color-accent-text:${tokens.accent_text}`, `--color-on-accent:${tokens.on_accent}`];
  const slots = (series ?? []).map((color, index) => `--color-series-${String(index + 1)}:${color}`);
  return [...accent, ...slots].join(';');
}

/**
 * The text of the `identity-tokens` style element: the one the server writes
 * into the page, with the series colours it leaves to the browser. The light
 * block names the attribute alone too, for the PDF's light probe. Empty for
 * Mijhar's own identity.
 */
export function identityCss(tokens: Themed<IdentityTokens> | null, series: Series): string {
  const dark = declarations(tokens?.dark, series?.dark);
  const light = declarations(tokens?.light, series?.light);
  return dark === '' ? '' : `:root{${dark}}:root[data-theme='light'],[data-theme='light']{${light}}`;
}
