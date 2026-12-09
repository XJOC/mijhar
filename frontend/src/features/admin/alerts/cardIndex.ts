import { useQueries } from '@tanstack/react-query';

import { apiGet } from '../../../api/client';
import type { DashboardView, WorkspaceDashboard, WorkspaceFolder, WorkspaceProject, WorkspaceTree } from '../../../api/types';
import { isQueryCard } from '../../dashboards/cardKind';
import { dashboardQueryKey } from '../../dashboards/useDashboard';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import type { CardRef } from './alertDraft';

/** A dashboard with the folder and project that hold it, from the workspace tree. */
export interface DashboardPlace {
  dashboard: WorkspaceDashboard;
  folder: WorkspaceFolder;
  project: WorkspaceProject;
}

/** Where a card lives, as the editor needs it: its words, and what its recipients' permissions follow. */
export interface CardPlace extends DashboardPlace {
  card: CardRef;
  /** The dashboard as the board shows it, with its filters. */
  view: DashboardView;
}

/** Every dashboard in the tree, in the tree's order. */
export function dashboardsOf(tree: WorkspaceTree): DashboardPlace[] {
  return tree.projects.flatMap((project) => project.folders.flatMap((folder) => folder.dashboards.map((dashboard) => ({ dashboard, folder, project }))));
}

/** Every dashboard of the tree by id: an alert names its dashboard, and this says where that is. */
export function placesByDashboard(tree: WorkspaceTree | undefined): ReadonlyMap<number, DashboardPlace> {
  return new Map(tree === undefined ? [] : dashboardsOf(tree).map((place) => [place.dashboard.id, place]));
}

/** The cards that run a query, by id: how the editor reaches a card's columns and filters from its id. */
export function indexCards(entries: readonly { place: DashboardPlace; view: DashboardView }[]): Map<number, CardPlace> {
  const index = new Map<number, CardPlace>();
  for (const { place, view } of entries) {
    for (const widget of view.widgets) {
      if (isQueryCard(widget)) {
        const { id, dashboard_id, project_id, title, chart_type, visual_config } = widget;
        index.set(id, { ...place, view, card: { id, dashboard_id, project_id, title, chart_type, visual_config } });
      }
    }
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
    const view = views[index]?.data;
    return view === undefined ? [] : [{ place, view }];
  });
  return {
    index: indexCards(loaded),
    /** The dashboards asked for, in the tree's order, whether or not they have loaded. */
    places,
    views: new Map(loaded.map(({ place, view }) => [place.dashboard.id, view])),
    /** True while the tree or any wanted dashboard is still on its way, so a missing card may yet appear. */
    pending: tree.isPending || views.some((view) => view.isPending),
    failed: tree.isError,
  };
}
