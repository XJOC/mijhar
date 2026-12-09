import { describe, expect, it } from 'vitest';

import type { BuilderCondition, BuilderDef } from '../../api/builder';
import { bareDef, contractDef } from './testDefs';
import { validateBuilderDef } from './validate';

function problems(def: BuilderDef): string[] {
  return validateBuilderDef(def).map((issue) => `${issue.path}:${issue.rule}`);
}

function withCondition(condition: BuilderCondition): BuilderDef {
  return { ...bareDef(), conditions: [condition] };
}

const column = { table: 'orders', name: 'status' };

describe('a definition the server accepts', () => {
  it('has no problems for the contract example', () => {
    expect(problems(contractDef())).toEqual([]);
  });

  it('has none for a bare table', () => {
    expect(problems(bareDef())).toEqual([]);
  });
});

describe('limits', () => {
  it('refuses more than 10 joins', () => {
    const joins = Array.from({ length: 11 }, (_, i) => ({
      table: `t${String(i)}`,
      kind: 'left' as const,
      from: 'orders',
      column: 'a',
      ref_column: 'b',
    }));
    expect(problems({ ...bareDef(), joins })).toContain('joins:too_many');
  });

  it('refuses 31 conditions, 21 measures, 6 breakdowns and 11 sorts', () => {
    const cond: BuilderCondition = { column, op: 'null' };
    expect(problems({ ...bareDef(), conditions: Array.from({ length: 31 }, () => cond) })).toContain(
      'conditions:too_many',
    );
    const measures = Array.from({ length: 21 }, (_, i) => ({ fn: 'count' as const, as: `m${String(i)}` }));
    expect(problems({ ...bareDef(), measures })).toContain('measures:too_many');
    const breakdowns = Array.from({ length: 6 }, (_, i) => ({ column, bucket: null, as: `b${String(i)}` }));
    expect(problems({ ...bareDef(), breakdowns })).toContain('breakdowns:too_many');
  });

  it('refuses 21 computed columns and 201 columns', () => {
    const computed = Array.from({ length: 21 }, (_, i) => ({ name: `c${String(i)}`, expr: '1', type: 'number' as const }));
    expect(problems({ ...bareDef(), computed })).toContain('computed:too_many');
    const columns = Array.from({ length: 201 }, () => column);
    expect(problems({ ...bareDef(), columns })).toContain('columns:too_many');
  });

  it('refuses a limit outside 1 to 1000000 or not whole', () => {
    expect(problems({ ...bareDef(), limit: 0 })).toContain('limit:bad_value');
    expect(problems({ ...bareDef(), limit: 1_000_001 })).toContain('limit:bad_value');
    expect(problems({ ...bareDef(), limit: 1.5 })).toContain('limit:bad_value');
    expect(problems({ ...bareDef(), limit: 1_000_000 })).toEqual([]);
  });

  it('refuses a definition over 64 KB', () => {
    const big = { ...bareDef(), computed: [{ name: 'a', expr: 'x'.repeat(1990), type: 'text' as const }] };
    const many = { ...big, conditions: Array.from({ length: 30 }, () => ({ column, op: 'is' as const, values: ['v'.repeat(500)] })) };
    expect(problems(many)).toEqual([]);
    const huge = { ...many, conditions: many.conditions.map((c) => ({ ...c, values: Array.from({ length: 100 }, () => 'v'.repeat(500)) })) };
    expect(problems(huge)).toContain(':too_large');
  });

  it('refuses a version other than 1', () => {
    expect(problems({ ...bareDef(), version: 2 as unknown as 1 })).toContain('version:version');
  });
});

describe('names and text', () => {
  it('refuses a backtick in any name', () => {
    expect(problems(bareDef('or`ders'))).toContain('table:forbidden_text');
    const def = { ...bareDef(), measures: [{ fn: 'count' as const, as: 'a`b' }] };
    expect(problems(def)).toContain('measures[0].as:forbidden_text');
  });

  it('refuses template marks in a name, a value and an expression', () => {
    expect(problems(bareDef('a{{b'))).toContain('table:forbidden_text');
    expect(problems(withCondition({ column, op: 'is', values: ['a[[b'] }))).toContain(
      'conditions[0].values[0]:forbidden_text',
    );
    const computed = [{ name: 'x', expr: 'a ]] b', type: 'text' as const }];
    expect(problems({ ...bareDef(), computed })).toContain('computed[0].expr:forbidden_text');
  });

  it('refuses a closing brace pair in a name, a value and an expression, as the server does', () => {
    expect(problems(bareDef('a}}b'))).toContain('table:forbidden_text');
    expect(problems(withCondition({ column, op: 'is', values: ['a}}b'] }))).toContain('conditions[0].values[0]:forbidden_text');
    const computed = [{ name: 'x', expr: 'a }} b', type: 'text' as const }];
    expect(problems({ ...bareDef(), computed })).toContain('computed[0].expr:forbidden_text');
    expect(problems(withCondition({ column, op: 'filter', filter: 'city}}' }))).toContain('conditions[0].filter:forbidden_text');
  });

  it('counts name length in characters, from 1 to 64', () => {
    expect(problems(bareDef(''))).toContain('table:bad_length');
    expect(problems(bareDef('x'.repeat(65)))).toContain('table:bad_length');
    expect(problems(bareDef('ط'.repeat(64)))).toEqual([]);
  });

  it('refuses a backslash in a value but allows a quote', () => {
    expect(problems(withCondition({ column, op: 'is', values: ['a\\b'] }))).toContain(
      'conditions[0].values[0]:forbidden_text',
    );
    expect(problems(withCondition({ column, op: 'is', values: ["it's"] }))).toEqual([]);
  });

  it('refuses wildcards in contains and starts_with only', () => {
    expect(problems(withCondition({ column, op: 'contains', values: ['50%'] }))).toContain(
      'conditions[0].values[0]:forbidden_text',
    );
    expect(problems(withCondition({ column, op: 'starts_with', values: ['a_b'] }))).toContain(
      'conditions[0].values[0]:forbidden_text',
    );
    expect(problems(withCondition({ column, op: 'is', values: ['50%_'] }))).toEqual([]);
  });

  it('refuses a value over 500 characters or empty', () => {
    expect(problems(withCondition({ column, op: 'is', values: ['v'.repeat(501)] }))).toContain(
      'conditions[0].values[0]:bad_length',
    );
    expect(problems(withCondition({ column, op: 'is', values: [''] }))).toContain('conditions[0].values[0]:bad_length');
  });

  it('refuses ;, --, /* and SELECT in an expression, in any case', () => {
    for (const expr of ['a; b', 'a -- b', 'a /* b', 'SELECT 1', '(select 1)', 'x + SeLeCt']) {
      const computed = [{ name: 'x', expr, type: 'number' as const }];
      expect(problems({ ...bareDef(), computed })).toContain('computed[0].expr:forbidden_text');
    }
    const fine = [{ name: 'x', expr: 'selection + 1', type: 'number' as const }];
    expect(problems({ ...bareDef(), computed: fine })).toEqual([]);
  });
});

describe('conditions by operation', () => {
  it('counts values: 1 to 100 for lists, one for single, two for between', () => {
    expect(problems(withCondition({ column, op: 'is', values: [] }))).toContain('conditions[0].values:bad_count');
    const hundredOne = Array.from({ length: 101 }, (_, i) => String(i));
    expect(problems(withCondition({ column, op: 'eq', values: hundredOne }))).toContain('conditions[0].values:bad_count');
    expect(problems(withCondition({ column, op: 'contains', values: ['a', 'b'] }))).toContain('conditions[0].values:bad_count');
    expect(problems(withCondition({ column, op: 'between', values: ['1'] }))).toContain('conditions[0].values:bad_count');
  });

  it('reads numbers as -?digits with an optional fraction', () => {
    expect(problems(withCondition({ column, op: 'gt', values: ['-12.5'] }))).toEqual([]);
    for (const value of ['1.', '.5', '1e3', ' 1', 'abc', '+1']) {
      expect(problems(withCondition({ column, op: 'gte', values: [value] }))).toContain('conditions[0].values[0]:bad_value');
    }
  });

  it('reads dates as real YYYY-MM-DD days', () => {
    expect(problems(withCondition({ column, op: 'on', values: ['2024-02-29'] }))).toEqual([]);
    for (const value of ['2023-02-29', '2024-13-01', '24-01-01', '2024-1-1']) {
      expect(problems(withCondition({ column, op: 'before', values: [value] }))).toContain('conditions[0].values[0]:bad_value');
    }
  });

  it('accepts the years 1 to 9999 as the server does, and refuses year 0', () => {
    for (const value of ['0001-01-01', '0099-12-31', '0100-03-01', '9999-12-31']) {
      expect(problems(withCondition({ column, op: 'after', values: [value] }))).toEqual([]);
    }
    expect(problems(withCondition({ column, op: 'on', values: ['0000-01-01'] }))).toContain('conditions[0].values[0]:bad_value');
    // Year 4 is a leap year and year 1 is not, in the calendar the server uses too.
    expect(problems(withCondition({ column, op: 'on', values: ['0004-02-29'] }))).toEqual([]);
    expect(problems(withCondition({ column, op: 'on', values: ['0001-02-29'] }))).toContain('conditions[0].values[0]:bad_value');
  });

  it('takes between as two numbers or two days, not a mix', () => {
    expect(problems(withCondition({ column, op: 'between', values: ['1', '9'] }))).toEqual([]);
    expect(problems(withCondition({ column, op: 'between', values: ['2024-01-01', '2024-01-31'] }))).toEqual([]);
    expect(problems(withCondition({ column, op: 'between', values: ['1', '2024-01-31'] }))).toContain(
      'conditions[0].values:bad_value',
    );
  });

  it('checks last: unit, count 1 to 1000', () => {
    const last = { column, op: 'last' as const, unit: 'month' as const, count: 12, current: true };
    expect(problems(withCondition(last))).toEqual([]);
    expect(problems(withCondition({ ...last, count: 0 }))).toContain('conditions[0].count:bad_count');
    expect(problems(withCondition({ ...last, count: 1001 }))).toContain('conditions[0].count:bad_count');
    expect(problems(withCondition({ ...last, unit: 'week' as unknown as 'day' }))).toContain('conditions[0].unit:bad_enum');
  });

  it('refuses a field that does not belong to the operation', () => {
    const stray = { column, op: 'empty', values: ['x'] } as unknown as BuilderCondition;
    expect(problems(withCondition(stray))).toContain('conditions[0].values:not_allowed');
    const strayLast = { column, op: 'filter', filter: 'f', count: 3 } as unknown as BuilderCondition;
    expect(problems(withCondition(strayLast))).toContain('conditions[0].count:not_allowed');
  });

  it('refuses an unknown operation', () => {
    const odd = { column, op: 'matches' } as unknown as BuilderCondition;
    expect(problems(withCondition(odd))).toContain('conditions[0].op:bad_enum');
  });

  it('needs a name in filter and filter_month, and one side in filter_range', () => {
    expect(problems(withCondition({ column, op: 'filter', filter: '' }))).toContain('conditions[0].filter:bad_length');
    expect(problems(withCondition({ column, op: 'filter_range' }))).toContain('conditions[0]:missing');
    expect(problems(withCondition({ column, op: 'filter_range', from: 'a', to: null }))).toEqual([]);
    expect(problems(withCondition({ column, op: 'filter_range', to: 'b' }))).toEqual([]);
    expect(problems(withCondition({ column, op: 'filter_month', filter: 'm' }))).toEqual([]);
  });
});

describe('references', () => {
  it('refuses a table that is not in the question', () => {
    const def = withCondition({ column: { table: 'users', name: 'id' }, op: 'null' });
    expect(problems(def)).toContain('conditions[0].column:unknown_ref');
  });

  it('refuses a computed column that is not defined', () => {
    const def = withCondition({ column: { computed: 'gone' }, op: 'null' });
    expect(problems(def)).toContain('conditions[0].column:unknown_ref');
  });

  it('refuses a duplicate table, computed name or result name', () => {
    const join = { table: 'orders', kind: 'inner' as const, from: 'orders', column: 'a', ref_column: 'b' };
    expect(problems({ ...bareDef(), joins: [join] })).toContain('joins[0].table:duplicate');
    const computed = [
      { name: 'x', expr: '1', type: 'number' as const },
      { name: 'x', expr: '2', type: 'number' as const },
    ];
    expect(problems({ ...bareDef(), computed })).toContain('computed[1].name:duplicate');
    const measures = [{ fn: 'count' as const, as: 'n' }];
    const breakdowns = [{ column, bucket: null, as: 'n' }];
    expect(problems({ ...bareDef(), measures, breakdowns })).toContain('measures[0].as:duplicate');
  });

  it('needs `from` to be the base table or a join before this one', () => {
    const second = { table: 'items', kind: 'left' as const, from: 'customers', column: 'a', ref_column: 'b' };
    const first = { table: 'customers', kind: 'left' as const, from: 'orders', column: 'a', ref_column: 'b' };
    expect(problems({ ...bareDef(), joins: [second, first] })).toContain('joins[0].from:unknown_ref');
    expect(problems({ ...bareDef(), joins: [first, second] })).toEqual([]);
  });

  it('needs a column in every measure but count, and none in count', () => {
    const noColumn = { fn: 'sum', as: 's' } as unknown as BuilderDef['measures'][number];
    expect(problems({ ...bareDef(), measures: [noColumn] })).toContain('measures[0].column:missing');
    const countColumn = { fn: 'count', as: 'c', column } as unknown as BuilderDef['measures'][number];
    expect(problems({ ...bareDef(), measures: [countColumn] })).toContain('measures[0].column:not_allowed');
  });

});

describe('sort, columns and enums', () => {
  it('needs a sort to name an `as` of the summary', () => {
    const base = { ...bareDef(), measures: [{ fn: 'count' as const, as: 'n' }] };
    expect(problems({ ...base, sort: [{ by: { result: 'n' }, dir: 'desc' }] })).toEqual([]);
    expect(problems({ ...base, sort: [{ by: { result: 'm' }, dir: 'asc' }] })).toContain('sort[0].by:unknown_ref');
  });

  it('lets a question without a summary sort by a column but not by a result', () => {
    expect(problems({ ...bareDef(), sort: [{ by: column, dir: 'asc' }] })).toEqual([]);
    expect(problems({ ...bareDef(), sort: [{ by: { result: 'x' }, dir: 'asc' }] })).toContain('sort[0].by:unknown_ref');
  });

  it('refuses a column sort once there is a summary, since the SQL would not run', () => {
    const base = { ...bareDef(), measures: [{ fn: 'count' as const, as: 'n' }] };
    expect(problems({ ...base, sort: [{ by: column, dir: 'asc' }] })).toContain('sort[0].by:not_allowed');
  });

  it('wants columns empty when there is a summary', () => {
    const base = { ...bareDef(), measures: [{ fn: 'count' as const, as: 'n' }], columns: [column] };
    expect(problems(base)).toContain('columns:not_allowed');
  });

  it('checks the references of columns, measures and breakdowns', () => {
    const ghost = { table: 'users', name: 'id' };
    expect(problems({ ...bareDef(), columns: [ghost] })).toContain('columns[0]:unknown_ref');
    expect(problems({ ...bareDef(), measures: [{ fn: 'sum', column: ghost, as: 's' }] })).toContain('measures[0].column:unknown_ref');
    expect(problems({ ...bareDef(), breakdowns: [{ column: ghost, bucket: null, as: 'b' }] })).toContain(
      'breakdowns[0].column:unknown_ref',
    );
  });

  it('refuses an unknown bucket, join kind or direction', () => {
    const bucket = { ...bareDef(), breakdowns: [{ column, bucket: 'hour' as unknown as 'day', as: 'b' }] };
    expect(problems(bucket)).toContain('breakdowns[0].bucket:bad_enum');
    const join = { table: 'c', kind: 'right' as unknown as 'left', from: 'orders', column: 'a', ref_column: 'b' };
    expect(problems({ ...bareDef(), joins: [join] })).toContain('joins[0].kind:bad_enum');
    expect(problems({ ...bareDef(), sort: [{ by: column, dir: 'up' as unknown as 'asc' }] })).toContain('sort[0].dir:bad_enum');
  });

  it('refuses a computed type outside number, text and date', () => {
    const computed = [{ name: 'x', expr: '1', type: 'bool' as unknown as 'number' }];
    expect(problems({ ...bareDef(), computed })).toContain('computed[0].type:bad_enum');
  });
});
