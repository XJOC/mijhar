import type { BuilderCondition } from '../../api/builder';
import type { Report } from './issues';
import {
  LIMITS,
  isDateText,
  isNumberText,
  likeValueRule,
  nameRule,
  valueRule,
} from './validateText';

const BASE_KEYS = ['column', 'op'];

// The fields each operation owns. A field outside the list is refused, like the server's `deny_unknown_fields`.
const OWN_KEYS: Record<BuilderCondition['op'], string[]> = {
  is: ['values'],
  is_not: ['values'],
  eq: ['values'],
  ne: ['values'],
  contains: ['values'],
  starts_with: ['values'],
  gt: ['values'],
  gte: ['values'],
  lt: ['values'],
  lte: ['values'],
  on: ['values'],
  before: ['values'],
  after: ['values'],
  between: ['values'],
  empty: [],
  not_empty: [],
  null: [],
  not_null: [],
  last: ['unit', 'count', 'current'],
  filter: ['filter'],
  filter_range: ['from', 'to'],
  filter_month: ['filter'],
};

const LAST_UNITS = ['day', 'month', 'quarter', 'year'];

type Kind = 'text' | 'number' | 'date';

/** What each value of a list or single-value operation must look like. */
function valueKind(op: BuilderCondition['op']): Kind | null {
  switch (op) {
    case 'eq':
    case 'ne':
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      return 'number';
    case 'on':
    case 'before':
    case 'after':
      return 'date';
    case 'is':
    case 'is_not':
      return 'text';
    default:
      return null;
  }
}

function kindRule(kind: Kind, value: string): 'bad_value' | null {
  if (kind === 'number') {
    return isNumberText(value) ? null : 'bad_value';
  }
  return kind === 'date' && !isDateText(value) ? 'bad_value' : null;
}

/** `between` takes two numbers or two days, never one of each. */
function betweenValues(values: string[], path: string, report: Report): void {
  const allNumbers = values.every(isNumberText);
  const allDates = values.every(isDateText);
  if (!allNumbers && !allDates) {
    report(path, 'bad_value');
  }
}

function checkValues(condition: BuilderCondition, path: string, report: Report): void {
  if (!('values' in condition)) {
    return;
  }
  const { op, values } = condition;
  const exact = op === 'between' ? 2 : op === 'is' || op === 'is_not' || op === 'eq' || op === 'ne' ? null : 1;
  const bad = exact === null ? values.length < 1 || values.length > LIMITS.listValues : values.length !== exact;
  report(`${path}.values`, bad ? 'bad_count' : null);
  const kind = valueKind(op);
  values.forEach((value, index) => {
    const at = `${path}.values[${String(index)}]`;
    const base = op === 'contains' || op === 'starts_with' ? likeValueRule(value) : valueRule(value);
    report(at, base ?? (kind === null ? null : kindRule(kind, value)));
  });
  if (op === 'between' && values.length === 2) {
    betweenValues(values, `${path}.values`, report);
  }
}

function checkLast(condition: BuilderCondition, path: string, report: Report): void {
  if (condition.op !== 'last') {
    return;
  }
  report(`${path}.unit`, LAST_UNITS.includes(condition.unit) ? null : 'bad_enum');
  const { count } = condition;
  const countOk = Number.isInteger(count) && count >= 1 && count <= LIMITS.lastCount;
  report(`${path}.count`, countOk ? null : 'bad_count');
  report(`${path}.current`, typeof condition.current === 'boolean' ? null : 'bad_value');
}

function checkFilterNames(condition: BuilderCondition, path: string, report: Report): void {
  if (condition.op === 'filter' || condition.op === 'filter_month') {
    report(`${path}.filter`, nameRule(condition.filter));
  }
  if (condition.op !== 'filter_range') {
    return;
  }
  const names = [condition.from, condition.to].filter((name) => name !== undefined && name !== null);
  report(path, names.length === 0 ? 'missing' : null);
  for (const [key, name] of [['from', condition.from], ['to', condition.to]] as const) {
    if (name !== undefined && name !== null) {
      report(`${path}.${key}`, nameRule(name));
    }
  }
}

/** Every rule of one condition except the references to its column, which `validate.ts` owns. */
export function checkCondition(condition: BuilderCondition, path: string, report: Report): void {
  const own = OWN_KEYS[condition.op] as string[] | undefined;
  if (own === undefined) {
    report(`${path}.op`, 'bad_enum');
    return;
  }
  const allowed = [...BASE_KEYS, ...own];
  for (const [key, value] of Object.entries(condition)) {
    // An optional date range side may be present as null, which Rust reads as absent.
    const nullRangeSide = (key === 'from' || key === 'to') && value === null;
    report(`${path}.${key}`, allowed.includes(key) || nullRangeSide ? null : 'not_allowed');
  }
  checkValues(condition, path, report);
  checkLast(condition, path, report);
  checkFilterNames(condition, path, report);
}
