import type { AlertPick, DashboardFilter, FilterValues } from '../../../api/types';
import { plural, t, type MessageKey } from '../../../i18n';
import { shownNumber } from '../../mail/alertText';
import { hourLabel } from '../../mail/alertTime';
import { describeChoice, parseDateValue } from '../../mail/relativeDates';

/** One run of the sentence: the settings are strong (ink, 600) and the joining words are muted (The Alert Sentence Rule). */
export interface Part {
  text: string;
  strong: boolean;
}

export interface SentenceInput {
  cardTitle: string;
  /** The watched column of a card that is not a number; null for a kpi, progress or gauge. */
  column: string | null;
  pick: AlertPick;
  op: 'gt' | 'lt' | 'rows';
  limit: string;
  people: number;
  /** Each filter that holds a value, as its label and the value in words. */
  filters: readonly { label: string; value: string }[];
  frequency: 'hourly' | 'daily';
  hour: number | null;
  repeat: 'once' | 'daily';
  paused: boolean;
}

const PICK_WORD: Record<AlertPick, MessageKey> = {
  last: 'alert.s.pick_last',
  sum: 'alert.s.pick_sum',
  max: 'alert.s.pick_max',
  min: 'alert.s.pick_min',
};

const say = (text: string): Part => ({ text, strong: false });
const set = (text: string): Part => ({ text, strong: true });

/** A template's own words around the runs that fill its slots, so that each language keeps its order. */
function around(template: string, slots: Readonly<Record<string, readonly Part[]>>): Part[] {
  const pieces = template.split(/(\{\w+\})/).filter((piece) => piece !== '');
  return pieces.flatMap((piece) => slots[piece.slice(1, -1)] ?? [say(piece)]);
}

function quoted(text: string): string {
  return `«${text}»`;
}

function watched(input: SentenceInput): Part[] {
  if (input.column === null) {
    return [set(quoted(input.cardTitle))];
  }
  return [say(`${t(PICK_WORD[input.pick])} `), set(quoted(input.column)), say(` ${t('alert.s.in')} `), set(quoted(input.cardTitle))];
}

/** The limit as every number is written, or the word for it until there is one. */
function limitPart({ limit }: SentenceInput): Part {
  return limit.trim() === '' ? say(t('alert.s.the_limit')) : set(shownNumber(limit.trim()));
}

function condition(input: SentenceInput): Part[] {
  if (input.op === 'rows') {
    return [say(`${t('alert.s.rows_appear')} `), set(quoted(input.cardTitle))];
  }
  return around(t(input.op === 'gt' ? 'alert.s.goes_over' : 'alert.s.goes_under'), { what: watched(input), limit: [limitPart(input)] });
}

function filtersPart(input: SentenceInput): Part[] {
  if (input.filters.length === 0) {
    return [];
  }
  return [say(`${t('alert.s.with_filters')} `), set(input.filters.map((filter) => `${filter.label} ${filter.value}`).join(t('alert.s.comma')))];
}

function schedule(input: SentenceInput): Part[] {
  const when = input.frequency === 'hourly' || input.hour === null ? t('alert.s.hourly') : `${t('alert.s.daily_at')} ${hourLabel(input.hour)}`;
  return [say(`${t('alert.s.checked')} `), set(when)];
}

function quiet(input: SentenceInput): Part[] {
  if (input.repeat === 'daily') {
    return [say(t('alert.s.repeats_daily'))];
  }
  if (input.op === 'rows') {
    return [say(t('alert.s.quiet_rows'))];
  }
  return [
    say(`${t('alert.s.quiet_until')} `),
    limitPart(input),
    say(` ${input.op === 'gt' ? t('alert.s.or_less') : t('alert.s.or_more')}`),
  ];
}

/**
 * The alert as one sentence built from its settings: who gets mail, when, with which filters, how
 * often it is checked, and when it stops repeating. It heads the inspector and composes live in the editor.
 */
export function alertSentence(input: SentenceInput): Part[] {
  const lead = input.paused ? t('alert.s.sends_paused') : t('alert.s.sends');
  return [
    say(`${lead} `),
    set(plural('alert.people', input.people, String(input.people))),
    say(` ${t('alert.s.when')} `),
    ...condition(input),
    ...filtersPart(input),
    say('. '),
    ...schedule(input),
    say(t('alert.s.comma')),
    ...quiet(input),
    say('.'),
  ];
}

export function sentenceText(parts: readonly Part[]): string {
  return parts.map((part) => part.text).join('');
}

function heldValues(values: FilterValues, name: string): string[] {
  return (values[name] ?? []).filter((value) => value.trim() !== '');
}

/** Each dashboard filter that holds a value, as its label and the value in words: a date is "قبل 7 أيام" or "أمس", not `@day:7`. */
export function filterWords(defs: readonly DashboardFilter[], values: FilterValues): { label: string; value: string }[] {
  return defs.flatMap((filter) => {
    const held = heldValues(values, filter.name);
    if (held.length === 0) {
      return [];
    }
    return [{ label: filter.label, value: filter.kind === 'date' ? describeChoice(parseDateValue(held)) : held.join(t('alert.s.comma')) }];
  });
}

/**
 * `filterWords` for a saved alert, which carries each set filter's label and not its kind. A relative value
 * says by itself that it is a date, since the server takes one in a date filter only; a fixed date reads as typed.
 */
export function savedFilterWords(labels: Readonly<Record<string, string>>, values: FilterValues): { label: string; value: string }[] {
  return Object.entries(labels).flatMap(([name, label]) => {
    const held = heldValues(values, name);
    if (held.length === 0) {
      return [];
    }
    const choice = parseDateValue(held);
    const relative = choice.kind === 'days' || choice.kind === 'months' || choice.kind === 'monthEnds';
    return [{ label, value: relative ? describeChoice(choice) : held.join(t('alert.s.comma')) }];
  });
}
