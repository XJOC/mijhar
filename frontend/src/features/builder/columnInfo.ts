import type { BuilderDef, ColumnMeasure, ColumnRef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { columnKind, type ColumnKind } from './columnKind';
import { isComputedRef } from './refs';

/** What a column is called in the pickers: the four kinds the operations follow, with JSON apart from the rest. */
export type TypeWord = 'text' | 'number' | 'date' | 'json' | 'other';

export interface ColumnInfo {
  kind: ColumnKind;
  word: TypeWord;
  computed: boolean;
}

function fromType(type: string): ColumnInfo {
  const kind = columnKind(type);
  const word: TypeWord = type.trim().toLowerCase() === 'json' ? 'json' : kind;
  return { kind, word, computed: false };
}

/** The kind of a column of the question, or null when the schema no longer has it. */
export function columnInfo(def: BuilderDef, schema: Schema, ref: ColumnRef): ColumnInfo | null {
  if (isComputedRef(ref)) {
    const computed = def.computed.find((c) => c.name === ref.computed);
    return computed === undefined ? null : { kind: computed.type, word: computed.type, computed: true };
  }
  const table = schema.tables.find((t) => t.name === ref.table);
  const column = table?.columns.find((c) => c.name === ref.name);
  return column === undefined ? null : fromType(column.type);
}

export function infoOfType(type: string): ColumnInfo {
  return fromType(type);
}

/** What a picker lists for each purpose (docs/design/builder.md, Column picker). */
export type ColumnPurpose = 'condition' | 'measure' | 'breakdown' | 'column' | 'sort';

const MEASURE_KINDS: Record<ColumnMeasure['fn'], ColumnKind[]> = {
  sum: ['number'],
  stddev: ['number'],
  avg: ['number'],
  min: ['number', 'date'],
  max: ['number', 'date'],
  distinct: ['number', 'text', 'date'],
};

export function allowsColumn(purpose: ColumnPurpose, info: ColumnInfo, fn: ColumnMeasure['fn'] = 'sum'): boolean {
  if (purpose === 'measure') {
    return MEASURE_KINDS[fn].includes(info.kind);
  }
  return purpose === 'breakdown' ? info.word !== 'json' : true;
}
