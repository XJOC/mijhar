import type { DashboardFilter, FilterValues } from '../../api/types';
import { writeFilterValues } from './filters';

/** The mark a rows page belongs to: the card, its category column, and the clicked value. */
export interface RowsClick {
  card: number;
  column: string;
  value: string;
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

/**
 * The rows page's address (PROJECT_PLAN 2.24): the click in the query and the
 * dashboard's filters as the dashboard's own link writes them, so the link
 * alone reproduces the page. The click's three names are written last, so a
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
  return `/dashboards/${String(dashboardId)}/rows?${params.toString()}`;
}

/** The click an address names, or null when it lacks the card, the column or the value. */
export function readRowsClick(params: URLSearchParams): RowsClick | null {
  const card = Number(params.get(CARD));
  const column = params.get(COLUMN);
  const value = params.get(VALUE);
  if (!Number.isSafeInteger(card) || card <= 0 || column === null || column === '' || value === null) {
    return null;
  }
  return { card, column, value };
}

/** The dashboard the rows page came from, with the same filters. */
export function boardPath(dashboardId: number, filters: readonly DashboardFilter[], applied: FilterValues): string {
  const query = writeFilterValues(filters, applied, new URLSearchParams()).toString();
  return `/dashboards/${String(dashboardId)}${query === '' ? '' : `?${query}`}`;
}
