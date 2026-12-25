import type { BuilderBreakdown, BuilderDef, BuilderJoin, ColumnRef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { autoPreview } from './autoPreview';
import { columnKind } from './columnKind';
import { defaultBreakdownName, defaultMeasureName } from './defaultNames';
import { emptyDef, hasSummary, saveBreakdown, withTable } from './defOps';
import { validateBuilderDef } from './validate';

/**
 * A table's rows, which is what a question opens on: the newest first, since the oldest row is rarely the one looked
 * for. A table too large to be read by itself keeps its own order, as sorting it is work nobody asked for.
 */
export function rowsOf(table: string, schema: Schema): BuilderDef {
  const def = withTable(emptyDef(), table);
  const date = schema.tables.find((item) => item.name === table)?.columns.find((column) => columnKind(column.type) === 'date');
  return date === undefined || !autoPreview(def, schema).auto ? def : { ...def, sort: [{ by: { table, name: date.name }, dir: 'desc' }] };
}

/** Whether the rows still stand in the order they opened in, which nobody chose. */
export function inOpeningOrder(def: BuilderDef, schema: Schema): boolean {
  return def.sort.length > 0 && !hasSummary(def) && JSON.stringify(def.sort) === JSON.stringify(rowsOf(def.table, schema).sort);
}

/** One calculation, split one way, both called what the builder itself would call them. */
function asked(base: BuilderDef, amount: ColumnRef | null, split: Pick<BuilderBreakdown, 'column' | 'bucket'>): BuilderDef {
  const measure = amount === null ? { fn: 'count' as const } : { fn: 'sum' as const, column: amount };
  const as = defaultMeasureName(measure, []);
  return saveBreakdown({ ...base, measures: [{ ...measure, as }] }, null, { ...split, as: defaultBreakdownName(split, [as]) });
}

/** Up to three whole questions the tables can answer as they are: one amount by month, and counts by a named column. */
export function starters(schema: Schema): BuilderDef[] {
  const questions: BuilderDef[] = [];
  const add = (def: BuilderDef) => {
    if (!validateBuilderDef(def).length) questions.push(def);
  };
  const sums = (def: BuilderDef) => def.measures.some((measure) => measure.fn === 'sum');
  for (const table of schema.tables.slice(0, 100)) {
    const base = { ...emptyDef(), table: table.name };
    const date = table.columns.find((c) => columnKind(c.type) === 'date');
    const amount = table.columns.find((c) => !c.primary_key && columnKind(c.type) === 'number' && !/(^|_)id$/i.test(c.name) && !table.relations.some((r) => r.column === c.name));
    if (date && amount && !questions.some(sums)) {
      add(asked(base, { table: table.name, name: amount.name }, { column: { table: table.name, name: date.name }, bucket: 'month' }));
    }
    for (const relation of [undefined, ...table.relations.slice(0, 3)]) {
      const target = relation ? schema.tables.find((t) => t.name === relation.ref_table) : table;
      const dimension = target?.columns.find((c) => !c.primary_key && ['enum', 'varchar', 'char'].includes(c.type.toLowerCase()));
      if (!target || !dimension || questions.some((q) => !sums(q) && q.joins.length === Number(!!relation))) continue;
      const joins: BuilderJoin[] = relation ? [{ table: target.name, from: table.name, column: relation.column, ref_column: relation.ref_column, kind: 'left' }] : [];
      const counted = asked({ ...base, joins }, null, { column: { table: target.name, name: dimension.name }, bucket: null });
      add({ ...counted, sort: counted.measures.map(({ as }) => ({ by: { result: as }, dir: 'desc' })), limit: 10 });
    }
    if (questions.length === 3) break;
  }
  return questions;
}
