import type { Row } from './rows';

interface Address {
  pathname: string;
  search: string;
}

// The open dashboard keeps its filters and tab: choosing it, or a card of it, must not clear them.
function dashboardAddress(id: number, here: Address, card: number | null): string {
  const path = `/dashboards/${String(id)}`;
  const params = new URLSearchParams(here.pathname === path ? here.search : '');
  if (card !== null) {
    params.set('card', String(card));
  }
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
}

/** Where a row leads from this page; null for a row that acts where it is. */
export function destination(row: Row, here: Address): string | null {
  switch (row.kind) {
    case 'dashboard':
      return dashboardAddress(row.id, here, null);
    case 'card':
      return dashboardAddress(row.dashboardId, here, row.id);
    case 'question':
      return `/questions/${String(row.id)}`;
    case 'folder':
      return `/folders/${String(row.id)}`;
    case 'table':
      return `/data/${String(row.databaseId)}/${encodeURIComponent(row.name)}`;
    case 'more':
    case 'unavailable':
      return null;
  }
}
