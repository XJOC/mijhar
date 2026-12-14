import type { BuilderJoin } from '../../api/builder';
import type { Schema } from '../../api/types';

/** How a join follows the foreign keys: a key of `from` reaches the new table, the new table's key points back, or neither. */
export type JoinDirection = 'many_to_one' | 'one_to_many' | 'manual';

export function joinDirection(join: BuilderJoin, schema: Schema): JoinDirection {
  if (join.comparison && join.comparison !== 'eq') return 'manual';
  const from = schema.tables.find((t) => t.name === join.from);
  if (from?.relations.some((r) => r.column === join.column && r.ref_table === join.table && r.ref_column === join.ref_column) === true) {
    return 'many_to_one';
  }
  const other = schema.tables.find((t) => t.name === join.table);
  if (other?.relations.some((r) => r.column === join.ref_column && r.ref_table === join.from && r.ref_column === join.column) === true) {
    return 'one_to_many';
  }
  return 'manual';
}
