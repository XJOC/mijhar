import type { BuilderCondition, BuilderDef, LastCondition } from '../../api/builder';
import { columnSql, periodStartSql, quoteText } from './sqlText';
import { isDateText } from './validateText';

/** One condition as SQL: the parts that always apply, and the parts that apply only when a filter has a value. */
export interface ConditionParts {
  fixed: string[];
  /** Each already wrapped as `[[AND …]]`. */
  optional: string[];
}

const fixed = (...parts: string[]): ConditionParts => ({ fixed: parts, optional: [] });
const optional = (...parts: string[]): ConditionParts => ({ fixed: [], optional: parts.map((p) => `[[AND ${p}]]`) });

function listSql(column: string, values: string[], negate: boolean): string {
  if (values.length === 1) {
    return `${column} ${negate ? '<>' : '='} ${values[0] ?? ''}`;
  }
  return `${column} ${negate ? 'NOT IN' : 'IN'} (${values.join(', ')})`;
}

/** `is_not` and `ne` keep the rows where the column is NULL, as Metabase does. */
function listCondition(column: string, values: string[], negate: boolean): ConditionParts {
  const text = listSql(column, values, negate);
  return fixed(negate ? `(${text} OR ${column} IS NULL)` : text);
}

function lastCondition(column: string, condition: LastCondition): ConditionParts {
  const unit = condition.unit.toUpperCase();
  const start = periodStartSql(condition.unit);
  if (!condition.current) {
    return fixed(`${column} >= ${start} - INTERVAL ${String(condition.count)} ${unit}`, `${column} < ${start}`);
  }
  // The running period is the first of the `count`, so only count - 1 earlier ones come before it.
  const back = condition.count - 1;
  const from = back === 0 ? start : `${start} - INTERVAL ${String(back)} ${unit}`;
  return fixed(`${column} >= ${from}`, `${column} < ${start} + INTERVAL 1 ${unit}`);
}

function dayAfter(day: string): string {
  return `${quoteText(day)} + INTERVAL 1 DAY`;
}

function betweenCondition(column: string, values: string[]): ConditionParts {
  const [first = '', second = ''] = values;
  // The format tells a range of days from a range of numbers: the definition carries no column type.
  if (isDateText(first)) {
    return fixed(`${column} >= ${quoteText(first)}`, `${column} < ${dayAfter(second)}`);
  }
  return fixed(`${column} BETWEEN ${first} AND ${second}`);
}

function filterCondition(column: string, condition: BuilderCondition): ConditionParts {
  if (condition.op === 'filter') {
    return optional(`${column} IN ({{${condition.filter}}})`);
  }
  if (condition.op === 'filter_month') {
    const start = `DATE_FORMAT({{${condition.filter}}}, '%Y-%m-01')`;
    return optional(`${column} >= ${start} AND ${column} < ${start} + INTERVAL 1 MONTH`);
  }
  if (condition.op !== 'filter_range') {
    return fixed();
  }
  const parts: string[] = [];
  if (condition.from !== undefined && condition.from !== null) {
    parts.push(`${column} >= {{${condition.from}}}`);
  }
  if (condition.to !== undefined && condition.to !== null) {
    parts.push(`${column} < {{${condition.to}}} + INTERVAL 1 DAY`);
  }
  return optional(...parts);
}

function dayCondition(column: string, condition: BuilderCondition & { values: string[] }): ConditionParts {
  const day = condition.values[0] ?? '';
  switch (condition.op) {
    case 'on':
      return fixed(`${column} >= ${quoteText(day)}`, `${column} < ${dayAfter(day)}`);
    case 'before':
      return fixed(`${column} < ${quoteText(day)}`);
    default:
      return fixed(`${column} >= ${dayAfter(day)}`);
  }
}

const COMPARISONS = { gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;

export function conditionParts(def: BuilderDef, condition: BuilderCondition): ConditionParts {
  const column = columnSql(def, condition.column);
  switch (condition.op) {
    case 'is':
    case 'is_not':
      return listCondition(column, condition.values.map(quoteText), condition.op === 'is_not');
    case 'eq':
    case 'ne':
      return listCondition(column, condition.values, condition.op === 'ne');
    case 'contains':
      return fixed(`${column} LIKE ${quoteText(`%${condition.values[0] ?? ''}%`)}`);
    case 'starts_with':
      return fixed(`${column} LIKE ${quoteText(`${condition.values[0] ?? ''}%`)}`);
    case 'empty':
      return fixed(`(${column} IS NULL OR ${column} = '')`);
    case 'not_empty':
      return fixed(`(${column} IS NOT NULL AND ${column} <> '')`);
    case 'null':
      return fixed(`${column} IS NULL`);
    case 'not_null':
      return fixed(`${column} IS NOT NULL`);
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      return fixed(`${column} ${COMPARISONS[condition.op]} ${condition.values[0] ?? ''}`);
    case 'between':
      return betweenCondition(column, condition.values);
    case 'on':
    case 'before':
    case 'after':
      return dayCondition(column, condition);
    case 'last':
      return lastCondition(column, condition);
    default:
      return filterCondition(column, condition);
  }
}
