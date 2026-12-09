import { matchPath } from 'react-router';

export interface PageLayout {
  /** The page lays out its own columns edge to edge, without the main padding. */
  fullBleed: boolean;
  /** Above 760px the tree column is dropped; on phones the drawer still opens. */
  treeless: boolean;
}

// The card editor is a workbench that needs the full width, and its breadcrumb
// is the way back (DESIGN.md, Card editor, Focus). The dashboard and its
// editor keep the tree, because moving between dashboards happens there.
// `/editor/new` is the same editor opened from the table explorer, with no dashboard yet.
const CARD_EDITOR = ['/admin/widgets/:id', '/admin/dashboards/:id/widgets/new', '/editor/new'];
const FULL_BLEED_WITH_TREE = ['/dashboards/:id'];

function matchesAny(patterns: readonly string[], pathname: string): boolean {
  return patterns.some((pattern) => matchPath(pattern, pathname) !== null);
}

export function pageLayout(pathname: string): PageLayout {
  const treeless = matchesAny(CARD_EDITOR, pathname);
  return { treeless, fullBleed: treeless || matchesAny(FULL_BLEED_WITH_TREE, pathname) };
}
