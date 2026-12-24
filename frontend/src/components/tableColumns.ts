import type { Cell, QueryResult, TableColumn } from '../api/types';
import { isDateTimeCell } from '../features/dashboards/charts/format';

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

/** An identifier column fits its values, and its name with the header's menu. */
function keyWidth(name: string, characters: number): string {
  const header = name.length > 3 ? Math.min(200, 64 + name.length * 8) : 80;
  return `max(${String(header)}px, ${contentWidth(characters * DIGIT_EM)})`;
}

/** `dates` and `keys` hold, per column of that kind, the characters of its longest value. A width the person set wins over both. */
export function layoutColumns(names: string[], dates: (number | undefined)[], keys: (number | undefined)[], settings?: readonly TableColumn[]) {
  let fixed = 0;
  let spacing = 0;
  let count = 0;
  const contents: string[] = [];
  const columns = tableColumns(names, settings).map(({ name, index, pref }) => {
    const width = pref?.width;
    const key = keys[index];
    const date = dates[index];
    const units = date === undefined ? 40 : 48;
    const own = key !== undefined ? keyWidth(name, key) : date !== undefined ? contentWidth(date * DATE_EM) : undefined;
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
