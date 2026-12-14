import type { BuilderDef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { columnKind } from './columnKind';
import { emptyDef, saveBreakdown } from './defOps';
import { validateBuilderDef } from './validate';

export function starters(schema: Schema) {
  const questions: { def: BuilderDef; field: string; source: string; sum: boolean }[] = [];
  const add = (def: BuilderDef, source: string, field: string, sum = false) => {
    if (!validateBuilderDef(def).length) questions.push({ def, field, source, sum });
  };
  for (const table of schema.tables.slice(0, 100)) {
    const base = { ...emptyDef(), table: table.name };
    const date = table.columns.find((c) => columnKind(c.type) === 'date');
    const amount = table.columns.find((c) => !c.primary_key && columnKind(c.type) === 'number' && !/(^|_)id$/i.test(c.name) && !table.relations.some((r) => r.column === c.name));
    if (date && amount && !questions.some((q) => q.sum)) {
      const monthly = saveBreakdown(base, null, { column: { table: table.name, name: date.name }, as: 'month', bucket: 'month' });
      monthly.measures = [{ fn: 'sum', column: { table: table.name, name: amount.name }, as: 'total' }];
      add(monthly, table.name, amount.name, true);
    }
    for (const relation of [undefined, ...table.relations.slice(0, 3)]) {
      const target = relation ? schema.tables.find((t) => t.name === relation.ref_table) : table;
      const dimension = target?.columns.find((c) => !c.primary_key && ['enum', 'varchar', 'char'].includes(c.type.toLowerCase()));
      if (!target || !dimension || questions.some((q) => !q.sum && q.def.joins.length === Number(!!relation))) continue;
      const def: BuilderDef = { ...base, measures: [{ fn: 'count', as: 'row_count' }],
        breakdowns: [{ column: { table: target.name, name: dimension.name }, bucket: null, as: 'category' }],
        sort: [{ by: { result: 'row_count' }, dir: 'desc' }], limit: 10 };
      if (relation) def.joins = [{ table: target.name, from: table.name, column: relation.column, ref_column: relation.ref_column, kind: 'left' }];
      add(def, target.name, dimension.name);
    }
    if (questions.length === 3) break;
  }
  return questions;
}
