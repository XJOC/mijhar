import type { Layout } from '../../../api/types';
import { RIYAL } from '../../../components/currency';
import { t, type MessageKey } from '../../../i18n';
import { isDefaultName, isMijhar } from '../../identity/brand';
import type { Hex } from '../../identity/colorMath';
import { ownFill, type ThemeName } from '../../identity/derive';
import type { Draft, Verdict } from './draft';

const BOTH: readonly ThemeName[] = ['dark', 'light'];

export interface Report {
  tone: 'info' | 'bad';
  text: string;
}

/** The themes where a shade differs from the colour as typed. */
const movedIn = (typed: Hex | null, shade: (theme: ThemeName) => Hex) => BOTH.filter((theme) => shade(theme) !== typed);

function byThemes(moved: readonly ThemeName[], dark: MessageKey, light: MessageKey, both: MessageKey): MessageKey {
  return moved.length > 1 ? both : moved[0] === 'dark' ? dark : light;
}

/** The line under the brand colour's field. */
export function colorReport(draft: Draft, verdict: Verdict): Report {
  if (verdict.primary === 'format') {
    return { tone: 'bad', text: t('identity.color_format').replace('{example}', '#2747A8') };
  }
  if (verdict.primary !== null) {
    return { tone: 'bad', text: t('identity.color_grey') };
  }
  const { tokens } = verdict;
  if (tokens === null) {
    return { tone: 'info', text: t('identity.color_default') };
  }
  const moved = movedIn(draft.primary, (theme) => tokens[theme].accent);
  const key = moved.length === 0 ? 'identity.color_fits' : byThemes(moved, 'identity.color_moved_dark', 'identity.color_moved_light', 'identity.color_moved_both');
  return { tone: 'info', text: t(key) };
}

export function colorSummary(draft: Draft, verdict: Verdict): string {
  if (verdict.primary !== null) {
    return t(verdict.primary === 'format' ? 'identity.sum_format' : 'identity.sum_grey');
  }
  const { tokens } = verdict;
  if (tokens === null) {
    return t('identity.sum_default').replace('{hex}', ownFill('dark'));
  }
  const moved = movedIn(draft.primary, (theme) => tokens[theme].accent);
  const hex = draft.primary ?? '';
  return moved.length === 0 ? hex : t(byThemes(moved, 'identity.sum_lighter', 'identity.sum_darker', 'identity.sum_both')).replace('{hex}', hex);
}

/** The line under the second colour's field, with the shades it took where it moved. */
export function secondReport(draft: Draft, verdict: Verdict): (Report & { shades: Hex[] }) | null {
  const bad = (text: string) => ({ tone: 'bad' as const, text, shades: [] });
  if (draft.mode !== 'follow' || verdict.primary !== null) {
    return null;
  }
  if (verdict.second === 'format') {
    return bad(t('identity.color_format').replace('{example}', '#B8862B'));
  }
  if (verdict.second !== null) {
    return bad(t(verdict.second === 'grey' ? 'identity.second_grey' : 'identity.second_close'));
  }
  const { fills } = verdict;
  if (fills === null) {
    return { tone: 'info', text: t('identity.second_none'), shades: [] };
  }
  const moved = movedIn(draft.second, (theme) => fills[theme]);
  const key = moved.length === 0 ? 'identity.second_fits' : byThemes(moved, 'identity.second_lighter', 'identity.second_darker', 'identity.second_both');
  return { tone: 'info', text: t(key), shades: moved.map((theme) => fills[theme]) };
}

export function chartsSummary(draft: Draft, verdict: Verdict): string {
  if (draft.mode === 'fixed') {
    return t('identity.charts_fixed');
  }
  if (verdict.second !== null) {
    return t('identity.sum_second_refused');
  }
  return t(draft.second === null ? 'identity.charts_follow' : 'identity.sum_two');
}

const hasMijharMark = (draft: Draft) => isMijhar(draft.name.trim(), draft.primary, draft.light !== null);

export function logoSummary(draft: Draft): string {
  const { light, dark } = draft;
  if (light === null) {
    return t(hasMijharMark(draft) ? 'identity.sum_logo_mijhar' : 'identity.sum_logo_none');
  }
  if (light.wide) {
    return t(dark === null ? 'identity.sum_logo_wide' : 'identity.sum_logo_wide_dark');
  }
  return t(dark === null ? 'identity.sum_logo_square' : 'identity.sum_logo_square_dark');
}

export function faviconLine(draft: Draft): string {
  if (draft.light !== null && !draft.light.wide) {
    return t('identity.favicon_logo');
  }
  return t(hasMijharMark(draft) ? 'identity.favicon_mijhar' : 'identity.favicon_letter');
}

/** Whether each step holds a value of the client's own that is valid, which its circle then ticks. */
export function stepsDone(draft: Draft, verdict: Verdict, layout: Layout): readonly boolean[] {
  return [
    verdict.name === null && !isDefaultName(draft.name.trim()),
    draft.light !== null,
    draft.primary !== null && verdict.primary === null,
    draft.mode === 'fixed' || (draft.second !== null && verdict.second === null && verdict.primary === null),
    layout === 'spaced',
    draft.currency !== RIYAL,
  ];
}
