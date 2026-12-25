import type { Cell, QueryResult, TableColumn } from '../api/types';
import { isDateTimeCell } from '../features/dashboards/charts/dates';
import { isNumericCell } from '../features/dashboards/charts/format';
import { signLetters } from './currency';

// A DATE, or a DATETIME or TIMESTAMP, as the server sends it.
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// The longest day in words, "30 September 2026", then a time after a space.
const WRITTEN_DAY = 17;

/** The characters a stored date takes: as it is, or in words, where a time drops its seconds when they are zero. */
function dateLength(cell: string, written: boolean): number {
  if (!written) {
    return cell.length;
  }
  const time = cell.length === 10 ? 0 : cell.slice(17, 19) === '00' ? 6 : 9;
  return WRITTEN_DAY + time;
}

/** Per column of dates and date-times alone: the characters of its longest value, `written` in words or as stored. */
export function dateLengths({ columns, rows }: QueryResult, written = false): (number | undefined)[] {
  return columns.map((_, index) => {
    let longest: number | undefined;
    for (const row of rows) {
      const cell = row[index] ?? null;
      if (cell === null) {
        continue;
      }
      if (typeof cell !== 'string' || !(isDateTimeCell(cell) || DATE.test(cell))) {
        return undefined;
      }
      longest = Math.max(longest ?? 0, dateLength(cell, written));
    }
    return longest;
  });
}

// A longer identifier, such as a UUID, is cut like any other text.
const KEY_LIMIT = 20;

/** Per identifier column (`raw`): the characters of its longest value, so an identifier is read whole. */
export function keyLengths({ rows }: QueryResult, raw: readonly boolean[]): (number | undefined)[] {
  return raw.map((key, index) => (key ? rows.reduce((longest, row) => Math.max(longest, Math.min(String(row[index] ?? '').length, KEY_LIMIT)), 0) : undefined));
}

/**
 * Per column, the characters an answer's table draws for its longest value or its name, so a column of short words
 * takes less than its equal share on a phone. Digits are counted with their separators, an amount with its symbol.
 */
export function shownLengths({ columns, rows }: QueryResult, money: readonly boolean[]): number[] {
  return columns.map((name, index) => {
    const symbol = money[index] === true ? signLetters() : 0;
    let longest = name.length;
    for (const row of rows) {
      const cell = row[index] ?? null;
      const text = cell === null ? '' : String(cell);
      const whole = isNumericCell(cell) ? text.split('.', 1)[0]?.length ?? 0 : 0;
      longest = Math.max(longest, text.length + (whole === 0 ? 0 : Math.floor((whole - 1) / 3) + symbol));
    }
    return longest;
  });
}

export function tableColumns(names: string[], settings: readonly TableColumn[] = []) {
  const prefs = new Map(settings.map((item, rank) => [item.name, { ...item, rank }]));
  const all = names.map((name, index) => ({ name, index, pref: prefs.get(name) }));
  const shown = all.filter(({ pref }) => pref?.hidden !== true);
  // A changed SELECT can leave only previously hidden fields.
  return (shown.length === 0 ? all : shown).sort((a, b) => (a.pref?.rank ?? Infinity) - (b.pref?.rank ?? Infinity));
}

export function displayedCell(column: TableColumn | undefined, raw: Cell): string | undefined {
  if (column?.values === undefined || raw === null) return undefined;
  const key = String(raw);
  return Object.hasOwn(column.values, key) ? column.values[key] : undefined;
}

// The mean character of a date, words and spaces included, and a digit of an identifier, in ems of the
// table's text; then the cell's padding in spacing units.
const DATE_EM = 0.5;
const DIGIT_EM = 0.56;
const PADDING_UNITS = 7;

// The outer columns stand on a card's own padding, which can be wider than a cell's.
const EDGE = 'max(0px, var(--cell-x, 14px) - 14px)';

/** The width of a column of dates or identifiers: its longest value is short and known, so it is never cut to share alike. */
function contentWidth(ems: number): string {
  return `calc(var(--text-control) * ${String(Number(ems.toFixed(2)))} + var(--spacing) * ${String(PADDING_UNITS)} + ${EDGE})`;
}

// A header's words at their size, then the sign of its order with the cell's padding, in pixels.
const HEAD_LETTER = 7;
const HEAD_ROOM = 46;
const HEAD_MOST = 200;

/** A column of dates fits its values and its name, which would else be cut beside columns that have room to spare. */
function dateWidth(name: string, characters: number): string {
  return `max(${String(Math.min(HEAD_MOST, HEAD_ROOM + name.length * HEAD_LETTER))}px, ${contentWidth(characters * DATE_EM)})`;
}

/** An identifier column fits its values, and its written name, or its own, with the header's menu. */
function keyWidth(name: string, characters: number): string {
  const header = name.length > 3 ? Math.min(HEAD_MOST, 64 + name.length * 8) : 80;
  return `max(${String(header)}px, ${contentWidth(characters * DIGIT_EM)})`;
}

// A column's equal share, and the least and the most one takes by its values: a person's three names are read whole.
// A wide letter at the text's size of 16.5px. All in spacing units.
const SHARE_UNITS = 40;
const LEAST_UNITS = 22;
const MOST_UNITS = 48;
const LETTER_UNITS = 2.4;

/** The room of a column of words or amounts, in spacing units: what its longest value or written name takes, or the equal share where that is not known. */
function shareUnits(characters: number | undefined, pref: TableColumn | undefined): number {
  if (characters === undefined) {
    return SHARE_UNITS;
  }
  const written = [pref?.label ?? '', ...Object.values(pref?.values ?? {})].map((text) => text.length);
  return Math.min(MOST_UNITS, Math.max(LEAST_UNITS, Math.ceil(Math.max(characters, ...written) * LETTER_UNITS) + PADDING_UNITS));
}

/**
 * `dates` and `keys` hold, per column of that kind, the characters of its longest value, and `shown` those of every
 * column where a short one may take less than its share. A width the person set wins over all.
 */
export function layoutColumns(names: string[], dates: (number | undefined)[], keys: (number | undefined)[], settings?: readonly TableColumn[], shown: readonly number[] = []) {
  let fixed = 0;
  let spacing = 0;
  let count = 0;
  const contents: string[] = [];
  const columns = tableColumns(names, settings).map(({ name, index, pref }) => {
    const width = pref?.width;
    const key = keys[index];
    const date = dates[index];
    const units = date === undefined ? shareUnits(shown[index], pref) : 48;
    const own = key !== undefined ? keyWidth(pref?.label ?? name, key) : date !== undefined ? dateWidth(pref?.label ?? name, date) : undefined;
    const content = width === undefined ? own : undefined;
    if (content !== undefined) {
      contents.push(content);
    } else if (width === undefined) {
      spacing += units;
      count++;
    } else fixed += width;
    return { name, index, pref, width, content, units };
  });
  const minimum = `calc(${[`var(--spacing) * ${String(spacing)}`, `${String(fixed)}px`, ...contents].join(' + ')})`;
  return { columns, minimum, count, width: count > 0 || contents.length > 0 ? `max(100%, ${minimum})` : minimum };
}

export function columnSize(value: number) {
  return Math.max(64, Math.min(420, Math.round(value)));
}
