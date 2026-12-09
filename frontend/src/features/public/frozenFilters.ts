import type { FilterValues, PublicFilter } from '../../api/types';
import { t } from '../../i18n';
import { joinList } from '../../i18n/list';
import { dateWords, findFrozenPeriod } from '../dashboards/periodText';

export interface FrozenFilter {
  label: string;
  value: string;
}

/**
 * Entries as pairs: a relative date as the day it means, and the two entries of a ready-made period as one
 * pair with its name and dates, in the place of the start. Only an entry of a single date-like value changes.
 */
function pairsOf(entries: readonly { label: string; values: readonly string[] }[], today: Date): FrozenFilter[] {
  const period = findFrozenPeriod(
    entries.map((entry) => entry.values),
    today,
  );
  return entries.flatMap((entry, at) => {
    if (period?.to === at) {
      return [];
    }
    if (period?.from === at) {
      return [{ label: t('period.label'), value: period.words }];
    }
    return [{ label: entry.label, value: joinList(entry.values.map((value) => dateWords(value, today))) }];
  });
}

/** A link's saved filters as name and value pairs, leaving out any that holds no value. `labelOf` names a filter by its variable name. */
export function frozenFilters(values: FilterValues, labelOf: (name: string) => string, today: Date = new Date()): FrozenFilter[] {
  const entries = Object.entries(values).flatMap(([name, list]) => (list.length === 0 ? [] : [{ label: labelOf(name), values: list }]));
  return pairsOf(entries, today);
}

/** The filters a public page shows. A filter the owner never titled shows as "فلتر", never as its variable name. */
export function publicFrozenFilters(filters: readonly PublicFilter[], today: Date = new Date()): FrozenFilter[] {
  const entries = filters.flatMap((filter) =>
    filter.values.length === 0 ? [] : [{ label: filter.label.trim() === '' ? t('public.filter_unnamed') : filter.label, values: filter.values }],
  );
  return pairsOf(entries, today);
}
