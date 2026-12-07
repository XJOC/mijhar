import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PER_PAGE,
  FIRST_PAGE,
  jumpPath,
  nextSort,
  readTableState,
  rowsQueryString,
  tablePath,
  writeTableState,
  type TableState,
} from './tableState';

const columns = new Set(['id', 'customer_id', 'المدينة']);

function read(search: string): TableState {
  return readTableState(new URLSearchParams(search), columns);
}

const full: TableState = {
  page: 3,
  perPage: 100,
  sort: { column: 'id', dir: 'desc' },
  search: { column: 'المدينة', text: 'جدة 50%' },
  filter: { column: 'customer_id', value: '7' },
};

describe('readTableState', () => {
  it('gives the first page for an empty URL', () => {
    expect(read('')).toEqual(FIRST_PAGE);
  });

  it('reads back what writeTableState wrote', () => {
    expect(read(writeTableState(full).toString())).toEqual(full);
    expect(read(writeTableState(FIRST_PAGE).toString())).toEqual(FIRST_PAGE);
  });

  it('falls back on a bad page or size', () => {
    for (const bad of ['0', '-1', '1.5', 'x', '']) {
      expect(read(`page=${bad}&per_page=${bad}`)).toEqual(FIRST_PAGE);
    }
    expect(read('per_page=201').perPage).toBe(DEFAULT_PER_PAGE);
    expect(read('per_page=200').perPage).toBe(200);
  });

  it('drops half a pair', () => {
    expect(read('sort_by=id').sort).toBeNull();
    expect(read('sort_dir=asc').sort).toBeNull();
    expect(read('search_col=id').search).toBeNull();
    expect(read('search=x').search).toBeNull();
    expect(read('filter_col=id').filter).toBeNull();
    expect(read('filter_val=3').filter).toBeNull();
  });

  it('drops a pair on a column the table does not have', () => {
    const state = read('sort_by=nope&sort_dir=asc&search_col=nope&search=x&filter_col=nope&filter_val=1');
    expect(state).toEqual(FIRST_PAGE);
  });

  it('drops an unknown sort direction and an empty search', () => {
    expect(read('sort_by=id&sort_dir=up').sort).toBeNull();
    expect(read('search_col=id&search=').search).toBeNull();
  });

  it('keeps a filter on an empty value, which is a real value to match', () => {
    expect(read('filter_col=id&filter_val=').filter).toEqual({ column: 'id', value: '' });
  });
});

describe('writeTableState', () => {
  it('leaves the defaults out of the URL', () => {
    expect(writeTableState(FIRST_PAGE).toString()).toBe('');
  });

  it('does not write an empty search', () => {
    const params = writeTableState({ ...FIRST_PAGE, search: { column: 'id', text: '' } });
    expect(params.has('search')).toBe(false);
    expect(params.has('search_col')).toBe(false);
  });
});

describe('rowsQueryString', () => {
  it('always sends page and per_page', () => {
    expect(rowsQueryString(FIRST_PAGE)).toBe(`page=1&per_page=${String(DEFAULT_PER_PAGE)}`);
  });

  it('sends every pair whole', () => {
    const params = new URLSearchParams(rowsQueryString(full));
    expect(Object.fromEntries(params)).toEqual({
      page: '3',
      per_page: '100',
      sort_by: 'id',
      sort_dir: 'desc',
      search_col: 'المدينة',
      search: 'جدة 50%',
      filter_col: 'customer_id',
      filter_val: '7',
    });
  });
});

describe('nextSort', () => {
  it('cycles ascending, descending, unsorted', () => {
    const first = nextSort(null, 'id');
    expect(first).toEqual({ column: 'id', dir: 'asc' });
    const second = nextSort(first, 'id');
    expect(second).toEqual({ column: 'id', dir: 'desc' });
    expect(nextSort(second, 'id')).toBeNull();
  });

  it('starts another column at ascending', () => {
    expect(nextSort({ column: 'id', dir: 'desc' }, 'customer_id')).toEqual({ column: 'customer_id', dir: 'asc' });
  });
});

describe('tablePath', () => {
  it('encodes the table name', () => {
    expect(tablePath(2, 'طلبات 2024')).toBe('/projects/2/tables/%D8%B7%D9%84%D8%A8%D8%A7%D8%AA%202024');
    expect(tablePath(2, 'a?b#c')).toBe('/projects/2/tables/a%3Fb%23c');
  });

  it('adds the state when there is any', () => {
    expect(tablePath(2, 'orders', { ...FIRST_PAGE, page: 2 })).toBe('/projects/2/tables/orders?page=2');
  });
});

describe('jumpPath', () => {
  const relation = { column: 'customer_id', ref_table: 'customers', ref_column: 'id' };

  it('filters the referenced table on the cell value, from its first page', () => {
    expect(jumpPath(2, relation, 7, 100)).toBe('/projects/2/tables/customers?per_page=100&filter_col=id&filter_val=7');
  });

  it('keeps a large integer sent as text as it is', () => {
    expect(jumpPath(2, relation, '18446744073709551615', DEFAULT_PER_PAGE)).toBe(
      '/projects/2/tables/customers?filter_col=id&filter_val=18446744073709551615',
    );
  });

  it('leads nowhere from NULL', () => {
    expect(jumpPath(2, relation, null, DEFAULT_PER_PAGE)).toBeNull();
  });
});
