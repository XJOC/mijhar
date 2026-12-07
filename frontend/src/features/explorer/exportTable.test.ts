import { describe, expect, it } from 'vitest';

import { exportPath, tableCsvName } from './exportTable';
import { FIRST_PAGE } from './tableState';

describe('exportPath', () => {
  it('sends the page query string to export.csv', () => {
    const state = { ...FIRST_PAGE, sort: { column: 'id', dir: 'desc' as const }, filter: { column: 'city', value: 'جدة' } };
    const path = exportPath(3, 'طلبات', state);
    const [base, query] = path.split('?');
    expect(base).toBe('/projects/3/tables/%D8%B7%D9%84%D8%A8%D8%A7%D8%AA/export.csv');
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
      page: '1',
      per_page: '50',
      sort_by: 'id',
      sort_dir: 'desc',
      filter_col: 'city',
      filter_val: 'جدة',
    });
  });
});

describe('tableCsvName', () => {
  it('names the file after the table', () => {
    expect(tableCsvName('طلبات_2024')).toBe('طلبات_2024.csv');
  });

  it('replaces characters file systems refuse', () => {
    expect(tableCsvName('a:b')).toBe('a-b.csv');
  });
});
