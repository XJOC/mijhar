import type { BuilderDef, BuilderJoin } from '../../api/builder';
import type { Schema } from '../../api/types';
import { questionTables } from './validateRefs';

export interface JoinSuggestion {
  /** `many_to_one`: a key of a table in the question reaches the new one. `one_to_many`: a key of the new one points back. */
  direction: 'many_to_one' | 'one_to_many';
  /** Ready to add, as a left join, which keeps every row of the question. */
  join: BuilderJoin;
}

/**
 * The foreign keys that lead from the tables of the question to a table not in it, in both directions,
 * each new table once. A composite key gives its first column only: the definition joins on one column.
 */
export function suggestJoins(def: BuilderDef, schema: Schema): JoinSuggestion[] {
  const inQuestion = questionTables(def);
  const offered = new Set<string>();
  const suggestions: JoinSuggestion[] = [];
  const offer = (direction: JoinSuggestion['direction'], join: BuilderJoin): void => {
    if (!inQuestion.includes(join.table) && !offered.has(join.table)) {
      offered.add(join.table);
      suggestions.push({ direction, join });
    }
  };
  for (const name of inQuestion) {
    const table = schema.tables.find((t) => t.name === name);
    for (const relation of table?.relations ?? []) {
      offer('many_to_one', { table: relation.ref_table, kind: 'left', from: name, column: relation.column, ref_column: relation.ref_column });
    }
  }
  for (const name of inQuestion) {
    for (const other of schema.tables) {
      for (const relation of other.relations.filter((r) => r.ref_table === name)) {
        offer('one_to_many', { table: other.name, kind: 'left', from: name, column: relation.ref_column, ref_column: relation.column });
      }
    }
  }
  return suggestions;
}
