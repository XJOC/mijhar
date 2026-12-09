import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import type { DashboardView, FilterValues, Tab } from '../../api/types';
import { EmptyState } from '../../components/EmptyState';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { PageCredit } from '../workspace/PageCredit';
import { DashboardHeader } from './DashboardHeader';
import { DrillNote } from './DrillNote';
import { DrillProvider } from './DrillProvider';
import { FilterBar } from './FilterBar';
import { readFilterValues, writeFilterValues } from './filters';
import { orderWidgets } from './grid';
import { TabBoard } from './TabBoard';
import { EmptyTab, MissingTabNotice } from './TabNotices';
import { useReturnFocus } from './rowsReturn';
import { resolveOpenTab, runsQueries, TAB_PANEL_ID, tabButtonId, tabWidgets, withOpenTab } from './tabs';
import { TabStrip } from './TabStrip';
import { useBoardLayout } from './useBoardLayout';
import { useDatabaseNames } from './cardDatabase';

function hasValues(values: FilterValues): boolean {
  return Object.values(values).some((list) => list.length > 0);
}

/**
 * The open tab's cards, or a sentence for a tab with none. A dashboard
 * without tabs is one board, as before; with tabs, the panel belongs to the
 * open tab.
 */
function Panel({ dashboard, tab, children }: { dashboard: DashboardView; tab: Tab | null; children: ReactNode }) {
  if (tab === null) {
    return <>{children}</>;
  }
  return (
    <div id={TAB_PANEL_ID} role="tabpanel" aria-labelledby={tabButtonId(tab.id)} aria-label={`${dashboard.title}: ${tab.name}`} className="mt-3.5">
      {children}
    </div>
  );
}

export function DashboardContent({ dashboard }: { dashboard: DashboardView }) {
  const widgets = useMemo(() => orderWidgets(dashboard.widgets), [dashboard.widgets]);
  // The URL holds the applied values and the open tab, so a copied link opens the dashboard as it was seen.
  const [params, setParams] = useSearchParams();
  const applied = useMemo(() => readFilterValues(dashboard.filters, params), [dashboard.filters, params]);
  const { tab, missing } = useMemo(() => resolveOpenTab(dashboard.tabs, params.get('tab')), [dashboard.tabs, params]);
  const [noticeClosed, setNoticeClosed] = useState(false);
  const admin = useMe().data?.role === 'admin';
  const layout = useBoardLayout();
  const databaseName = useDatabaseNames(dashboard.widgets);
  const shown = useMemo(() => tabWidgets(widgets, tab), [widgets, tab]);

  useReturnFocus(dashboard.id);

  const apply = (values: FilterValues) => setParams(writeFilterValues(dashboard.filters, values, params));
  // A click on a mark is its own history entry (the default), so Back undoes it.
  const applyFromMark = useCallback(
    (values: FilterValues) => setParams((current) => writeFilterValues(dashboard.filters, values, current)),
    [dashboard.filters, setParams],
  );
  const onClearFilters = hasValues(applied) ? () => apply({}) : undefined;

  let board = <TabBoard widgets={shown} layout={layout} filters={applied} onClearFilters={onClearFilters} admin={admin} databaseName={databaseName} />;
  if (shown.length === 0) {
    board = tab === null ? <EmptyState message={t('dashboard.no_widgets')} /> : <EmptyTab dashboardId={dashboard.id} tab={tab} admin={admin} />;
  }

  return (
    <DrillProvider dashboardId={dashboard.id} filters={dashboard.filters} applied={applied} onChange={applyFromMark}>
      <div className="h-full overflow-auto px-6 pt-4.5 pb-6 max-phone:h-auto max-phone:overflow-visible max-phone:px-3.5 max-phone:pt-3.5">
        <DashboardHeader dashboard={dashboard} canEdit={admin} tab={tab} canRefresh={runsQueries(shown)} applied={applied} />
        {dashboard.filters.length > 0 ? (
          // Keyed by the applied values, so going back or forward restarts the draft from them,
          // while opening another tab leaves a draft alone.
          <FilterBar key={JSON.stringify(applied)} filters={dashboard.filters} applied={applied} onApply={apply} />
        ) : (
          <div className="h-4.5" />
        )}
        <DrillNote />
        {tab !== null && <TabStrip tabs={dashboard.tabs} openId={tab.id} onOpen={(next) => setParams(withOpenTab(params, next))} />}
        {tab !== null && missing && !noticeClosed && <MissingTabNotice onClose={() => setNoticeClosed(true)} />}
        <Panel dashboard={dashboard} tab={tab}>
          {board}
        </Panel>
        <PageCredit className="mt-3.5" />
      </div>
    </DrillProvider>
  );
}
