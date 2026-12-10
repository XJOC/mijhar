import type { ChartMode, IdentityTokens } from '../../api/identity';
import { contrast, DEUTERANOPIA, distance, distanceSeen, fromLch, lch, parseHex, PROTANOPIA, type Hex } from './colorMath';

/**
 * The Per-Theme Lightness Rule (DESIGN.md), as the server applies it
 * (`crates/bi-server/src/identity/palette.rs`): one brand colour, each theme
 * keeping its OKLCH hue and chroma and moving only its lightness, toward
 * contrast, until it reads there. The preview calculates here what the server
 * will calculate on the next read.
 */

export type ThemeName = 'dark' | 'light';
export type Themed<T> = Record<ThemeName, T>;

interface Rule {
  /** The ground of the theme a colour reads worst on. */
  worstGround: Hex;
  /** How lightness moves toward contrast with it. */
  step: number;
  /** Mijhar's own accent, which stands in when the client names no colour. */
  ownFill: Hex;
}

// The rule's own constants, the same as the server's: the shared vector table
// fails if either side changes alone.
const RULES: Themed<Rule> = {
  dark: { worstGround: '#1C2026', step: 0.004, ownFill: '#4CB5D5' },
  light: { worstGround: '#F3F4F6', step: -0.004, ownFill: '#0E7799' },
};

/** A colour under this chroma is too near grey. */
const GREY_CHROMA = 0.04;
/** The least OKLab distance between two series. */
export const SERIES_GAP = 0.1;
/** The same, as someone who cannot tell red from green sees them. */
const CVD_GAP = 0.06;
const WHITE: Hex = '#FFFFFF';
const ON_DARK: Hex = '#0B0D10';

export const ownFill = (theme: ThemeName): Hex => RULES[theme].ownFill;
export const worstGround = (theme: ThemeName): Hex => RULES[theme].worstGround;

/** White or the dark ink, whichever contrasts the fill more. */
const on = (fill: Hex): Hex => (contrast(fill, WHITE) >= contrast(fill, ON_DARK) ? WHITE : ON_DARK);

/** `color` if it passes as typed, else the first lightness toward contrast that does. */
function moved(rule: Rule, color: Hex, passes: (candidate: Hex) => boolean): Hex {
  if (passes(color)) {
    return color;
  }
  const [start, chroma, hue] = lch(color);
  // Summed step by step, as the server does it, so both stop on the same lightness.
  for (let lightness = start; lightness >= 0 && lightness <= 1; lightness += rule.step) {
    const candidate = fromLch(lightness, chroma, hue);
    if (passes(candidate)) {
      return candidate;
    }
  }
  return rule.step > 0 ? WHITE : '#000000';
}

function themeTokens(rule: Rule, brand: Hex): IdentityTokens {
  const ground = rule.worstGround;
  const accent = moved(rule, brand, (color) => contrast(color, ground) >= 3 && contrast(color, on(color)) >= 4.5);
  return {
    accent,
    accent_text: moved(rule, accent, (color) => contrast(color, ground) >= 4.5),
    on_accent: on(accent),
  };
}

/** Both themes' tokens for a brand colour; null when it is too near grey, the one refusal. */
export function brandTokens(brand: Hex): Themed<IdentityTokens> | null {
  if (lch(brand)[1] < GREY_CHROMA) {
    return null;
  }
  return { dark: themeTokens(RULES.dark, brand), light: themeTokens(RULES.light, brand) };
}

export type SecondRefusal = 'identity_second_color_grey' | 'identity_second_color_close';

/** The fill the second series takes beside `first`, or null when the two are too near to tell apart. */
function secondFill(rule: Rule, second: Hex, first: Hex): Hex | null {
  // A series carries no text, so only the fill's contrast applies.
  const fill = moved(rule, second, (color) => contrast(color, rule.worstGround) >= 3);
  const near =
    distance(fill, first) < SERIES_GAP || [PROTANOPIA, DEUTERANOPIA].some((sight) => distanceSeen(fill, first, sight) < CVD_GAP);
  return near ? null : fill;
}

/** The second series' fills beside the brand, or beside Mijhar's own accent without one. */
export function secondFills(second: Hex, brand: Themed<IdentityTokens> | null): Themed<Hex> | SecondRefusal {
  if (lch(second)[1] < GREY_CHROMA) {
    return 'identity_second_color_grey';
  }
  const dark = secondFill(RULES.dark, second, brand?.dark.accent ?? RULES.dark.ownFill);
  const light = secondFill(RULES.light, second, brand?.light.accent ?? RULES.light.ownFill);
  return dark === null || light === null ? 'identity_second_color_close' : { dark, light };
}

export type ColorRefusal = 'identity_color_invalid' | 'identity_color_grey' | SecondRefusal;

export interface Judged {
  /** null keeps Mijhar's hand-tuned tokens. */
  tokens: Themed<IdentityTokens> | null;
  /** The second colour's fills; null when there is none or it is not judged. */
  fills: Themed<Hex> | null;
}

/**
 * The colours as they would be saved, checked by the server's rules and in its
 * order (`check_colors` in `identity.rs`). A second colour is judged only while
 * charts follow the brand.
 */
export function checkColors(primary: string | null, second: string | null, mode: ChartMode): Judged | { error: ColorRefusal } {
  const brand = primary === null ? null : parseHex(primary);
  if (primary !== null && brand === null) {
    return { error: 'identity_color_invalid' };
  }
  const tokens = brand === null ? null : brandTokens(brand);
  if (brand !== null && tokens === null) {
    return { error: 'identity_color_grey' };
  }
  const other = second === null ? null : parseHex(second);
  if (second !== null && other === null) {
    return { error: 'identity_color_invalid' };
  }
  if (other === null || mode !== 'follow') {
    return { tokens, fills: null };
  }
  const fills = secondFills(other, tokens);
  return typeof fills === 'string' ? { error: fills } : { tokens, fills };
}
