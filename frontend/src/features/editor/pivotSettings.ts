import type { BuilderDef } from '../../api/builder';
import type { PivotLevels, VisualConfig } from '../../api/types';
import { validateBuilderDef } from '../builder/validate';

function directSummary(def: BuilderDef): boolean {
  if (def.source || def.joins.length || def.computed.length || def.sort.length || def.limit !== null ||
      def.running || def.bin_width !== undefined || def.table.trim() === '') return false;
  if (def.breakdowns.length < 3 || def.breakdowns.length > 4 || def.measures.length < 1 || def.measures.length > 4) return false;
  if (def.breakdowns.some((b) => b.bucket !== null) || validateBuilderDef(def).length) return false;

  const names = new Set(['__level', '__all']);
  for (const { as } of [...def.breakdowns, ...def.measures]) {
    const key = as.toLowerCase();
    if (as.trim() !== as || /\p{Cc}/u.test(as) || names.has(key)) return false;
    names.add(key);
  }
  return true;
}

/** An identifier used for distinct counts must never double as a dimension or an amount. */
function pivotMeasures(def: BuilderDef) {
  const exposed = new Set<string>();
  const identifiers: string[] = [];
  const measures: PivotLevels['measures'] = [];
  for (const { column } of def.breakdowns) {
    if (!('name' in column)) return null;
    exposed.add(column.name.toLowerCase());
  }
  for (const m of def.measures) {
    if (m.fn !== 'count') {
      if (!('name' in m.column)) return null;
      const name = m.column.name.toLowerCase();
      if (m.fn === 'distinct') identifiers.push(name);
      else if (m.fn === 'sum' || m.fn === 'avg') exposed.add(name);
      else return null;
    }
    measures.push({ as: m.as, fn: m.fn });
  }
  return identifiers.some((name) => exposed.has(name)) ? null : measures;
}

export function pivotAmounts(levels: PivotLevels): string[] {
  return levels.measures.filter((m) => m.fn === 'sum' || m.fn === 'avg').map((m) => m.as);
}

function sameLevels(saved: PivotLevels, next: PivotLevels): boolean {
  return saved.children.length === next.children.length && saved.children.every((name, i) => name === next.children[i]) &&
    saved.measures.length === next.measures.length &&
    saved.measures.every((m, i) => m.as === next.measures[i]?.as && m.fn === next.measures[i]?.fn);
}

/** A change to the builder proposes a new layout. Only the author's explicit choice commits it. */
export function pivotSettings(builder: BuilderDef | null | undefined, visual: VisualConfig) {
  if (!builder || !directSummary(builder)) return null;
  const measures = pivotMeasures(builder);
  const first = measures?.[0];
  const names = builder.breakdowns.map((b) => b.as);
  const x = names[0];
  const col_col = names.at(-1);
  if (!measures || !first || !x || !col_col) return null;

  const pivot_levels = { children: names.slice(1, -1), measures };
  const selected = measures.find((m) => m.as === visual.y[0]) ?? first;
  const money = pivotAmounts(pivot_levels).filter((name) => visual.money.includes(name));
  const next = { ...visual, x, col_col, pivot_levels, y: [selected.as], money, click: 'off' as const };
  delete next.board_link;
  delete next.period;

  const matches = visual.pivot_levels !== undefined && sameLevels(visual.pivot_levels, pivot_levels) &&
    visual.x === x && visual.col_col === col_col && visual.y.length === 1 && visual.y[0] === selected.as &&
    visual.money.length === money.length && visual.click === 'off' && !visual.board_link && !visual.period;
  return { next, matches };
}

export function flatPivot(visual: VisualConfig): VisualConfig {
  const next = { ...visual };
  delete next.pivot_levels;
  return next;
}
