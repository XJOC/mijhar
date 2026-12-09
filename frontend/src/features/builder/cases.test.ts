import { describe, expect, it } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter } from '../../api/types';
import rawCases from './cases.json';
import { filterProblems } from './filterCheck';
import { generateSql } from './generate';
import { validateBuilderDef } from './validate';

// cases.json is shared with the Rust import tool, so its shape is the contract: a name, the definition,
// the dashboard filters it needs, and the exact SQL.
interface BuilderCase {
  name: string;
  filters?: Pick<DashboardFilter, 'name' | 'kind'>[];
  def: BuilderDef;
  sql: string;
}

const cases = rawCases as unknown as BuilderCase[];

describe('cases.json', () => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    expect(validateBuilderDef(c.def)).toEqual([]);
    expect(filterProblems(c.def, c.filters ?? [])).toEqual([]);
    expect(generateSql(c.def).sql).toBe(c.sql);
  });

  it('has unique names', () => {
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
  });

  it('writes no line break at the end and no semicolon', () => {
    for (const c of cases) {
      expect(c.sql.endsWith('\n') || c.sql.endsWith(';')).toBe(false);
    }
  });
});

describe('what cases.json covers', () => {
  const defs = cases.map((c) => c.def);
  const ops = new Set(defs.flatMap((def) => def.conditions.map((cond) => cond.op)));

  it('every condition operation', () => {
    const all = [
      'is', 'is_not', 'contains', 'starts_with', 'empty', 'not_empty', 'eq', 'ne', 'gt', 'gte', 'lt', 'lte',
      'between', 'on', 'before', 'after', 'last', 'null', 'not_null', 'filter', 'filter_range', 'filter_month',
    ];
    expect(all.filter((op) => !ops.has(op as never))).toEqual([]);
  });

  it('every bucket, function and join kind', () => {
    const buckets = new Set(defs.flatMap((def) => def.breakdowns.map((b) => b.bucket)));
    expect(['day', 'week', 'month', 'quarter', 'year', null].filter((b) => !buckets.has(b as never))).toEqual([]);
    const fns = new Set(defs.flatMap((def) => def.measures.map((m) => m.fn)));
    expect(['count', 'distinct', 'sum', 'avg', 'min', 'max'].filter((f) => !fns.has(f as never))).toEqual([]);
    const kinds = new Set(defs.flatMap((def) => def.joins.map((j) => j.kind)));
    expect([...kinds].sort()).toEqual(['inner', 'left']);
  });

  it('every last unit with and without the current one', () => {
    const lasts = defs.flatMap((def) => def.conditions).filter((cond) => cond.op === 'last');
    const seen = new Set(lasts.map((cond) => `${cond.unit}:${String(cond.current)}`));
    for (const unit of ['day', 'month', 'quarter', 'year']) {
      expect(seen).toContain(`${unit}:true`);
      expect(seen).toContain(`${unit}:false`);
    }
  });

  it('computed columns in a condition, a measure, a breakdown and the rows', () => {
    const uses = (pick: (def: BuilderDef) => unknown[]) =>
      defs.some((def) => pick(def).some((item) => JSON.stringify(item).includes('"computed"')));
    expect(uses((def) => def.conditions)).toBe(true);
    expect(uses((def) => def.measures)).toBe(true);
    expect(uses((def) => def.breakdowns)).toBe(true);
    expect(uses((def) => def.columns)).toBe(true);
  });

  it('rows with and without columns, and the contract example first', () => {
    expect(defs.some((def) => def.columns.length === 0 && def.measures.length === 0)).toBe(true);
    expect(defs.some((def) => def.columns.length > 0)).toBe(true);
    expect(cases[0]?.name).toBe('contract example');
  });
});
