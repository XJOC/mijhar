import type { BuilderDef, Bucket, ColumnRef, LastUnit } from '../../api/builder';
import { isComputedRef } from './refs';

// Every name goes between backticks, so there is no reserved-word list in the browser. A backtick
// inside a name is refused when the definition is checked, so nothing needs doubling here.
export function quoteName(name: string): string {
  return `\`${name}\``;
}

/** A text value between quotes, with each quote doubled: the same under either `NO_BACKSLASH_ESCAPES` setting. */
export function quoteText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** The expression of a computed column, as the person wrote it. */
function computedExpr(def: BuilderDef, name: string): string {
  return def.computed.find((column) => column.name === name)?.expr ?? '';
}

/** A column where a whole value is wanted: a computed column goes between parentheses. */
export function columnSql(def: BuilderDef, ref: ColumnRef): string {
  if (isComputedRef(ref)) {
    return `(${computedExpr(def, ref.computed)})`;
  }
  return `${quoteName(ref.table)}.${quoteName(ref.name)}`;
}

/** A column inside an aggregate function, which already has its own parentheses. */
export function measureColumnSql(def: BuilderDef, ref: ColumnRef): string {
  return isComputedRef(ref) ? computedExpr(def, ref.computed) : columnSql(def, ref);
}

/** The first day of the period that holds `column`, as a `DATE` (the week starts on Sunday). */
export function bucketSql(bucket: Bucket, column: string): string {
  switch (bucket) {
    case 'day':
      return `DATE(${column})`;
    case 'week':
      return `DATE(${column}) - INTERVAL (DAYOFWEEK(${column}) - 1) DAY`;
    case 'month':
      return `CAST(DATE_FORMAT(${column}, '%Y-%m-01') AS DATE)`;
    case 'quarter':
      return `MAKEDATE(YEAR(${column}), 1) + INTERVAL (QUARTER(${column}) - 1) QUARTER`;
    case 'year':
      return `MAKEDATE(YEAR(${column}), 1)`;
  }
}

/** The first day of the current day, month, quarter or year, by the database's clock. */
export function periodStartSql(unit: LastUnit): string {
  return unit === 'day' ? 'CURDATE()' : bucketSql(unit, 'CURDATE()');
}
