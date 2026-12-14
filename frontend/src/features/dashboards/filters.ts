import type { DashboardFilter, FilterValues } from '../../api/types';

function isBlank(value: string): boolean {
  return value.trim() === '';
}

/** A filter whose values come from a query: the viewer picks from a list loaded when the filter opens. */
export function isListFilter(filter: DashboardFilter): boolean {
  return filter.values_query !== undefined && filter.values_query !== null;
}

/**
 * The filters as a request sends them back. A builder is not sent the SQL of a query list, and the server keeps
 * the saved query of a filter that comes without one, so a query that arrived without its SQL is not returned.
 */
export function filtersToSend(filters: readonly DashboardFilter[]): DashboardFilter[] {
  return filters.map((filter) => (isListFilter(filter) && filter.values_query?.sql === undefined ? { ...filter, values_query: null } : filter));
}

/** Values typed in one box for a multiple filter without a list, split on Latin or Arabic commas. */
export function splitValues(text: string): string[] {
  return text
    .split(/[,،]/)
    .map((value) => value.trim())
    .filter((value) => value !== '');
}

/**
 * The applied value of every dashboard filter, read from the page URL, as the
 * `filters` of a run request: a filter without a value is sent as an empty
 * list. Unknown names, blank values, repeats, values outside `allowed_values`
 * and extra values on a single filter are dropped, so a hand-edited link still
 * runs instead of failing every widget.
 */
export function readFilterValues(filters: readonly DashboardFilter[], params: URLSearchParams): FilterValues {
  const values: FilterValues = {};
  for (const filter of filters) {
    const allowed = filter.allowed_values;
    // An explicit empty URL value means the viewer cleared the default.
    const initial = params.has(filter.name) ? params.getAll(filter.name) : filter.default_values ?? [];
    const list = [...new Set(initial)].filter(
      (value) => !isBlank(value) && (allowed.length === 0 || allowed.includes(value)),
    );
    values[filter.name] = filter.multiple ? list : list.slice(0, 1);
  }
  return values;
}

/** The URL params with the dashboard filters set to `values`; params that are not filters are kept. */
export function writeFilterValues(
  filters: readonly DashboardFilter[],
  values: FilterValues,
  params: URLSearchParams,
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const filter of filters) {
    next.delete(filter.name);
    for (const value of values[filter.name] ?? []) {
      if (!isBlank(value)) {
        next.append(filter.name, value);
      }
    }
    if (filter.default_values?.length && !next.has(filter.name)) {
      next.set(filter.name, '');
    }
  }
  return next;
}
