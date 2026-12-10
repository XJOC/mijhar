import type { ChartMode, IdentityTokens } from '../../api/identity';
import { distance, type Hex } from './colorMath';
import { ownFill, SERIES_GAP, type Themed, type ThemeName } from './derive';

/**
 * Follow the brand (DESIGN.md, Chart colour modes): the brand fill is the first
 * series and the second colour the second. The fixed slots follow in order from
 * slot 2, leaving out those too near a brand colour; they come back only when
 * nothing else is left, because five series must still be told apart.
 */
export function followSeries(fill: Hex, second: Hex | null, slots: readonly Hex[]): Hex[] {
  const lead = second === null ? [fill] : [fill, second];
  const order = [...slots.slice(1), ...slots.slice(0, 1)];
  const near = (slot: Hex) => lead.some((one) => distance(one, slot) < SERIES_GAP);
  return [...lead, ...order.filter((slot) => !near(slot)), ...order.filter(near)].slice(0, slots.length);
}

/** The five series colours of a theme under either mode. */
export function seriesFor(
  theme: ThemeName,
  mode: ChartMode,
  tokens: Themed<IdentityTokens> | null,
  fills: Themed<Hex> | null,
  slots: readonly Hex[],
): readonly Hex[] {
  if (mode === 'fixed') {
    return slots;
  }
  return followSeries(tokens?.[theme].accent ?? ownFill(theme), fills?.[theme] ?? null, slots);
}
