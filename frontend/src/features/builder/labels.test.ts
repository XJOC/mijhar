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

  it('reads as empty before the labels arrive', () => {
    const empty = buildLabelIndex(undefined, shopSchema());
    expect(tableLabel(empty, 'orders')).toBeNull();
  });
});
