import type { DashboardView, Tab, Widget } from '../../api/types';
import { isQueryCard } from '../dashboards/cardKind';
import { orderWidgets } from '../dashboards/grid';
import { hasTabs } from '../dashboards/tabs';

/** One tab's cards in board order; `tab` is null on a dashboard without tabs. */
export interface ScopeTab {
  tab: Tab | null;
  widgets: Widget[];
}

/** What an export covers: every tab, or one of them (docs/design/share.md, "Export panel"). */
export type ExportScope = 'all' | 'open';

/**
 * The tabs an export takes, each with its cards. A dashboard without tabs is
 * one entry; with tabs, `openId` narrows the export to that tab when given.
 */
export function exportScope(dashboard: Pick<DashboardView, 'tabs' | 'widgets'>, openId: number | null): ScopeTab[] {
  const ordered = orderWidgets(dashboard.widgets);
  if (!hasTabs(dashboard.tabs)) {
    return [{ tab: null, widgets: ordered }];
  }
  return dashboard.tabs
    .filter((tab) => openId === null || tab.id === openId)
    .map((tab) => ({ tab, widgets: ordered.filter((widget) => widget.tab_id === tab.id) }));
}

export interface ScopeCount {
  /** Cards that run a query: the ones a file draws from data. */
  queries: number;
  /** Tabs of the scope that hold at least one card. */
  tabs: number;
}

export function countScope(scope: readonly ScopeTab[]): ScopeCount {
  return {
    queries: scope.reduce((sum, entry) => sum + entry.widgets.filter(isQueryCard).length, 0),
    tabs: scope.filter((entry) => entry.widgets.length > 0).length,
  };
}
