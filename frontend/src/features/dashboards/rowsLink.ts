import type { DashboardFilter, FilterValues, RowsBy } from '../../api/types';
import { writeFilterValues } from './filters';

/** The mark a rows page belongs to: the card, its category column, the clicked value, and its series' own on a split chart. */
export interface RowsClick {
  card: number;
  column: string;
  value: string;
  split?: RowsBy;
}

/** What the click leaves in the history entry of the rows page: the card's figure for the value, which the page cannot ask for. */
export interface RowsState {
  access: string;
  figure: string | null;
}

// Only an absent history state is a direct link. Never replay an unverified jump as one.
export function readRowsState(state: unknown, access: string): RowsState | null | undefined {
  if (state === null) return null;
  if (typeof state !== 'object' || !('access' in state) || state.access !== access || !('figure' in state)) {
    return undefined;
  }
  const { figure } = state;
  return figure === null || typeof figure === 'string' ? { access, figure } : undefined;
}

const CARD = 'card';
const COLUMN = 'col';
const VALUE = 'value';
const SPLIT_COLUMN = 'split_col';
const SPLIT_VALUE = 'split_value';
/** The names a click takes in the address, over a filter that has the same. */
export const CLICK_NAMES: readonly string[] = [CARD, COLUMN, VALUE, SPLIT_COLUMN, SPLIT_VALUE];

/**
 * The rows page's address (PROJECT_PLAN 2.24): the click in the query and the
 * dashboard's filters as the dashboard's own link writes them, so the link
 * alone reproduces the page. The click's own names are written last, so a
 * filter that shares one of them cannot hide the click.
 */
export function rowsPath(
  dashboardId: number,
  click: RowsClick,
  filters: readonly DashboardFilter[],
  applied: FilterValues,
): string {
  const params = writeFilterValues(filters, applied, new URLSearchParams());
  params.set(CARD, String(click.card));
  params.set(COLUMN, click.column);
  params.set(VALUE, click.value);
  // Cleared too: a filter of that name would add a condition nobody clicked.
  params.delete(SPLIT_COLUMN);
  params.delete(SPLIT_VALUE);
  if (click.split !== undefined) {
    params.set(SPLIT_COLUMN, click.split.column);
    params.set(SPLIT_VALUE, click.split.value);
  }
  return `/dashboards/${String(dashboardId)}/rows?${params.toString()}`;
}

/** The series' value an address names: none, or null when half of it is missing, which would open more rows than the mark's. */
function readSplit(params: URLSearchParams): RowsBy | null | undefined {
  const column = params.get(SPLIT_COLUMN);
  const value = params.get(SPLIT_VALUE);
  if (column === null && value === null) {
    return undefined;
  }
  return column === null || column === '' || value === null ? null : { column, value };
}

/** The click an address names, or null when it lacks the card, the column or the value. */
export function readRowsClick(params: URLSearchParams): RowsClick | null {
  const card = Number(params.get(CARD));
  const column = params.get(COLUMN);
  const value = params.get(VALUE);
  const split = readSplit(params);
  if (!Number.isSafeInteger(card) || card <= 0 || column === null || column === '' || value === null || split === null) {
    return null;
  }
  return { card, column, value, ...(split !== undefined && { split }) };
}

/** The dashboard the rows page came from, with the same filters. */
export function boardPath(dashboardId: number, filters: readonly DashboardFilter[], applied: FilterValues): string {
  const query = writeFilterValues(filters, applied, new URLSearchParams()).toString();
  return `/dashboards/${String(dashboardId)}${query === '' ? '' : `?${query}`}`;
}
