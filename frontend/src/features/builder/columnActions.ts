import type { BuilderBreakdown, BuilderDef, BuilderJoin, ColumnMeasure, ColumnRef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { columnInfo, type ColumnInfo } from './columnInfo';
import { defaultCondition } from './conditionModel';
import { defaultBreakdownName, defaultMeasureName } from './defaultNames';
import { hasSummary, saveBreakdown, saveJoin, saveMeasure, saveSort, takenResultNames } from './defOps';
import type { PanelState } from './panelState';
import { isTableColumnRef, sameRef } from './refs';
import { inOpeningOrder } from './starters';

// What a column does when a step picks it and when its head is pressed over the rows. Both read this one table, so
// the two ways never disagree.

/** The steps of the question a column can go to. */
export type Zone = 'measure' | 'breakdown' | 'condition' | 'sort';

export type ColumnAction =
  | { zone: 'measure'; fn: ColumnMeasure['fn'] }
  | { zone: 'breakdown' }
  | { zone: 'condition' }
  | { zone: 'sort' };

/** A column the person picked, with the join that must come with it when its table is only related. */
export interface PickedColumn {
  ref: ColumnRef;
  join: BuilderJoin | null;
}

/** The question changes at once, or an editor opens: a condition needs its value, and a choice already made is changed. */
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
export function columnActions(def: BuilderDef, schema: Schema, column: PickedColumn): ColumnAction[] {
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

/** Where the question already has this very choice, or -1. A condition may repeat, so it never counts. */
export function chosenAt(def: BuilderDef, column: PickedColumn, action: ColumnAction): number {
  switch (action.zone) {
    case 'measure':
      return def.measures.findIndex((m) => m.fn !== 'count' && m.fn === action.fn && sameRef(m.column, column.ref));
    case 'breakdown':
      return def.breakdowns.findIndex((b) => sameRef(b.column, column.ref));
    case 'sort':
      return def.sort.findIndex((s) => !('result' in s.by) && sameRef(s.by, column.ref));
    case 'condition':
      return -1;
  }
}

/** The editor of a choice the question already has, so picking it again changes it instead of adding a twin. */
function chosenEditor(def: BuilderDef, column: PickedColumn, action: ColumnAction): PanelState | null {
  const index = chosenAt(def, column, action);
  if (index < 0) return null;
  if (action.zone === 'measure') return { kind: 'measure', index };
  if (action.zone === 'breakdown') return { kind: 'break', index };
  const sort = def.sort[index];
  return sort === undefined ? null : { kind: 'sort', index, draft: sort };
}

/** A count reads no column, so nothing is left to pick. */
export function countRows(def: BuilderDef): ActionResult {
  const index = def.measures.findIndex((measure) => measure.fn === 'count');
  if (index >= 0) return { open: { kind: 'measure', index } };
  return { def: saveMeasure(def, null, { fn: 'count', as: defaultMeasureName({ fn: 'count' }, takenResultNames(def)) }) };
}

export function applyColumnAction(def: BuilderDef, schema: Schema, column: PickedColumn, action: ColumnAction): ActionResult {
  const editor = chosenEditor(def, column, action);
  if (editor !== null) return { open: editor };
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
