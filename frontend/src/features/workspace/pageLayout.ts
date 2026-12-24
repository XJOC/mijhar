import { matchPath } from 'react-router';

/**
 * Every page has the sidebar beside it except the card editors: they are
 * workbenches that take the whole width above 760px, and their breadcrumb is
 * the way back. The phone drawer still offers the sidebar there. A page that
 * is `fullBleed` lays out its own columns edge to edge, without main padding.
 */
export interface PageLayout {
  bare: boolean;
  fullBleed: boolean;
}

interface Page {
  pattern: string;
  bare?: boolean;
  fullBleed?: boolean;
}

// `/editor/new` is the same editor opened from a table, with no dashboard yet.
const PAGES: readonly Page[] = [
  { pattern: '/dashboards/:id', fullBleed: true },
  // Arrange mode is a workbench too: the board and its map take the whole width.
  { pattern: '/dashboards/:id/arrange', bare: true },
  { pattern: '/dashboards/:id/cards/new', bare: true },
  { pattern: '/cards/:id/edit', bare: true },
  { pattern: '/editor/new', bare: true },
  // A question is written in the same editor as a card.
  { pattern: '/questions/new', bare: true },
  { pattern: '/questions/:id/edit', bare: true },
  // The log's list and its inspector run to the edges, each scrolling on its own.
  { pattern: '/settings/query-log', fullBleed: true },
  // The identity screen lays out its step column and preview edge to edge.
  { pattern: '/settings/identity', fullBleed: true },
];

/**
 * Whether a padded page is one sheet when the organization joins its cards, as a board is. The settings are forms in
 * cards of their own, which need the ground around them.
 */
export function joinsSheet(pathname: string): boolean {
  return !pathname.startsWith('/settings');
}

export function pageLayout(pathname: string): PageLayout {
  const page = PAGES.find((candidate) => matchPath(candidate.pattern, pathname) !== null);
  return { bare: page?.bare === true, fullBleed: page?.bare === true || page?.fullBleed === true };
}
