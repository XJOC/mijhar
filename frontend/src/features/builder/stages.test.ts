import { expect, test } from 'vitest';

import { removeCondition, saveComputed, saveCondition, withAlternatives } from './defOps';
import { findMissing } from './missing';
import { depth, nextStage, savedSource, stageSchema } from './stages';
import { bareDef, contractDef } from './testDefs';
import { shopSchema } from './testSchema';

test('the next stage can filter and reaggregate projected fields without changing the source', () => {
  const source = contractDef();
  const schema = shopSchema();
  const next = nextStage(source, schema);
  if (!next) throw new Error('no stage');
  expect(next.source).toBe(source);
  expect(next.limit).toBeNull();
  expect(depth(next)).toBe(2);
  const fields = stageSchema(next, schema).tables[0]?.columns;
  expect(fields?.map((c) => c.name)).toEqual(['month', 'revenue', 'orders_count']);
  expect(fields?.map((c) => c.type)).toEqual(['date', 'decimal', 'decimal']);
  expect(findMissing(next, stageSchema(next, schema), [])).toContainEqual(expect.objectContaining({ what: 'filter' }));
});

test('a saved question is copied only when editable, independent and from the same database', () => {
  const schema = shopSchema();
  const question = { can_build: true, builder: bareDef(), project_id: 1 };
  expect(savedSource(question, 1, schema)?.source).toEqual(question.builder);
  expect(savedSource(question, 2, schema)).toBeNull();
  expect(savedSource({ ...question, can_build: false }, 1, schema)).toBeNull();
  expect(savedSource({ ...question, builder: null }, 1, schema)).toBeNull();
  expect(savedSource({ ...question, builder: contractDef() }, 1, schema)).toBeNull();
});

test('depth stays bounded, real tables are available, and alias collisions are avoided', () => {
  const schema = shopSchema();
  schema.tables.push({ name: 'step_1', columns: [], relations: [], approx_rows: null });
  let current = bareDef();
  for (let i = 0; i < 4; i++) {
    const next = nextStage(current, schema);
    if (!next) throw new Error('no stage');
    expect(next.table).not.toBe('step_1');
    expect(stageSchema(next, schema).tables).toHaveLength(schema.tables.length + 1);
    current = next;
  }
  expect(nextStage(current, schema)).toBeNull();
});

test('OR follows fixed conditions through additions and removal without absorbing a dashboard filter', () => {
  const def = withAlternatives(contractDef(), true);
  expect(def.any_of).toBe(2);
  const extra = saveCondition(def, null, { column: { table: 'orders', name: 'total' }, op: 'gt', values: ['100'] });
  expect(extra.any_of).toBe(3);
  expect(removeCondition(def, 0).any_of).toBeUndefined();
  expect(withAlternatives(extra, false).any_of).toBeUndefined();
});

test('renaming a computed field keeps its references to results, rows and sorting valid', () => {
  const def = contractDef();
  const ref = { computed: 'net' };
  const column = { name: 'صافي', type: 'number' as const, expr: '1 + 2' };
  expect(saveComputed(def, 0, column).measures[0]).toMatchObject({ column: { computed: 'صافي' } });
  const rows = { ...bareDef(), computed: def.computed, columns: [ref], sort: [{ by: ref, dir: 'asc' as const }] };
  const renamed = saveComputed(rows, 0, column);
  expect(renamed.columns[0]).toEqual({ computed: 'صافي' });
  expect(renamed.sort[0]?.by).toEqual({ computed: 'صافي' });
  expect(def.computed[0]?.name).toBe('net');
});
