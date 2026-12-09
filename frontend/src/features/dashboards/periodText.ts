import { t } from '../../i18n';
import { formatSpan, PRESETS, readPeriod, resolveDate } from './period';

/** A date filter's value as it reads on screen: a relative one as the day it means, anything else untouched. */
export function dateWords(value: string, today: Date): string {
  return resolveDate(value, today) ?? value;
}

/** "آخر 30 يوماً (10 نوفمبر – 9 ديسمبر)" for two values that are a ready-made period; null for any other two. */
export function periodWords(from: string, to: string, today: Date): string | null {
  const state = readPeriod(from, to);
  if (state.kind !== 'preset') {
    return null;
  }
  const start = resolveDate(state.preset.from, today);
  const end = resolveDate(state.preset.to, today);
  const name = t(state.preset.label);
  return start !== null && end !== null ? `${name} (${formatSpan(start, end)})` : name;
}

export interface FrozenPeriod {
  /** Positions in the list given, of the entry that holds the start and of the one that holds the end. */
  from: number;
  to: number;
  words: string;
}

function single(values: readonly string[]): string | null {
  const [only] = values;
  return values.length === 1 && only !== undefined && only.startsWith('@') ? only : null;
}

/**
 * A saved link knows its filters by name or title, not which two are one period, so the two are found by
 * what they hold: one relative value each, and together a ready-made period. The period chip is the only
 * thing that writes such values.
 */
export function findFrozenPeriod(lists: readonly (readonly string[])[], today: Date): FrozenPeriod | null {
  const values = lists.map(single);
  for (const preset of PRESETS) {
    const from = values.indexOf(preset.from);
    const to = values.findIndex((value, at) => value === preset.to && at !== from);
    if (from >= 0 && to >= 0) {
      const words = periodWords(preset.from, preset.to, today);
      return words === null ? null : { from, to, words };
    }
  }
  return null;
}
