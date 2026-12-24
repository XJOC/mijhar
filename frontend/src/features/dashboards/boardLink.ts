import type { DashboardFilter, FilterValues } from '../../api/types';
import { isDateText } from '../builder/validateText';
import { parseDateValue } from '../mail/relativeDates';
import type { MarkTarget } from './drill';
import { isListFilter } from './filters';

export type BoardLinkMapping = {
  column: string;
  target: string;
  filters: readonly { source: string; target: string }[];
};

// The template engine limits one list variable to 100 binds.
const MAX_LIST_VALUES = 100;

function accepts(filter: DashboardFilter, value: string): boolean {
  const text = value.trim();
  if (!text || (filter.allowed_values.length > 0 && !filter.allowed_values.includes(value))) {
    return false;
  }
  // The server reserves a leading @ for relative dates and resolves them at run time.
  if (value.startsWith('@')) {
    if (filter.kind !== 'date' || filter.multiple || filter.allowed_values.length || isListFilter(filter)) {
      return false;
    }
    return text === value && parseDateValue([value]).kind !== 'fixed';
  }
  switch (filter.kind) {
    case 'text':
      return true;
    case 'date':
      return isDateText(text);
    case 'number':
      // Number alone would also accept hexadecimal, binary and octal literals.
      return /^[0-9eE+.-]+$/.test(text) && Number.isFinite(Number(text));
  }
}

/** Return only explicit overrides. Dropping one invalid mapping could silently broaden the destination. */
export function boardLinkValues(
  link: BoardLinkMapping,
  mark: Pick<MarkTarget, 'column' | 'value'> | null,
  applied: FilterValues,
  source: readonly DashboardFilter[],
  destination: readonly DashboardFilter[],
): FilterValues | null {
  if (mark === null || !link.column.trim() || mark.column !== link.column) {
    return null;
  }
  const target = destination.find((filter) => filter.name === link.target);
  if (!target || !accepts(target, mark.value)) {
    return null;
  }

  const mapped = new Map([[link.target, [mark.value]]]);
  for (const pair of link.filters) {
    if (mapped.has(pair.target) || !Object.hasOwn(applied, pair.source)) {
      return null;
    }
    const from = source.find((filter) => filter.name === pair.source);
    const to = destination.find((filter) => filter.name === pair.target);
    if (!from || !to || from.kind !== to.kind || from.multiple !== to.multiple) {
      return null;
    }
    const values = applied[pair.source];
    if (!values?.length || values.length > (to.multiple ? MAX_LIST_VALUES : 1)) {
      return null;
    }
    if (!values.every((value) => accepts(from, value) && accepts(to, value))) {
      return null;
    }
    mapped.set(pair.target, [...values]);
  }
  return Object.fromEntries(mapped);
}
