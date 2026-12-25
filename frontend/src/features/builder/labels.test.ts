import { describe, expect, it } from 'vitest';

import type { ProjectLabels } from '../../api/builder';
import { buildLabelIndex, columnLabel, displayName, tableLabel } from './labels';
import { shopSchema } from './testSchema';

const labels: ProjectLabels = {
  tables: [
    { name: 'orders', label: 'الطلبات', columns: [{ name: 'created_at', label: 'تاريخ الإنشاء' }, { name: 'gone', label: 'محذوف' }] },
    { name: 'customers', label: null, columns: [{ name: 'city', label: 'المدينة' }] },
    { name: 'dropped', label: 'جدول محذوف', columns: [] },
  ],
};

describe('displayName', () => {
  it('shows the name with the original beside it', () => {
    expect(displayName('الطلبات', 'orders')).toEqual({ text: 'الطلبات', original: 'orders' });
  });

  it('shows the original alone when there is no name', () => {
    expect(displayName(null, 'orders')).toEqual({ text: 'orders', original: null });
    expect(displayName(undefined, 'orders')).toEqual({ text: 'orders', original: null });
    expect(displayName('', 'orders')).toEqual({ text: 'orders', original: null });
  });
});

describe('the label index', () => {
  const index = buildLabelIndex(labels, shopSchema());

  it('finds a table name and a column name', () => {
    expect(tableLabel(index, 'orders')).toBe('الطلبات');
    expect(columnLabel(index, 'orders', 'created_at')).toBe('تاريخ الإنشاء');
    expect(columnLabel(index, 'customers', 'city')).toBe('المدينة');
  });

  it('has no name for a table written only through its columns', () => {
    expect(tableLabel(index, 'customers')).toBeNull();
  });

  it('ignores a table or column the schema does not have', () => {
    expect(tableLabel(index, 'dropped')).toBeNull();
    expect(columnLabel(index, 'orders', 'gone')).toBeNull();
    expect(columnLabel(index, 'nothing', 'id')).toBeNull();
  });

  it('names a column that points at a named key by that key', () => {
    const named: ProjectLabels = { tables: [{ name: 'customers', label: 'العملاء', columns: [{ name: 'id', label: 'رقم العميل' }] }] };
    const reads = buildLabelIndex(named, shopSchema());
    expect(columnLabel(reads, 'orders', 'customer_id')).toBe('رقم العميل');
    expect(tableLabel(reads, 'orders')).toBeNull();
    expect(columnLabel(reads, 'orders', 'coupon_id')).toBeNull();
    // The form that names one table's columns reads that table alone, so it shows what was written there and nothing else.
    const orders = shopSchema().tables.filter((table) => table.name === 'orders');
    expect(columnLabel(buildLabelIndex(named, { tables: orders }), 'orders', 'customer_id')).toBeNull();
  });

  it('borrows no name that would read twice in one table', () => {
    const key = { name: 'id', type: 'int', primary_key: true };
    const link = (column: string, ref_table = 'users') => ({ column, ref_table, ref_column: 'id' });
    const plain = (name: string) => ({ name, type: 'int', primary_key: false });
    const schema = {
      tables: [
        { name: 'users', approx_rows: 1, columns: [key, plain('boss_id')], relations: [link('boss_id')] },
        { name: 'notes', approx_rows: 1, columns: [key, plain('written_by'), plain('read_by')], relations: [link('written_by'), link('read_by')] },
        { name: 'visits', approx_rows: 1, columns: [key, plain('user_id')], relations: [link('user_id')] },
      ],
    };
    const reads = buildLabelIndex({ tables: [
      { name: 'users', label: null, columns: [{ name: 'id', label: 'User' }] },
      { name: 'visits', label: null, columns: [{ name: 'id', label: 'User' }] },
    ] }, schema);
    for (const [table, column] of [['users', 'boss_id'], ['notes', 'written_by'], ['notes', 'read_by'], ['visits', 'user_id']] as const) {
      expect(columnLabel(reads, table, column)).toBeNull();
    }
  });

  it('reads as empty before the labels arrive', () => {
    const empty = buildLabelIndex(undefined, shopSchema());
    expect(tableLabel(empty, 'orders')).toBeNull();
  });
});
