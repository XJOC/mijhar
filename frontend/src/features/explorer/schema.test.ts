import { describe, expect, it } from 'vitest';

import type { SchemaTable } from '../../api/types';
import { filterTables, findTable, parseProjectId, schemaQueryKey } from './schema';

function table(name: string): SchemaTable {
  return { name, approx_rows: null, columns: [], relations: [] };
}

const tables = [table('Customers'), table('orders'), table('طلبات_قديمة')];

describe('filterTables', () => {
  it('keeps every table for empty or blank text', () => {
    expect(filterTables(tables, '')).toHaveLength(3);
    expect(filterTables(tables, '   ')).toHaveLength(3);
  });

  it('matches part of the name, ignoring case', () => {
    expect(filterTables(tables, ' CUST').map((t) => t.name)).toEqual(['Customers']);
  });

  it('matches Arabic names', () => {
    expect(filterTables(tables, 'طلبات').map((t) => t.name)).toEqual(['طلبات_قديمة']);
  });
});

describe('filterTables with names', () => {
  const labelOf = (name: string) => (name === 'orders' ? 'الطلبات' : null);

  it('matches the written name as well as the original', () => {
    expect(filterTables(tables, 'الطلب', labelOf).map((t) => t.name)).toEqual(['orders']);
    expect(filterTables(tables, 'ord', labelOf).map((t) => t.name)).toEqual(['orders']);
  });

  it('ignores names when none is given', () => {
    expect(filterTables(tables, 'الطلب')).toEqual([]);
  });
});

describe('findTable', () => {
  it('matches the exact name only', () => {
    const schema = { tables };
    expect(findTable(schema, 'orders')?.name).toBe('orders');
    expect(findTable(schema, 'Orders')).toBeUndefined();
  });
});

describe('parseProjectId', () => {
  it('accepts a positive whole number', () => {
    expect(parseProjectId('12')).toBe(12);
  });

  it('refuses anything else', () => {
    for (const raw of [undefined, '', '0', '-1', '1.5', 'abc']) {
      expect(parseProjectId(raw)).toBeNull();
    }
  });
});

it('keys the schema by project', () => {
  expect(schemaQueryKey(4)).toEqual(['projects', 4, 'schema']);
});
