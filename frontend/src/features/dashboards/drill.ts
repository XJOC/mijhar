import type { Cell, DashboardFilter, FilterValues, QueryResult } from '../../api/types';

/** What one mark can do: set the dashboard filter of its column's name, and/or open the rows behind it. */
export interface MarkTarget {
  /** The card's category column the value belongs to. */
  column: string;
  value: string;
  /** The dashboard filter with the column's name, when it accepts the value. */
  filter: DashboardFilter | null;
  /** The card has a rows source and the value can be sent to the rows route. */
  rows: boolean;
}

/** The two things a click can do, in the order a menu lists them (PROJECT_PLAN 2.24). */
export type DrillAction = 'filter' | 'rows';

// The rows route's bounds on `by` (PROJECT_PLAN section 8): a longer value or name is refused there.
const MAX_ROWS_COLUMN = 64;
const MAX_ROWS_VALUE = 1000;

/** Where a click happened, and whether a finger made it. */
export interface Point {
  x: number;
  y: number;
  touch: boolean;
}

/** `{name}` placeholders of a message filled in; a value is never read as a pattern. */
export function fill(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);
}

/** Whether the rows route can take this column and value: sent as text, so only their length and the name's characters matter. */
export function canSendRows(column: string, value: string): boolean {
  const name = [...column];
  const plain = name.every((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code >= 0x20 && code !== 0x7f;
  });
  return name.length > 0 && name.length <= MAX_ROWS_COLUMN && plain && [...value].length <= MAX_ROWS_VALUE;
}

/**
 * What a mark of `column` with this value can do. The filter is the dashboard
 * filter that has the column's name, when it accepts the value; rows need the
 * card to have a rows source. NULL and blank have no filter and no rows that
 * can say them. The name is the whole mapping.
 */
export function drillTarget(
  column: string | null,
  value: Cell,
  filters: readonly DashboardFilter[],
  rows = false,
): MarkTarget | null {
  if (column === null || value === null) {
    return null;
  }
  const text = String(value);
  if (text.trim() === '') {
    return null;
  }
  const found = filters.find((one) => one.name === column);
  const filter = found !== undefined && (found.allowed_values.length === 0 || found.allowed_values.includes(text)) ? found : null;
  const canRows = rows && canSendRows(column, text);
  return filter === null && !canRows ? null : { column, value: text, filter, rows: canRows };
}

/** The actions of a mark: the filter first, the rows second. */
export function actionsOf(target: MarkTarget): DrillAction[] {
  return [...(target.filter === null ? [] : (['filter'] as const)), ...(target.rows ? (['rows'] as const) : [])];
}

/**
 * One target per row of `column`, or none at all when the card can do nothing
 * with its marks, so a card that cannot do anything does no per-row work. A
 * pie's folded slice is `folded` (the number of real rows before it): a total
 * of many values is no value.
 */
export function columnTargets(
  result: QueryResult,
  column: string | null,
  filters: readonly DashboardFilter[],
  folded?: number,
  rows = false,
): (MarkTarget | null)[] {
  const index = column === null ? -1 : result.columns.indexOf(column);
  if (index < 0 || !(rows || filters.some((filter) => filter.name === column))) {
    return [];
  }
  const targets = result.rows.map((row) => drillTarget(column, row[index] ?? null, filters, rows));
  return folded === undefined ? targets : [...targets.slice(0, folded), null];
}

/** Whether the filter holds exactly this one value: a second click then clears it. */
export function isChosen(target: MarkTarget, applied: FilterValues): boolean {
  if (target.filter === null) {
    return false;
  }
  const list = applied[target.filter.name] ?? [];
  return list.length === 1 && list[0] === target.value;
}

/** Whether the value is among the filter's values: the mark stays lit even beside others. */
export function isLit(target: MarkTarget, applied: FilterValues): boolean {
  return target.filter !== null && (applied[target.filter.name] ?? []).includes(target.value);
}

/** The values after a click: the mark's value replaces the filter's, or clears it when it was the only one. */
export function valuesAfterClick(target: MarkTarget, applied: FilterValues): FilterValues {
  if (target.filter === null) {
    return applied;
  }
  return { ...applied, [target.filter.name]: isChosen(target, applied) ? [] : [target.value] };
}

function numberField(event: Event, key: 'clientX' | 'clientY' | 'detail'): number | null {
  const value: unknown = Reflect.get(event, key);
  return typeof value === 'number' ? value : null;
}

/**
 * Where a click was and whether it was a touch. A keyboard click (no pointer
 * position) lands at the middle of `anchor`. Browsers that send a plain mouse
 * event for a tap are told apart by the screen's pointer.
 */
export function pointOf(event: Event | null, anchor: Element | null): Point {
  const keyboard = event !== null && (event.type === 'keydown' || (numberField(event, 'detail') === 0 && numberField(event, 'clientX') === 0));
  const box = anchor?.getBoundingClientRect();
  const x = event === null || keyboard ? null : numberField(event, 'clientX');
  const y = event === null || keyboard ? null : numberField(event, 'clientY');
  const kind: unknown = event === null ? undefined : Reflect.get(event, 'pointerType');
  const coarse = kind === undefined && !keyboard && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return {
    x: x ?? (box === undefined ? 0 : box.left + box.width / 2),
    y: y ?? (box === undefined ? 0 : box.top + box.height / 2),
    touch: kind === 'touch' || coarse,
  };
}

/** The index a key moves to inside a row of `count` marks, or null when the key moves nothing. */
export function stepIndex(key: string, current: number, count: number, axis: 'x' | 'y'): number | null {
  const forward = axis === 'x' ? 'ArrowRight' : 'ArrowDown';
  const back = axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
  if (count === 0) {
    return null;
  }
  switch (key) {
    case forward:
      return Math.min(current + 1, count - 1);
    case back:
      return Math.max(current - 1, 0);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

const MARK = '[data-mark]';

function cellOf(row: Element | null, column: number | undefined): HTMLElement | null {
  const found = column === undefined ? null : row?.querySelectorAll('td')[column]?.querySelector(MARK);
  return found instanceof HTMLElement ? found : null;
}

/** The mark in the same column of the nearest row up or down that has one: rows scroll out of a table's window. */
function markInColumn(from: HTMLElement, step: 'nextElementSibling' | 'previousElementSibling'): HTMLElement | null {
  const column = from.closest('td')?.cellIndex;
  for (let row = from.closest('tr')?.[step] ?? null; row !== null; row = row[step]) {
    const found = cellOf(row, column);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

/** The neighbouring mark of a table cell's button, by the arrow keys; a row's end stops. */
export function tableStep(key: string, from: HTMLElement): HTMLElement | null {
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    return markInColumn(from, key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling');
  }
  const row = from.closest('tr');
  const marks = row === null ? [] : [...row.querySelectorAll<HTMLElement>(MARK)];
  const rtl = row !== null && getComputedStyle(row).direction === 'rtl';
  const delta = (key === 'ArrowRight') !== rtl ? 1 : -1;
  return key === 'ArrowRight' || key === 'ArrowLeft' ? (marks[marks.indexOf(from) + delta] ?? null) : null;
}

/** Arrow, Home and End keys over the marks inside `root`: they move focus, and the key is taken only when it did. */
export function moveMarkFocus(event: { key: string; target: EventTarget; currentTarget: HTMLElement; preventDefault: () => void }, axis: 'x' | 'y' | 'grid'): void {
  const marks = [...event.currentTarget.querySelectorAll<HTMLElement>(MARK)];
  const at = marks.findIndex((mark) => mark === event.target);
  if (at < 0) {
    return;
  }
  const from = marks[at];
  const next =
    axis === 'grid' ? (from === undefined ? null : tableStep(event.key, from)) : marks[stepIndex(event.key, at, marks.length, axis) ?? -1];
  if (next !== undefined && next !== null) {
    event.preventDefault();
    next.focus();
  }
}
