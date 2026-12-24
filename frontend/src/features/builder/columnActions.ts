import type { BuilderBreakdown, BuilderDef, BuilderJoin, ColumnMeasure, ColumnRef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { columnInfo, type ColumnInfo } from './columnInfo';
import { defaultCondition } from './conditionModel';
import { defaultBreakdownName, defaultMeasureName } from './defaultNames';
import { hasSummary, saveBreakdown, saveJoin, saveMeasure, saveSort, takenResultNames } from './defOps';
import type { PanelState } from './panelState';
import { isTableColumnRef, sameRef } from './refs';
import { inOpeningOrder } from './starters';

// What a column does when it is pressed in the column shelf or dropped on a row. Both read this one table, so a
// press and a drop never disagree.

/** The rows of the question a column can land on. */
export type Zone = 'measure' | 'breakdown' | 'condition' | 'sort';

export type ColumnAction =
  | { zone: 'measure'; fn: ColumnMeasure['fn'] }
  | { zone: 'breakdown' }
  | { zone: 'condition' }
  | { zone: 'sort' };

/** A column with the join that has to come with it when its table is only related. */
export interface ShelfColumn {
  ref: ColumnRef;
  join: BuilderJoin | null;
}

/** The question changes at once, or an editor asks for what is missing: a condition needs its value. */
export type ActionResult = { def: BuilderDef } | { open: PanelState };

function withJoin(def: BuilderDef, join: BuilderJoin | null): BuilderDef {
  return join === null ? def : saveJoin(def, null, join);
}

/** A key counts things and never adds up: the primary key, a column with a foreign key, or a name ending in `_id`. */
export function isKey(schema: Schema, ref: ColumnRef): boolean {
  if (!isTableColumnRef(ref)) {
    return false;
  }
  const table = schema.tables.find((item) => item.name === ref.table);
  const column = table?.columns.find((item) => item.name === ref.name);
  return column?.primary_key === true || /(^|_)id$/i.test(ref.name) || table?.relations.some((relation) => relation.column === ref.name) === true;
}

function measuresFor(info: ColumnInfo, key: boolean): ColumnMeasure['fn'][] {
  if (info.kind === 'number' && !key) {
    return ['sum', 'avg', 'max', 'min', 'distinct'];
  }
  if (info.kind === 'date') {
    return ['max', 'min', 'distinct'];
  }
  return info.kind === 'other' ? [] : ['distinct'];
}

/** Everything the column offers, in the order the menu lists it. */
export function columnActions(def: BuilderDef, schema: Schema, column: ShelfColumn): ColumnAction[] {
  const info = columnInfo(withJoin(def, column.join), schema, column.ref);
  if (info === null) {
    return [];
  }
  const measures = measuresFor(info, isKey(schema, column.ref)).map((fn): ColumnAction => ({ zone: 'measure', fn }));
  const split: ColumnAction[] = info.word === 'json' || info.kind === 'other' ? [] : [{ zone: 'breakdown' }];
  // A summary sorts by its own results, so a plain column sorts rows only.
  const sort: ColumnAction[] = hasSummary(def) ? [] : [{ zone: 'sort' }];
  return [...measures, ...split, { zone: 'condition' }, ...sort];
}

/** What dropping the column on a row does: the first action it offers there, or null when it has none. */
export function dropAction(def: BuilderDef, schema: Schema, column: ShelfColumn, zone: Zone): ColumnAction | null {
  return columnActions(def, schema, column).find((action) => action.zone === zone) ?? null;
}

/** Whether the question already uses the column in a row, so the shelf can mark it. */
export function zonesOf(def: BuilderDef, ref: ColumnRef): Zone[] {
  const zones: Zone[] = [];
  if (def.measures.some((measure) => measure.fn !== 'count' && sameRef(measure.column, ref))) zones.push('measure');
  if (def.breakdowns.some((breakdown) => sameRef(breakdown.column, ref))) zones.push('breakdown');
  if (def.conditions.some((condition) => sameRef(condition.column, ref))) zones.push('condition');
  if (def.sort.some((sort) => !('result' in sort.by) && sameRef(sort.by, ref))) zones.push('sort');
  return zones;
}

export function applyColumnAction(def: BuilderDef, schema: Schema, column: ShelfColumn, action: ColumnAction): ActionResult {
  const { ref, join } = column;
  const joined = withJoin(def, join);
  const kind = columnInfo(joined, schema, ref)?.kind ?? 'other';
  const taken = takenResultNames(def);
  switch (action.zone) {
    case 'measure': {
      const base = { fn: action.fn, column: ref };
      return { def: saveMeasure(joined, null, { ...base, as: defaultMeasureName(base, taken) }) };
    }
    case 'breakdown': {
      const base: Pick<BuilderBreakdown, 'column' | 'bucket'> = { column: ref, bucket: kind === 'date' ? 'month' : null };
      return { def: saveBreakdown(joined, null, { ...base, as: defaultBreakdownName(base, taken) }) };
    }
    case 'condition':
      return { open: { kind: 'cond', index: null, draft: defaultCondition(ref, kind), join } };
    case 'sort':
      // The first order anyone asks for takes the place of the one the rows opened in, or it would only settle ties.
      return { def: saveSort(inOpeningOrder(def, schema) ? { ...joined, sort: [] } : joined, null, { by: ref, dir: 'desc' }) };
  }
}
