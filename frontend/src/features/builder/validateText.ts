import type { IssueRule } from './issues';

/** The contract's limits (PROJECT_PLAN section 8). Breaking one is `422 invalid_input` on the server. */
export const LIMITS = {
  joins: 10,
  computed: 20,
  conditions: 30,
  measures: 20,
  breakdowns: 5,
  columns: 200,
  sort: 10,
  listValues: 100,
  nameLength: 64,
  valueLength: 500,
  exprLength: 2000,
  lastCount: 1000,
  maxLimit: 1_000_000,
  definitionBytes: 64 * 1024,
} as const;

// Text that would end or open a template block, so no saved text needs escaping.
const TEMPLATE_MARKS = ['{{', '}}', '[[', ']]'];

const NUMBER = /^-?[0-9]+(\.[0-9]+)?$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Characters, not UTF-16 units, as the server counts them. */
export function textLength(text: string): number {
  return Array.from(text).length;
}

function hasTemplateMark(text: string): boolean {
  return TEMPLATE_MARKS.some((mark) => text.includes(mark));
}

/** A table, column, `as`, computed or filter name. */
export function nameRule(name: string): IssueRule | null {
  const length = textLength(name);
  if (length < 1 || length > LIMITS.nameLength) {
    return 'bad_length';
  }
  return name.includes('`') || hasTemplateMark(name) ? 'forbidden_text' : null;
}

/** A condition value of any operation. */
export function valueRule(value: string): IssueRule | null {
  const length = textLength(value);
  if (length < 1 || length > LIMITS.valueLength) {
    return 'bad_length';
  }
  return value.includes('\\') || hasTemplateMark(value) ? 'forbidden_text' : null;
}

/** `LIKE` would read these as wildcards, and the generator does not escape them. */
export function likeValueRule(value: string): IssueRule | null {
  return value.includes('%') || value.includes('_') ? 'forbidden_text' : valueRule(value);
}

export function exprRule(expr: string): IssueRule | null {
  const length = textLength(expr);
  if (length < 1 || length > LIMITS.exprLength) {
    return 'bad_length';
  }
  const banned = hasTemplateMark(expr) || /;|--|\/\*|\bselect\b/i.test(expr);
  return banned ? 'forbidden_text' : null;
}

export function isNumberText(value: string): boolean {
  return NUMBER.test(value);
}

/** `YYYY-MM-DD` naming a day that exists, in the years 1 to 9999 as the server accepts them. */
export function isDateText(value: string): boolean {
  const match = DATE.exec(value);
  if (match === null) {
    return false;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1) {
    return false;
  }
  // `Date.UTC` reads the years 0 to 99 as 1900 to 1999, so the year is set apart from the constructor.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
