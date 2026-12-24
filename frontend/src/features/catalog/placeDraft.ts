import { queryOptions, type QueryClient } from '@tanstack/react-query';

import { placeMetric } from '../../api/catalog';
import type { Metric, Model, ModelField, NewPlacement } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { accessDenied, currentAccessKey } from '../../api/session';
import type { DashboardFilter, DashboardView, Me, WorkspaceTree } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { columnKind } from '../builder/columnKind';
import { LIMITS, textLength } from '../builder/validateText';
import { forgetBoard, forgetBoardNames, watchBoardLink } from '../dashboards/boardJumpAccess';
import { findPeriod } from '../dashboards/period';
import { hasTabs, TAB_PARAM } from '../dashboards/tabs';
import { dashboardPath, peekDashboard } from '../dashboards/useDashboard';
import { buildableDashboards } from '../questions/access';
import { folderOf, pathName } from '../workspace/treeModel';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { catalogAccess } from './catalogRoute';
import { formulaIssue } from './metricDraft';
import { meaningsFor } from './modelDraft';

export function placementBoards(me: Me, tree: WorkspaceTree, folderId: number, model: Model, metric: Metric) {
  const access = catalogAccess(me, tree, { projectId: model.project_id, folderId });
  if (!access || !model.active || model.id !== metric.model_id || metric.revision < 1 ||
      formulaIssue(metric.formula, model.definition.fields)) return null;

  // The tree grants build explicitly even to admins. Never offer a path-only ancestor.
  return buildableDashboards(tree.projects, false)
    .filter(({ path }) => !folderOf(path).path_only)
    .map(({ dashboard, path }) => ({
      id: dashboard.id, title: dashboard.title, path: pathName(path), folderId: folderOf(path).id,
      protectedSource: access.database.field_scope !== undefined,
    }));
}

export type BoardChoice = NonNullable<ReturnType<typeof placementBoards>>[number];

function pairedDates(filters: DashboardFilter[]) {
  const pair = findPeriod(filters);
  if (!pair || filters.filter(filter => filter.range_to).length !== 1) return null;
  const { from, to } = pair;
  if ([from, to].some(filter => filter.multiple || filter.allowed_values.length || filter.values_query || filter.depends_on)) return null;
  return { from: from.name, to: to.name, startLabel: from.label, endLabel: to.label };
}

// Keep only the placement controls. An editor's dashboard response can also include SQL.
// 'shared' is a reason worth naming: its link, alert or report can go, or another board can do.
export function placementTarget(choice: BoardChoice, view: DashboardView) {
  if (view.id !== choice.id || view.folder_id !== choice.folderId || !view.can_build ||
      (choice.protectedSource && view.filters.some(filter => filter.depends_on))) return null;
  if (view.lock !== null || view.delete_lock !== null || view.widgets.some(card => card.alerts?.count || card.locked)) return 'shared';
  return {
    id: view.id, title: view.title, tabs: view.tabs, period: pairedDates(view.filters),
    cardFilter: view.filters.some(filter => filter.name === 'card'),
  };
}

export type Board = Exclude<ReturnType<typeof placementTarget>, 'shared' | null>;

function forgetMissingTarget(client: QueryClient, id: number, error: unknown) {
  if (!(error instanceof ApiError) || (error.status !== 404 && error.status !== 410)) return false;
  forgetBoard(client, id);
  forgetBoardNames(client);
  return true;
}

export function placementQuery(choice: BoardChoice | undefined, identity: string) {
  return queryOptions({
    queryKey: ['catalog', 'placement', identity, choice?.id, choice?.folderId, choice?.protectedSource],
    enabled: !!choice,
    retry: false,
    gcTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ client, signal }) => {
      const current = () => !accessDenied() && currentAccessKey(client) === identity;
      if (!choice || !current()) return null;
      const view = await peekDashboard(choice.id, signal).catch((error: unknown) => {
        signal.throwIfAborted();
        if (current()) forgetMissingTarget(client, choice.id, error);
        throw error;
      });
      signal.throwIfAborted();
      return current() ? placementTarget(choice, view) : null;
    },
  });
}

export type PlaceDraft = {
  tabId?: number;
  title: string;
  dateKey: string;
  branchKey: string;
  branch: string;
};

export function scopeFields(model: Model, meaning: 'date' | 'dimension') {
  return model.definition.fields.filter(field =>
    field.meaning === meaning && !field.unit && field.key && meaningsFor(field.data_type.toLowerCase()).includes(meaning),
  );
}

export function validTitle(title: string) {
  return !!title.trim() && textLength(title.trim()) <= 120 && !/\p{Cc}/u.test(title);
}

export function validBranch(field: ModelField, input: string) {
  const value = input.trim();
  if (!value || textLength(value) > LIMITS.valueLength || /\p{Cc}/u.test(input)) return false;
  if (columnKind(field.data_type) === 'text') return true;
  if (!/^[+-]?\d+$/.test(value)) return false;
  const n = BigInt(value);
  return n >= -(1n << 63n) && n < (1n << 63n);
}

export function preparePlacement(board: Board, model: Model, metric: Metric, draft: PlaceDraft): NewPlacement | null {
  if (!model.active || metric.model_id !== model.id || !validTitle(draft.title)) return null;
  const body: NewPlacement = {
    metric_id: metric.id, revision: metric.revision, dashboard_id: board.id, title: draft.title.trim(), bindings: {},
  };
  if (hasTabs(board.tabs)) {
    if (!board.tabs.some(tab => tab.id === draft.tabId)) return null;
    body.tab_id = draft.tabId;
  } else if (draft.tabId !== undefined) return null;

  if (draft.dateKey) {
    const dates = scopeFields(model, 'date').filter(field => field.key === draft.dateKey);
    if (!board.period || dates.length !== 1) return null;
    body.bindings = { date_field: draft.dateKey, from: board.period.from, to: board.period.to };
  }
  if (draft.branchKey) {
    const branches = scopeFields(model, 'dimension').filter(field => field.key === draft.branchKey);
    if (branches.length !== 1 || !branches[0] || !validBranch(branches[0], draft.branch)) return null;
    body.bindings.branch_field = draft.branchKey;
    body.bindings.branch_value = draft.branch.trim();
  } else if (draft.branch) return null;
  return body;
}

export async function submitPlacement(client: QueryClient, identity: string, body: NewPlacement) {
  // A delayed 403 must not reach the mutation error handler of a newer session.
  const watch = watchBoardLink(client);
  if (!watch) throw new DOMException('Session changed', 'AbortError');
  try {
    if (watch.access !== identity) throw new DOMException('Session changed', 'AbortError');
    const placed = await placeMetric(body);
    watch.signal.throwIfAborted();
    return placed;
  } catch (error) {
    watch.signal.throwIfAborted();
    if (forgetMissingTarget(client, body.dashboard_id, error)) {
      // Either side of the placement may have disappeared, including the model in the page header.
      void client.resetQueries({ queryKey: ['catalog', 'home'] });
    }
    throw error;
  } finally {
    watch.close();
  }
}

/** A failed save. `stay` keeps the form, where another board or another attempt can still succeed. */
export function placementFailure(error: Error | null): { stay: boolean; message: MessageKey } | null {
  if (!error) return null;
  const { status, code } = error instanceof ApiError ? error : { status: 0, code: null };
  // The board as read does not tell an admin of its links and reports. Only the save does.
  if (code === 'board_shared') return { stay: true, message: 'errors.board_shared' };
  if (status === 409 || status === 422) return { stay: false, message: 'placementUi.changed' };
  if ([401, 403, 404, 410].includes(status)) return { stay: false, message: 'placementUi.unavailable' };
  return { stay: true, message: 'placementUi.saveError' };
}

export function refreshPlacement(client: QueryClient, id: number) {
  forgetBoard(client, id);
  // Refetch after navigation. A tree reload can unmount the picker before its success callback.
  void client.invalidateQueries({ queryKey: WORKSPACE_TREE_KEY, refetchType: 'none' });
}

export function placementPath(board: Board, body: NewPlacement, widgetId: number) {
  const params = new URLSearchParams();
  if (body.tab_id !== undefined) params.set(TAB_PARAM, String(body.tab_id));
  if (!board.cardFilter) params.set('card', String(widgetId));
  return dashboardPath(board.id, false) + (params.size ? '?' + params.toString() : '');
}
