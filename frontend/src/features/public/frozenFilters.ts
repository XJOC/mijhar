import type { FilterValues, PublicFilter } from '../../api/types';
import { t } from '../../i18n';
import { joinList } from '../../i18n/list';

export interface FrozenFilter {
  label: string;
  value: string;
}

/** A link's saved filters as name and value pairs, leaving out any that holds no value. `labelOf` names a filter by its variable name. */
export function frozenFilters(values: FilterValues, labelOf: (name: string) => string): FrozenFilter[] {
  return Object.entries(values).flatMap(([name, list]) => (list.length === 0 ? [] : [{ label: labelOf(name), value: joinList(list) }]));
}

/** The filters a public page shows. A filter the owner never titled shows as "فلتر", never as its variable name. */
export function publicFrozenFilters(filters: readonly PublicFilter[]): FrozenFilter[] {
  return filters.flatMap((filter) =>
    filter.values.length === 0 ? [] : [{ label: filter.label.trim() === '' ? t('public.filter_unnamed') : filter.label, value: joinList(filter.values) }],
  );
}
