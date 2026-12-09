import { describe, expect, it } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import { findMissing, sourceKey } from './missing';
import { shopSchema } from './testSchema';
import { bareDef, contractDef } from './testDefs';

const filters = [{ name: 'city', kind: 'text' as const }];

describe('findMissing', () => {
  it('finds nothing in a question the schema and the dashboard still fit', () => {
    const def: BuilderDef = {
      ...contractDef(),
      computed: [{ name: 'net', expr: '`orders`.`total`', type: 'number' }],
    };
    expect(findMissing(def, shopSchema(), filters)).toEqual([]);
  });

  it('marks a condition whose column left its table', () => {
    const def: BuilderDef = { ...bareDef(), conditions: [{ column: { table: 'orders', name: 'channel' }, op: 'is', values: ['web'] }] };
    expect(findMissing(def, shopSchema(), [])).toEqual([
      { source: { kind: 'condition', index: 0 }, what: 'column', table: 'orders', column: 'channel' },
    ]);
  });

  it('marks the base table, a join and a measure that name something gone', () => {
    const gone: BuilderDef = {
      ...bareDef('orders_old'),
      joins: [{ table: 'customers', kind: 'left', from: 'orders_old', column: 'customer_id', ref_column: 'uuid' }],
      measures: [{ fn: 'sum', column: { table: 'customers', name: 'balance' }, as: 'balance' }],
    };
    const found = findMissing(gone, shopSchema(), []);
    expect(found.map((m) => [sourceKey(m.source), m.what])).toEqual([
      ['table', 'table'],
      ['join:0', 'column'],
      ['measure:0', 'column'],
    ]);
  });

  it('marks a condition tied to a filter the dashboard lost or changed to another kind', () => {
    const def: BuilderDef = {
      ...bareDef(),
      conditions: [
        { column: { table: 'orders', name: 'status' }, op: 'filter', filter: 'status' },
        { column: { table: 'orders', name: 'total' }, op: 'filter', filter: 'city' },
      ],
    };
    const found = findMissing(def, shopSchema(), [{ name: 'city', kind: 'date' }]);
    expect(found.map((m) => [m.what, m.filter])).toEqual([
      ['filter', 'status'],
      ['filter_kind', 'city'],
    ]);
  });

  it('says nothing about a question with no table yet', () => {
    expect(findMissing({ ...bareDef(), table: '' }, shopSchema(), [])).toEqual([]);
  });
});
