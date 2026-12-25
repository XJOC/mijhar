import type { ChartMode, Identity, IdentityInput, IdentityLogo, IdentityTokens } from '../../../api/identity';
import type { Layout } from '../../../api/types';
import type { Currency } from '../../../components/currency';
import type { MessageKey } from '../../../i18n';
import { isDefaultName } from '../../identity/brand';
import { normalizeHex, type Hex } from '../../identity/colorMath';
import { checkColors, type Themed } from '../../identity/derive';

/** A file chosen for a slot and not yet uploaded. `url` is an object URL of it. */
export interface PickedLogo {
  file: File;
  url: string;
  width: number;
  height: number;
}

export type Slot = 'light' | 'dark';

/** What the admin changed, over the saved identity. A field left out is as saved. */
export interface Edits {
  name?: string;
  primary?: Hex | null;
  second?: Hex | null;
  mode?: ChartMode;
  /** What amounts are in. The organization's own fact, so a return to Mijhar's identity keeps it. */
  currency?: Currency;
  light?: PickedLogo | 'remove';
  dark?: PickedLogo | 'remove';
  /** The text in a colour field while it is not yet the colour in `primary` or `second`. */
  primaryText?: string;
  secondText?: string;
  /** The card shape, only while it differs from the saved one. It is the organization's setting, not the identity's. */
  layout?: Layout;
}

export function without(edits: Edits, keys: readonly (keyof Edits)[]): Edits {
  return Object.fromEntries(Object.entries(edits).filter(([key]) => !keys.includes(key as keyof Edits))) as Edits;
}

/** The edits with this card shape chosen; the saved one again leaves nothing to save. */
export function withLayout(edits: Edits, chosen: Layout, saved: Layout): Edits {
  const rest = without(edits, ['layout']);
  return chosen === saved ? rest : { ...rest, layout: chosen };
}

export interface DraftLogo {
  url: string;
  width: number;
  height: number;
  wide: boolean;
  /** null for the logo already saved. */
  picked: PickedLogo | null;
}

/** The identity as the screen shows it: the saved one with the edits over it. */
export interface Draft {
  name: string;
  primary: Hex | null;
  second: Hex | null;
  mode: ChartMode;
  currency: Currency;
  light: DraftLogo | null;
  dark: DraftLogo | null;
}

/** The server counts the name in code points, after trimming. */
export const nameLength = (name: string) => [...name.trim()].length;
export const NAME_LIMIT = 40;

/** Wider than 1.5 to 1: such a logo carries the name and stands alone, as the server judges it. */
export const isWide = (width: number, height: number) => width * 2 > height * 3;

function logoOf(saved: IdentityLogo | null, edit: PickedLogo | 'remove' | undefined): DraftLogo | null {
  if (edit === 'remove') {
    return null;
  }
  if (edit !== undefined) {
    return { url: edit.url, width: edit.width, height: edit.height, wide: isWide(edit.width, edit.height), picked: edit };
  }
  return saved === null ? null : { ...saved, picked: null };
}

export function draftOf(saved: Identity, edits: Edits): Draft {
  const light = logoOf(saved.logos.light, edits.light);
  return {
    name: edits.name ?? saved.product_name,
    primary: edits.primary === undefined ? saved.primary_color : edits.primary,
    second: edits.second === undefined ? saved.second_color : edits.second,
    mode: edits.mode ?? saved.chart_mode,
    currency: edits.currency ?? saved.currency,
    light,
    // The dark logo stands beside the main one, never alone.
    dark: light === null ? null : logoOf(saved.logos.dark, edits.dark),
  };
}

export type ColorProblem = 'format' | 'grey' | 'close';

export interface Verdict {
  name: 'empty' | 'long' | null;
  primary: ColorProblem | null;
  /** The client colour's tokens; null for Mijhar's colour, and while the colour is refused. */
  tokens: Themed<IdentityTokens> | null;
  second: ColorProblem | null;
  /** The second colour's fills while it is judged and passes. */
  fills: Themed<Hex> | null;
}

/** Typed text that is not yet a colour. */
const unfinished = (text: string | undefined) => text !== undefined && text.trim() !== '' && normalizeHex(text) === null;

function nameProblem(name: string): Verdict['name'] {
  const length = nameLength(name);
  return length === 0 ? 'empty' : length > NAME_LIMIT ? 'long' : null;
}

function secondVerdict(draft: Draft, edits: Edits, primary: Hex | null): Pick<Verdict, 'second' | 'fills'> {
  if (draft.mode !== 'follow') {
    return { second: null, fills: null };
  }
  if (unfinished(edits.secondText)) {
    return { second: 'format', fills: null };
  }
  const judged = checkColors(primary, draft.second, 'follow');
  if (!('error' in judged)) {
    return { second: null, fills: judged.fills };
  }
  return { second: judged.error === 'identity_second_color_grey' ? 'grey' : 'close', fills: null };
}

/** What the server would refuse, said before it is asked. */
export function judge(draft: Draft, edits: Edits): Verdict {
  const name = nameProblem(draft.name);
  const alone = checkColors(draft.primary, null, 'follow');
  const primary = unfinished(edits.primaryText) ? 'format' : 'error' in alone ? 'grey' : null;
  if (primary !== null || 'error' in alone) {
    return { name, primary, tokens: null, second: null, fills: null };
  }
  return { name, primary, tokens: alone.tokens, ...secondVerdict(draft, edits, draft.primary) };
}

/** Why the draft cannot be saved, or null. */
export function blocking(verdict: Verdict): MessageKey | null {
  if (verdict.name !== null) {
    return verdict.name === 'empty' ? 'identity.block_name' : 'identity.block_name_long';
  }
  if (verdict.primary !== null) {
    return 'identity.block_color';
  }
  return verdict.second === null ? null : 'identity.block_second';
}

const logoChanged = (saved: IdentityLogo | null, edit: PickedLogo | 'remove' | undefined) =>
  edit !== undefined && (edit !== 'remove' || saved !== null);

export interface Changed {
  name: boolean;
  logo: boolean;
  color: boolean;
  charts: boolean;
  shape: boolean;
  currency: boolean;
}

/** Which steps hold something not yet saved. */
export function changed(saved: Identity, edits: Edits): Changed {
  const draft = draftOf(saved, edits);
  return {
    name: draft.name.trim() !== saved.product_name,
    logo: logoChanged(saved.logos.light, edits.light) || (draft.light !== null && logoChanged(saved.logos.dark, edits.dark)),
    color: draft.primary !== saved.primary_color,
    charts: draft.mode !== saved.chart_mode || draft.second !== saved.second_color,
    shape: edits.layout !== undefined,
    currency: draft.currency !== saved.currency,
  };
}

export const isChanged = (steps: Changed) => steps.name || steps.logo || steps.color || steps.charts || steps.shape || steps.currency;

/** Mijhar's identity put into the draft; nothing changes until it is saved. A chosen card shape or currency stays chosen. */
export function restoreEdits(defaultName: string, { layout, currency }: Edits = {}): Edits {
  const identity: Edits = { name: defaultName, primary: null, second: null, mode: 'follow', light: 'remove', dark: 'remove' };
  return { ...identity, ...(layout === undefined ? {} : { layout }), ...(currency === undefined ? {} : { currency }) };
}

export function isRestored(draft: Draft, edits: Edits): boolean {
  const typed = unfinished(edits.primaryText) || unfinished(edits.secondText);
  const plain = draft.primary === null && draft.second === null && draft.mode === 'follow';
  return !typed && plain && draft.light === null && isDefaultName(draft.name);
}

export function inputOf(draft: Draft): IdentityInput {
  return { product_name: draft.name.trim(), primary_color: draft.primary, second_color: draft.second, chart_mode: draft.mode, currency: draft.currency };
}
