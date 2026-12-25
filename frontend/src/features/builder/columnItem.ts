import type { BuilderDef, ColumnRef } from '../../api/builder';
import type { Schema } from '../../api/types';
import type { PickedColumn } from './columnActions';
import { columnInfo, type ColumnInfo } from './columnInfo';
import { columnLabel, type LabelIndex } from './labels';
import { isComputedRef } from './refs';

/** A column of the question as its menu names it. */
export interface ColumnItem {
  column: PickedColumn;
  name: string;
  /** The admin's name, when there is one. */
  label: string | null;
  info: ColumnInfo;
}

/** The column behind a reference, or null when the database no longer has it. */
export function columnItem(def: BuilderDef, schema: Schema, labels: LabelIndex, ref: ColumnRef): ColumnItem | null {
  const info = columnInfo(def, schema, ref);
  if (info === null) return null;
  const column = { ref, join: null };
  return isComputedRef(ref)
    ? { column, name: ref.computed, label: null, info }
    : { column, name: ref.name, label: columnLabel(labels, ref.table, ref.name), info };
}
