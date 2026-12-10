import type { Identity } from '../../api/identity';
import type { Hex } from './colorMath';
import { checkColors, type Themed } from './derive';
import { seriesFor } from './series';
import { chartSlots, THEMES } from './themeTokens';

/** The series colours a saved identity gives charts while they follow the brand. */
export function savedSeries(identity: Identity): Themed<readonly Hex[]> {
  // The server refused every pair it could not tell apart, so a refusal here is
  // a colour kept from the fixed mode under an older rule: it is left out.
  const judged = checkColors(identity.primary_color, identity.second_color, 'follow');
  const fills = 'error' in judged ? null : judged.fills;
  return {
    dark: seriesFor('dark', 'follow', identity.tokens, fills, chartSlots(THEMES, 'dark')),
    light: seriesFor('light', 'follow', identity.tokens, fills, chartSlots(THEMES, 'light')),
  };
}
