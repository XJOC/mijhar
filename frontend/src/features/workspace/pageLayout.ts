import { matchPath } from 'react-router';

export type SectionId = 'home' | 'dashboards' | 'data' | 'settings';

/**
 * A map page is the map itself and has no column. A work page keeps the
 * column beside the board, the rows or the settings. A bare page is a work
 * page whose workbench takes the whole width: no rail and no column above
 * 760px, though the phone drawer still offers them.
 */
export type PageKind = 'map' | 'work' | 'bare';

export interface PageLayout {
  /** The section the rail marks; null on a page no section owns, such as "not found". */
  section: SectionId | null;
  kind: PageKind;
  /** The page lays out its own columns edge to edge, without the main padding. */
  fullBleed: boolean;
}

interface Page {
  pattern: string;
  section: SectionId;
  kind: PageKind;
  fullBleed?: boolean;
}

// The One List Rule (DESIGN.md, Navigation) decides `kind`: a page that lists
// projects or databases has no column. The card editors are workbenches that
// need the full width, and their breadcrumb is the way back. `/editor/new` is
// the same editor opened from a table, with no dashboard yet.
const PAGES: readonly Page[] = [
  { pattern: '/', section: 'home', kind: 'map' },
  { pattern: '/dashboards', section: 'dashboards', kind: 'map' },
  { pattern: '/projects/:id', section: 'dashboards', kind: 'map' },
  { pattern: '/folders/:id', section: 'dashboards', kind: 'map' },
  { pattern: '/dashboards/:id', section: 'dashboards', kind: 'work', fullBleed: true },
  { pattern: '/dashboards/:id/rows', section: 'dashboards', kind: 'work' },
  { pattern: '/dashboards/:id/edit', section: 'dashboards', kind: 'work' },
  { pattern: '/dashboards/:id/cards/new', section: 'dashboards', kind: 'bare' },
  { pattern: '/cards/:id/edit', section: 'dashboards', kind: 'bare' },
  { pattern: '/data', section: 'data', kind: 'map' },
  { pattern: '/data/:id', section: 'data', kind: 'map' },
  { pattern: '/data/:id/:table', section: 'data', kind: 'work' },
  { pattern: '/editor/new', section: 'data', kind: 'bare' },
  { pattern: '/settings/*', section: 'settings', kind: 'work' },
];

export function pageLayout(pathname: string): PageLayout {
  const page = PAGES.find((candidate) => matchPath(candidate.pattern, pathname) !== null);
  if (page === undefined) {
    return { section: null, kind: 'map', fullBleed: false };
  }
  return { section: page.section, kind: page.kind, fullBleed: page.kind === 'bare' || page.fullBleed === true };
}
