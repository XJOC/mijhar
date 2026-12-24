import type { Cell, QueryResult, TableColumn, VisualConfig } from '../../../api/types';
import { displayedCell } from '../../../components/tableColumns';
import { MAX_COLUMNS, MAX_ROWS } from './pivot';
import { computePivotLevels, type PivotLevelRow, type PivotMember } from './pivotLevels';
import { pivotValue } from './pivotTotals';

// The footer and the all-channels column each add one scope to the visible limits.
const MAX_INTERSECTIONS = (MAX_ROWS + 1) * (MAX_COLUMNS + 1);
const SHAPE = { ok: false, problem: 'shape' } as const;

function validName(name: string): boolean {
  return typeof name === 'string' && name.length > 0 && name.trim() === name && [...name].length <= 64 && !/\p{Cc}/u.test(name);
}

function sourceColumns(columns: string[], visual: VisualConfig, metric: string) {
  const { x, col_col: column, y, pivot_levels: config } = visual;
  if (!x || !column || y.length !== 1 || visual.click !== 'off' || !config || visual.board_link || visual.period) return null;
  const { children, measures } = config;
  if (!Array.isArray(children) || children.length < 1 || children.length > 2) return null;
  if (!Array.isArray(measures) || measures.length < 1 || measures.length > 4) return null;
  if (measures.some(m => !['count', 'sum', 'avg', 'distinct'].includes(m?.fn))) return null;

  const measure = measures.find(m => m.as === metric);
  if (!measure || !measures.some(m => m.as === y[0])) return null;
  if (visual.money.some(name => !measures.some(m => m.as === name && (m.fn === 'sum' || m.fn === 'avg')))) return null;

  const levels = [x, ...children];
  const names = ['__level', '__all', ...levels, column, ...measures.map(m => m.as)];
  if (columns.length !== names.length || names.some((name, i) => !validName(name) || columns[i] !== name)) return null;
  if (new Set(names.map(name => name.toLowerCase())).size !== names.length) return null;

  const settings = (name: string) => visual.table_columns?.find(c => c.name === name);
  return {
    levels: levels.map(name => settings(name)?.label || name),
    column: settings(column)?.label || column,
    dimensions: [...levels, column].map(settings),
    measure, measures, selected: names.indexOf(metric),
  };
}

function member(raw: Cell | undefined, column: TableColumn | undefined): PivotMember | undefined {
  if (raw === null) return { id: null, label: null };
  if (typeof raw !== 'string' && typeof raw !== 'boolean' && !(typeof raw === 'number' && Number.isFinite(raw))) return;
  const id = String(raw);
  return { id, label: displayedCell(column, raw) ?? id };
}

function validCount(cell: Cell | undefined): boolean {
  if (typeof cell === 'number') return Number.isSafeInteger(cell) && cell >= 0;
  return typeof cell === 'string' && /^(0|[1-9]\d{0,19})$/.test(cell) && BigInt(cell) < (1n << 64n);
}

function intersection(row: Cell[], source: NonNullable<ReturnType<typeof sourceColumns>>): PivotLevelRow | undefined {
  const { dimensions, selected, measures } = source;
  const [level, all] = row;
  const depth = dimensions.length - 1;
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > depth) return;
  if (all !== 0 && all !== 1) return;
  const path: PivotMember[] = [];
  for (let i = 0; i < depth; i++) {
    const raw = row[i + 2];
    // Inside the path NULL is a member. Outside it, only NULL padding is valid.
    if (i >= level) {
      if (raw !== null) return;
      continue;
    }
    const item = member(raw, dimensions[i]);
    if (!item) return;
    path.push(item);
  }

  const channelIndex = 2 + depth;
  const raw = row[channelIndex];
  if (all === 1 && raw !== null) return;
  const channel = all === 1 ? 'all' : member(raw, dimensions[depth]);
  const value = row[selected];
  if (!channel || value === undefined) return;
  // The tree parses the active decimal. Counts and the other measures must be safe to switch to, too.
  for (const [offset, { fn }] of measures.entries()) {
    const index = channelIndex + 1 + offset;
    const cell = row[index];
    if (fn === 'count' || fn === 'distinct') {
      if (!validCount(cell)) return;
    } else if (index !== selected && cell !== null && !pivotValue(cell)) return;
  }
  return { level, path, channel, value };
}

export function computePivotSource(result: QueryResult, visual: VisualConfig, metric = visual.y[0]) {
  if (result.truncated) return { ok: false, problem: 'truncated' } as const;
  if (result.rows.length > MAX_INTERSECTIONS) return { ok: false, problem: 'rows' } as const;
  if (!metric) return SHAPE;
  const source = sourceColumns(result.columns, visual, metric);
  if (!source) return SHAPE;

  const rows: PivotLevelRow[] = [];
  for (const record of result.rows) {
    if (!Array.isArray(record) || record.length !== result.columns.length) return SHAPE;
    const row = intersection(record, source);
    if (!row) return SHAPE;
    rows.push(row);
  }
  const computed = computePivotLevels({ metric, truncated: result.truncated, rows });
  if (!computed.ok) return computed;
  const { levels, column, measure, measures } = source;
  const money = visual.money.includes(metric);
  return { ...computed, levels, column, measure, measures, money };
}
