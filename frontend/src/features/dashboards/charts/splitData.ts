import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { displayedCell } from '../../../components/tableColumns';
import { comparing } from '../../../components/tableSort';
import { t } from '../../../i18n';
import { fill } from '../drill';
import { addsUp } from './addsUp';
import { isTime } from './barLayout';
import type { ChartData, Series } from './chartData';
import { formatDateLabels } from './dates';
import { columnDecimals, formatNumber, isNumericCell, toNumber } from './format';
import { PALETTE_SLOTS } from './palette';
import type { ChartProblem } from './problem';

/** What a chart split by a second column knows of it. */
export interface Split {
  column: string;
  /** What each series stands for, as the server sent it: NULL, and the folded rest, which stands for no one value. */
  cells: Cell[];
  /** How many values the chart leaves out because adding them up would say nothing. */
  left: number;
}

/** Whether the series are told apart by name. A split chart keeps its names and axes when a filter leaves it one value, or it would turn into another drawing. */
export function namesSeries({ split, series }: Pick<ChartData, 'split' | 'series'>): boolean {
  return split !== undefined || series.length > 1;
}

/** How many values a split chart draws of all it has, when it cannot add up the rest: said wherever the chart is, on paper too. */
export function leftOut({ split, series }: Pick<ChartData, 'split' | 'series'>): string | null {
  return split === undefined || split.left === 0 ? null : fill(t('chart.split_left'), { shown: formatNumber(series.length), count: formatNumber(series.length + split.left) });
}

type SplitData = Omit<ChartData, 'shown'>;

/** One value of the second column: its figure at each label. */
interface Part {
  cell: Cell;
  values: (number | null)[];
}

interface Columns {
  x: string;
  y: string;
  split: string;
}

function inOrder(cells: readonly Cell[], compare: (a: Cell, b: Cell) => number): Cell[] {
  const known = cells.filter((cell) => cell !== null).sort(compare);
  return known.length === cells.length ? known : [...known, null];
}

/** Times and numbers run from the least up, since the rows of one series break the order of another; names stay as they first came. */
function labelCells(cells: readonly Cell[]): Cell[] {
  const found = [...new Set(cells)];
  const known = found.filter((cell) => cell !== null);
  return known.every((cell) => isNumericCell(cell) || isTime(String(cell))) ? inOrder(found, comparing(known, undefined)) : found;
}

/** Each value's figures, or null when two rows share a mark and their sum would be a wrong figure. */
function readParts(cells: { x: Cell[]; y: Cell[]; split: Cell[] }, labels: readonly Cell[], adds: boolean): Part[] | null {
  const places = new Map(labels.map((cell, index) => [cell, index]));
  const parts = new Map<Cell, Part>();
  for (const [row, cell] of cells.split.entries()) {
    const part = parts.get(cell) ?? { cell, values: labels.map(() => null) };
    parts.set(cell, part);
    const value = toNumber(cells.y[row] ?? null);
    const at = places.get(cells.x[row] ?? null);
    if (value === null || at === undefined) {
      continue;
    }
    const before = part.values[at] ?? null;
    if (before !== null && !adds) {
      return null;
    }
    part.values[at] = (before ?? 0) + value;
  }
  return [...parts.values()];
}

const size = ({ values }: Part) => values.reduce<number>((sum, value) => sum + Math.abs(value ?? 0), 0);

function together(parts: readonly Part[]): (number | null)[] {
  return (parts[0]?.values ?? []).map((_, at) => {
    const known = parts.map(({ values }) => values[at] ?? null).filter((value) => value !== null);
    return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0);
  });
}

function names(cells: readonly Cell[], column: string, visual: VisualConfig): string[] {
  const setting = visual.table_columns?.find(({ name }) => name === column);
  const text = (cell: Cell) => (cell === null ? t('value.null') : typeof cell === 'boolean' ? t(cell ? 'value.true' : 'value.false') : String(cell));
  const written = formatDateLabels(cells.map(text));
  return cells.map((cell, index) => displayedCell(setting, cell) ?? written[index] ?? text(cell));
}

/**
 * One series per value of a second column. The largest are kept, and stand in their own order rather than by size, so a
 * value keeps its colour when a filter changes the figures and on a card beside. The rest are one "other" where they add
 * up; elsewhere they are left out and counted.
 */
export function splitData(result: QueryResult, { x, y, split }: Columns, visual: VisualConfig): SplitData | ChartProblem {
  const column = (name: string) => result.rows.map((row) => row[result.columns.indexOf(name)] ?? null);
  const cells = { x: column(x), y: column(y), split: column(split) };
  const adds = visual.stack !== undefined || addsUp(y);
  const labels = labelCells(cells.x);
  const parts = readParts(cells, labels, adds);
  if (parts === null) {
    return { kind: 'split_repeats' };
  }
  const ranked = [...parts].sort((a, b) => size(b) - size(a));
  const rest = ranked.slice(PALETTE_SLOTS);
  // One value left is worth its own name.
  const [single] = rest.length === 1 ? rest : [];
  const setting = visual.table_columns?.find(({ name }) => name === split);
  const kept = ranked.slice(0, PALETTE_SLOTS);
  const order = inOrder(kept.map(({ cell }) => cell), comparing(kept.map(({ cell }) => cell).filter((cell) => cell !== null), setting));
  const drawn = [...order.flatMap((cell) => kept.find((part) => part.cell === cell) ?? []), ...(single === undefined ? [] : [single])];
  const titles = names(drawn.map(({ cell }) => cell), split, visual);
  const folds = rest.length > 1 && adds;
  const lines = [...drawn.map(({ values }, index) => ({ name: titles[index] ?? '', values })), ...(folds ? [{ name: t('chart.other'), values: together(rest) }] : [])];
  const shared = { money: visual.money.includes(y), decimals: columnDecimals(cells.y) };
  return {
    labels: labels.map((cell) => (cell === null ? t('value.null') : String(cell))),
    series: lines.map((line): Series => ({ ...line, ...shared })),
    other: folds || single !== undefined,
    sliceRows: labels.map((cell) => cells.x.indexOf(cell)),
    split: { column: split, cells: [...drawn.map(({ cell }) => cell), ...(folds ? [null] : [])], left: folds || single !== undefined ? 0 : rest.length },
  };
}
