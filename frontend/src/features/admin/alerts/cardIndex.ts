import { useQueries } from '@tanstack/react-query';

import { apiGet } from '../../../api/client';
import type { DashboardView, WorkspaceTree } from '../../../api/types';
import type { MessageKey } from '../../../i18n';
import { isPrivateCard } from '../../dashboards/AnalyticCard';
import { isQueryCard } from '../../dashboards/cardKind';
import { linkedPair } from '../../dashboards/linkedFilters';
import { dashboardQueryKey } from '../../dashboards/useDashboard';
import { allDashboards, type Placed } from '../../workspace/treeModel';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import type { CardRef } from './alertDraft';

/** A dashboard with the folders that hold it, from the workspace tree. */
export type DashboardPlace = Placed;

/** Where a card lives, as the editor needs it: its words, and what its recipients' permissions follow. */
export interface CardPlace extends DashboardPlace {
  card: CardRef;
  /** The dashboard as the board shows it, with its filters. */
  view: DashboardView;
}

/** Every dashboard in the tree, in the tree's order. */
export function dashboardsOf(tree: WorkspaceTree): DashboardPlace[] {
  return allDashboards(tree.projects);
}

/** Every dashboard of the tree by id: an alert names its dashboard, and this says where that is. */
export function placesByDashboard(tree: WorkspaceTree | undefined): ReadonlyMap<number, DashboardPlace> {
  return new Map(tree === undefined ? [] : dashboardsOf(tree).map((place) => [place.dashboard.id, place]));
}

/** Both kinds of email pin the entire dashboard, including unselected cards on other tabs. */
export function mailRestriction(view: DashboardView) {
  if (view.widgets.some(isPrivateCard)) return 'private';
  if (linkedPair(view.filters) !== undefined) return 'linked';
  return null;
}

/** Only the chosen card needs a single, unambiguous result. */
export function alertChoices(view: DashboardView | undefined): { cards: CardRef[]; notice?: MessageKey } {
  const cards: CardRef[] = [];
  if (!view) return { cards };
  const restriction = mailRestriction(view);
  if (restriction === 'private') return { cards, notice: 'editorLock.privateBoard' };
  if (restriction === 'linked') return { cards, notice: 'editorLock.linked' };

  let notice: MessageKey | undefined;
  for (const widget of view.widgets) {
    if (!isQueryCard(widget) || widget.project_id === null) continue;
    if (widget.visual_config.pivot_levels !== undefined) {
      notice = 'editorLock.pivot';
      continue;
    }
    const { id, dashboard_id, project_id, title, chart_type, visual_config } = widget;
    cards.push({ id, dashboard_id, project_id, title, chart_type, visual_config });
  }
  return { cards, notice };
}

/** A dashboard the picker leaves out for what it holds, and not merely for having no card to watch. */
export function takesNoAlert(view: DashboardView): boolean {
  const { cards, notice } = alertChoices(view);
  return cards.length === 0 && notice !== undefined;
}

/** Why no alert can watch a card that is there. A card in none of the dashboards read has no reason to give. */
export function blockedReason(views: Iterable<DashboardView>, cardId: number): MessageKey | undefined {
  for (const view of views) {
    const widgets = view.widgets.filter(({ id }) => id === cardId);
    if (widgets.length === 0) continue;
    // A pivot elsewhere on the board does not explain this card.
    const { notice } = alertChoices(mailRestriction(view) === null ? { ...view, widgets } : view);
    return notice ?? 'editorLock.alertUnavailable';
  }
  return undefined;
}

/** A direct link and a saved alert must resolve through the same choices as the picker. */
export function indexCards(entries: readonly { place: DashboardPlace; view: DashboardView }[]): Map<number, CardPlace> {
  const index = new Map<number, CardPlace>();
  for (const { place, view } of entries) {
    for (const card of alertChoices(view).cards) index.set(card.id, { ...place, view, card });
  }
  return index;
}

/**
 * The cards of the given dashboards (all of them when `only` is null), for the editor to choose among and to
 * read. The dashboards are cached under the key the board uses, so one the admin has seen costs nothing.
 */
export function useCardIndex(only: readonly number[] | null) {
  const tree = useWorkspaceTree();
  const places = tree.isSuccess ? dashboardsOf(tree.data).filter((place) => only === null || only.includes(place.dashboard.id)) : [];
  const views = useQueries({
    queries: places.map((place) => ({
      queryKey: dashboardQueryKey(place.dashboard.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => apiGet<DashboardView>(`/dashboards/${String(place.dashboard.id)}`, signal),
    })),
  });
  const loaded = places.flatMap((place, index) => {
    // A refresh that fails keeps what it had, so a draft outlives a dropped connection.
    const view = views[index]?.data;
    return view === undefined ? [] : [{ place, view }];
  });
  const index = indexCards(loaded);
  const read = new Map(loaded.map(({ place, view }) => [place.dashboard.id, view]));
  const available = new Set<number>();
  for (const { dashboard } of index.values()) available.add(dashboard.id);
  return {
    index,
    /** Those with a card to watch, and those that did not load: nothing is known against them. */
    places: places.filter(({ dashboard }) => available.has(dashboard.id) || !read.has(dashboard.id)),
    views: read,
    /** True while the tree or any wanted dashboard is still on its way, so a missing card may yet appear. */
    pending: tree.isPending || views.some((view) => view.isPending),
    tree,
    /** A dashboard that did not load, which may hold the card that is looked for. */
    unread: views.find((view) => view.isError && view.data === undefined),
  };
}
