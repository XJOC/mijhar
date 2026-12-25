// GET /identity, PUT /admin/identity and the logo routes ("البحث والهوية والسجل" in
// PROJECT_PLAN.md section 8). Change the plan first, then this file.

/**
 * The organization's identity, readable without a session. PUT /admin/identity answers with it
 * too. `tokens` is null for Mijhar's own colour, whose tokens are the hand-tuned ones in
 * tokens.css.
 */
export interface Identity {
  product_name: string;
  /** "#RRGGBB" in upper case, or null for Mijhar's colour. */
  primary_color: string | null;
  second_color: string | null;
  chart_mode: ChartMode;
  /** ISO 4217: what every amount is in. "SAR" until the organization chooses. */
  currency: string;
  tokens: Record<ThemeName, IdentityTokens> | null;
  logos: IdentityLogos;
}

/** `follow`: charts take their first colours from the brand. `fixed`: from the chart palette. */
export type ChartMode = 'follow' | 'fixed';

type ThemeName = 'dark' | 'light';

export interface IdentityTokens {
  accent: string;
  accent_text: string;
  on_accent: string;
}

/**
 * PUT /admin/identity/logo/light or /dark answers with this; the body is the file itself, SVG,
 * PNG or WebP. DELETE answers 204, and deleting `light` deletes `dark` too.
 */
export interface IdentityLogos {
  light: IdentityLogo | null;
  dark: IdentityLogo | null;
}

export interface IdentityLogo {
  /** Changes with the file, so the browser may keep what it names for good. */
  url: string;
  width: number;
  height: number;
  /** Wider than 1.5 to 1: it carries the name and stands alone. */
  wide: boolean;
}

/** PUT /admin/identity. The name is 1 to 40 characters once trimmed, counted by code point. */
export interface IdentityInput {
  product_name: string;
  primary_color: string | null;
  /** Checked only while `chart_mode` is `follow`; kept either way. */
  second_color: string | null;
  chart_mode: ChartMode;
  /** Three capital letters. */
  currency: string;
}
