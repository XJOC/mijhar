import { expect, test } from 'vitest';

import { builderSql } from './builderSql';
import { joinCounts, stageQuery } from './stageQuery';
import { contractDef } from './testDefs';
import { validateBuilderDef } from './validate';

test('the sample ends at the chosen step without changing the saved query', () => {
  const def = contractDef();
  const saved = builderSql(def);
  expect(stageQuery(def, 'source').joins).toEqual([]);
  expect(stageQuery(def, 0).conditions).toEqual([]);
  expect(stageQuery(def, 'filter').measures).toEqual([]);
  expect(stageQuery(def, 'summary').sort).toEqual([]);
  for (const stage of ['source', 0, 'filter', 'summary'] as const) {
    expect(stageQuery(def, stage).limit).toBe(10);
    expect(validateBuilderDef(stageQuery(def, stage))).toEqual([]);
  }
  expect(builderSql(def)).toBe(saved);
});

test('join counts compare matching output rows and left rows even for an inner join', () => {
  const def = contractDef();
  const counts = joinCounts(def, 0);
  expect(counts.before.joins).toHaveLength(0);
  expect(builderSql(counts.all)).toContain('LEFT JOIN');
  expect(builderSql(counts.all)).toContain('IS NOT NULL');
  expect(builderSql(counts.misses)).toContain('IS NULL');
  for (const value of Object.values(counts)) expect(validateBuilderDef(value)).toEqual([]);
});

test('a right join counts and samples the added table', () => {
  const def = contractDef();
  const join = def.joins[0];
  if (!join) throw new Error('missing fixture');
  join.kind = 'right_outer';
  const counts = joinCounts(def, 0);
  expect(counts.before.table).toBe('customers');
  expect(builderSql(counts.all)).toContain('RIGHT OUTER JOIN');
  expect(builderSql(counts.misses)).toContain('WHERE `orders`.`customer_id` IS NULL');
  expect(counts.misses.columns).toEqual([{ table: 'customers', name: 'id' }]);
});
