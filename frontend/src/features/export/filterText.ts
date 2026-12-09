import type { DashboardFilter, FilterValues } from '../../api/types';
import { t } from '../../i18n';
import { findPeriod } from '../dashboards/period';
import { dateWords, periodWords } from '../dashboards/periodText';

export interface FilterPair {
  label: string;
  /** The values written as one phrase, in the order the filter lists them. */
  value: string;
}

/**
 * The applied filters as name and value pairs: only those that have a value,
 * named as the filter bar names them. A value typed but not applied is not in
 * `applied`, so it is not in the file (docs/design/share.md, "Export panel").
 * A relative date is written as the day it means, and the two dates of a
 * ready-made period as that period's name with its dates, once.
 */
export function appliedFilterPairs(
  filters: readonly DashboardFilter[],
  applied: FilterValues,
  join: (values: readonly string[]) => string,
  today: Date = new Date(),
): FilterPair[] {
  const period = findPeriod(filters);
  const [start] = applied[period?.from.name ?? ''] ?? [];
  const [end] = applied[period?.to.name ?? ''] ?? [];
  const named = start === undefined || end === undefined ? null : periodWords(start, end, today);
  return filters.flatMap((filter) => {
    const values = applied[filter.name] ?? [];
    if (values.length === 0 || (named !== null && filter === period?.to)) {
      return [];
    }
    if (named !== null && filter === period?.from) {
      return [{ label: t('period.label'), value: named }];
    }
    const shown = filter.kind === 'date' ? values.map((value) => dateWords(value, today)) : values;
    return [{ label: filter.label === '' ? filter.name : filter.label, value: join(shown) }];
  });
}
