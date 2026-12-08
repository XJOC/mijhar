import type { ValueOption } from './valueList';

/** A single choice: "all" (the empty value) clears the filter, anything else is the one value. */
export function pickOne(value: string): string[] {
  return value === '' ? [] : [value];
}

/**
 * Ticks or unticks one value of a multiple choice. The result follows the
 * list's order, so the link does not depend on click order; values the list
 * does not have (an old link) stay, ahead of the rest.
 */
export function toggleValue(options: readonly ValueOption[], draft: readonly string[], value: string): string[] {
  const picked = new Set(draft);
  if (!picked.delete(value)) {
    picked.add(value);
  }
  const known = new Set(options.map((option) => option.value));
  const unknown = [...picked].filter((item) => !known.has(item));
  return [...unknown, ...options.filter((option) => picked.has(option.value)).map((option) => option.value)];
}

export function sameSelection(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value) => b.includes(value));
}

/** How many values the draft adds or removes against what is applied. */
export function changeCount(draft: readonly string[], applied: readonly string[]): number {
  return draft.filter((value) => !applied.includes(value)).length + applied.filter((value) => !draft.includes(value)).length;
}

/**
 * Values of the link that the list no longer has. A list cut at its limit
 * names none: the value may sit past the cut.
 */
export function goneValues(values: readonly string[], options: readonly ValueOption[], truncated: boolean): string[] {
  if (truncated) {
    return [];
  }
  const known = new Set(options.map((option) => option.value));
  return values.filter((value) => !known.has(value));
}

export type ChipSummary =
  | { kind: 'all' }
  | { kind: 'one'; text: string; mono: boolean }
  | { kind: 'two'; first: string; second: string }
  | { kind: 'count'; count: number };

/**
 * What the chip says: nothing chosen, the one label, both labels, or a count.
 * A value the list does not know shows as it is, and a bare ID in mono.
 */
export function chipSummary(values: readonly string[], labelOf: (value: string) => string | undefined): ChipSummary {
  const [first, second] = values;
  if (first === undefined) {
    return { kind: 'all' };
  }
  const firstLabel = labelOf(first);
  if (values.length === 1) {
    return { kind: 'one', text: firstLabel ?? first, mono: firstLabel === undefined && /^\d+$/.test(first) };
  }
  if (values.length === 2 && second !== undefined) {
    return { kind: 'two', first: firstLabel ?? first, second: labelOf(second) ?? second };
  }
  return { kind: 'count', count: values.length };
}
