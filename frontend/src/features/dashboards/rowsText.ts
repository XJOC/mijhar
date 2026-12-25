import type { DashboardFilter, FilterValues, RowsBy } from '../../api/types';
import { plural, t } from '../../i18n';
import { writtenDate } from './charts/dates';
import { formatNumber } from './charts/format';
import { fill } from './drill';

/**
 * The table's footer: the count, or at the page's limit the first rows and
 * where the rest are (DESIGN.md, rows page). The server marks the cut, since
 * it comes at 1,000 rows or 256 KB, whichever is first.
 */
export function rowsFooter(rows: number, truncated: boolean): string {
  const count = formatNumber(rows);
  return truncated ? fill(t('rows.cut'), { count }) : plural('table.rows', rows, count);
}

/** A clicked value as the tables write it: a date in words. */
export function valueText(value: string): string {
  return writtenDate(value) ?? value;
}

/** The value a mark stands for, or both of them on a split chart, a date as the tables write it. */
export function markText({ value, split }: { value: string; split?: Pick<RowsBy, 'value'> }): string {
  const values = split === undefined ? [value] : [value, split.value];
  return values.map(valueText).join(`${t('list.comma')} `);
}

/** One read-only condition of the rows page: a field name and what it is set to. */
export interface Condition {
  label: string;
  text: string;
}

/** The dashboard's filters that hold a value, in the dashboard's order: the ones in force. */
export function filtersInForce(filters: readonly DashboardFilter[], applied: FilterValues): Condition[] {
  return filters.flatMap((filter) => {
    const values = applied[filter.name] ?? [];
    return values.length === 0 ? [] : [{ label: filter.label, text: values.join(`${t('list.comma')} `) }];
  });
}

/** The clicked condition's field name: the filter's label when a filter has the column's name, else the column. */
export function clickedLabel(column: string, filters: readonly DashboardFilter[]): string {
  return filters.find((filter) => filter.name === column)?.label ?? column;
}
