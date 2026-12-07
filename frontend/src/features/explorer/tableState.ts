import type { Cell, SchemaRelation } from '../../api/types';

export type SortDir = 'asc' | 'desc';

/** Everything that decides which rows a table page shows. All of it lives in the URL. */
export interface TableState {
  /** From 1. */
  page: number;
  perPage: number;
  sort: { column: string; dir: SortDir } | null;
  search: { column: string; text: string } | null;
  filter: { column: string; value: string } | null;
}

export const PER_PAGE_OPTIONS = [25, 50, 100, 200] as const;
export const DEFAULT_PER_PAGE = 50;
// The server refuses a larger page (PROJECT_PLAN.md section 7, item 7).
const MAX_PER_PAGE = 200;

export const FIRST_PAGE: TableState = { page: 1, perPage: DEFAULT_PER_PAGE, sort: null, search: null, filter: null };

function positiveInt(raw: string | null, max: number): number | null {
  if (raw === null || !/^\d+$/.test(raw)) {
    return null;
  }
  const value = Number(raw);
  return value >= 1 && value <= max ? value : null;
}

/**
 * The state in the URL. A pair with a half missing, or a column the table
 * does not have, is dropped, so a hand-edited link shows rows instead of
 * an error. The URL uses the API's own parameter names.
 */
export function readTableState(params: URLSearchParams, columns: ReadonlySet<string>): TableState {
  const known = (name: string | null): name is string => name !== null && columns.has(name);

  const sortBy = params.get('sort_by');
  const sortDir = params.get('sort_dir');
  const searchCol = params.get('search_col');
  const search = params.get('search');
  const filterCol = params.get('filter_col');
  const filterVal = params.get('filter_val');

  return {
    page: positiveInt(params.get('page'), Number.MAX_SAFE_INTEGER) ?? 1,
    perPage: positiveInt(params.get('per_page'), MAX_PER_PAGE) ?? DEFAULT_PER_PAGE,
    sort: known(sortBy) && (sortDir === 'asc' || sortDir === 'desc') ? { column: sortBy, dir: sortDir } : null,
    search: known(searchCol) && search !== null && search !== '' ? { column: searchCol, text: search } : null,
    filter: known(filterCol) && filterVal !== null ? { column: filterCol, value: filterVal } : null,
  };
}

/** Pairs are written whole or not at all; the server refuses half a pair. */
function writePairs(state: TableState, params: URLSearchParams): void {
  if (state.sort !== null) {
    params.set('sort_by', state.sort.column);
    params.set('sort_dir', state.sort.dir);
  }
  if (state.search !== null && state.search.text !== '') {
    params.set('search_col', state.search.column);
    params.set('search', state.search.text);
  }
  if (state.filter !== null) {
    params.set('filter_col', state.filter.column);
    params.set('filter_val', state.filter.value);
  }
}

/** The page URL's search part. The first page and the default size are left out, so links stay short. */
export function writeTableState(state: TableState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.page !== 1) {
    params.set('page', String(state.page));
  }
  if (state.perPage !== DEFAULT_PER_PAGE) {
    params.set('per_page', String(state.perPage));
  }
  writePairs(state, params);
  return params;
}

/** The query string of `/rows` and `/export.csv`, where page and per_page are always sent. */
export function rowsQueryString(state: TableState): string {
  const params = new URLSearchParams({ page: String(state.page), per_page: String(state.perPage) });
  writePairs(state, params);
  return params.toString();
}

/** Clicking a header: ascending, then descending, then unsorted. Another column starts at ascending. */
export function nextSort(current: TableState['sort'], column: string): TableState['sort'] {
  if (current === null || current.column !== column) {
    return { column, dir: 'asc' };
  }
  return current.dir === 'asc' ? { column, dir: 'desc' } : null;
}

export function tablePath(projectId: number, table: string, state: TableState = FIRST_PAGE): string {
  const search = writeTableState(state).toString();
  return `/projects/${String(projectId)}/tables/${encodeURIComponent(table)}${search === '' ? '' : `?${search}`}`;
}

/** Where a cell of a related column leads: the referenced table, filtered on the cell's value. NULL leads nowhere. */
export function jumpPath(projectId: number, relation: SchemaRelation, cell: Cell, perPage: number): string | null {
  if (cell === null) {
    return null;
  }
  return tablePath(projectId, relation.ref_table, {
    ...FIRST_PAGE,
    perPage,
    filter: { column: relation.ref_column, value: String(cell) },
  });
}
