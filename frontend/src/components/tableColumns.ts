import type { Cell, QueryResult, TableColumn } from '../api/types';
import { isDateTimeCell } from '../features/dashboards/charts/format';

// A DATE, or a DATETIME or TIMESTAMP, as the server sends it.
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Per column of dates and date-times alone: the characters of its longest value. */
export function dateLengths({ columns, rows }: QueryResult): (number | undefined)[] {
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
      longest = Math.max(longest ?? 0, cell.length);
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

// A digit of the table's face in ems of its text, and the cell's padding in spacing units.
const DIGIT_EM = 0.5;
const PADDING_UNITS = 7;

/** A date or date-time column's width: its longest value is short and known, so it is never cut to share alike. */
function contentWidth(characters: number): string {
  return `calc(var(--text-control) * ${String(characters * DIGIT_EM)} + var(--spacing) * ${String(PADDING_UNITS)})`;
}

/** `dates` holds, per column of dates, the characters of its longest value. A width the person set wins over both. */
export function layoutColumns(names: string[], dates: (number | undefined)[], keys: boolean[], settings?: readonly TableColumn[]) {
  let fixed = 0;
  let spacing = 0;
  let count = 0;
  const contents: string[] = [];
  const columns = tableColumns(names, settings).map(({ name, index, pref }) => {
    const width = pref?.width ?? (keys[index] === true ? (name.length > 3 ? Math.min(200, 64 + name.length * 8) : 80) : undefined);
    const characters = dates[index];
    const units = characters === undefined ? 40 : 48;
    const content = width === undefined && characters !== undefined ? contentWidth(characters) : undefined;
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
