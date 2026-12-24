import type { BoardLink, DashboardFilter, QueryResult, VisualConfig, WorkspaceTree } from '../../api/types';
import { canSendRows } from '../dashboards/drill';
import { TAB_PARAM } from '../dashboards/tabs';
import { findDashboard, folderOf, folderPaths, pathName, projectOf } from '../workspace/treeModel';

// Shared with the widget rules for board_link.filters.
const MAX_FILTERS = 24;

/** The root folder defines the project. A card's database may belong to several boards. */
export function destinations(tree: WorkspaceTree, sourceId: number) {
  const source = findDashboard(tree.projects, sourceId);
  if (!source || folderOf(source.path).path_only || !folderOf(source.path).can_build) return null;
  return folderPaths([projectOf(source.path)]).flatMap((path) => {
    const folder = folderOf(path);
    if (folder.path_only) return [];
    const boards = folder.dashboards.filter(({ id }) => id !== sourceId && Number.isSafeInteger(id) && id > 0);
    return boards.length ? [{ folder: folder.id, name: pathName(path), boards }] : [];
  });
}

/** A destination change invalidates every field choice, even for identically named filters. */
export function chooseDestination(visual: VisualConfig, id: number | null): VisualConfig {
  if (id !== null && (!Number.isSafeInteger(id) || id <= 0)) return visual;
  const next = { ...visual };
  if (id === null) delete next.board_link;
  else next.board_link = { dashboard_id: id, column: '', target: '', filters: [] };
  return next;
}

function validName(name: string) {
  return name === name.trim() && canSendRows(name, '') && !/\p{Cc}/u.test(name);
}

export function linkFilterName(name: string) {
  return name !== TAB_PARAM && name !== 'card' && validName(name);
}

export function markColumn(column: string | null, result: QueryResult | null, measures: readonly string[] = []): string | null {
  if (!column || !validName(column) || !measures.every(validName) || new Set([column, ...measures]).size !== measures.length + 1) return null;
  if (result && (!result.columns.includes(column) || result.columns.indexOf(column) !== result.columns.lastIndexOf(column))) return null;
  return column;
}

/** Committing the raw mark pins the displayed automatic axis so a later run cannot redirect the link. */
export function linkMark(visual: VisualConfig, column: string, target: string): VisualConfig {
  const link = visual.board_link;
  if (!link || !markColumn(column, null, visual.y) || !linkFilterName(target) || link.filters.some((pair) => pair.target === target)) return visual;
  return { ...visual, x: column, board_link: { ...link, column, target } };
}

export function mapApplied(visual: VisualConfig, source: string, target: string): VisualConfig {
  const link = visual.board_link;
  if (!link?.target || target === link.target || !linkFilterName(source) || (target && !linkFilterName(target))) return visual;
  const filters = link.filters.filter((pair) => pair.source !== source);
  if (filters.length >= MAX_FILTERS || filters.some((pair) => pair.target === target)) return visual;
  if (target) filters.push({ source, target });
  return { ...visual, board_link: { ...link, filters } };
}

function acceptsFilter(to: DashboardFilter) {
  const allowed = new Set(to.allowed_values);
  return (from: DashboardFilter) => {
    if (from.kind !== to.kind || from.multiple !== to.multiple) return false;
    return !allowed.size || (from.allowed_values.every((value) => allowed.has(value)) &&
      (from.default_values ?? []).every((value) => allowed.has(value)));
  };
}

/** Keep stale pairs in the draft until the author explicitly fixes them. */
export function filterChoices(link: BoardLink, source: readonly DashboardFilter[], destination: readonly DashboardFilter[]) {
  const taken = new Set([link.target, ...link.filters.map((pair) => pair.target)]);
  const targets = destination.map((to) => ({ to, accepts: acceptsFilter(to) }));
  const rows = source.map((from) => {
    const selected = link.filters.find((pair) => pair.source === from.name)?.target;
    const full = selected === undefined && link.filters.length >= MAX_FILTERS;
    const options = full || !linkFilterName(from.name) ? [] : targets
      .filter(({ to, accepts }) => (!taken.has(to.name) || to.name === selected) && accepts(from))
      .map(({ to }) => to);
    return { from, selected, options };
  });
  const invalid = link.filters.length > MAX_FILTERS || taken.size !== link.filters.length + 1 ||
    rows.filter((row) => row.selected !== undefined).length !== link.filters.length ||
    rows.some(({ selected, options }) => selected !== undefined && !options.some((to) => to.name === selected));
  return { rows, invalid };
}
