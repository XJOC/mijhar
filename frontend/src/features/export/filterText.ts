import type { DashboardFilter, FilterValues } from '../../api/types';

export interface FilterPair {
  label: string;
  /** The values written as one phrase, in the order the filter lists them. */
  value: string;
}

/**
 * The applied filters as name and value pairs: only those that have a value,
 * named as the filter bar names them. A value typed but not applied is not in
 * `applied`, so it is not in the file (docs/design/share.md, "Export panel").
 */
export function appliedFilterPairs(filters: readonly DashboardFilter[], applied: FilterValues, join: (values: readonly string[]) => string): FilterPair[] {
  return filters.flatMap((filter) => {
    const values = applied[filter.name] ?? [];
    return values.length === 0 ? [] : [{ label: filter.label === '' ? filter.name : filter.label, value: join(values) }];
  });
}
