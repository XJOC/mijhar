import { useCallback, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';

import type { DashboardView, FilterValues } from '../../api/types';
import { EmptyState } from '../../components/EmptyState';
import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { findDashboard } from '../workspace/currentProject';
import { DashboardHeader } from './DashboardHeader';
import { FilterBar } from './FilterBar';
import { PagePadding } from './PagePadding';
import { readFilterValues, writeFilterValues } from './filters';
import { boardClass, orderWidgets } from './grid';
import { Inspector } from './inspector/Inspector';
import { useDashboard } from './useDashboard';
import { useProjectNames } from './widgetProject';
import { WidgetCard } from './WidgetCard';

function hasValues(values: FilterValues): boolean {
  return Object.values(values).some((list) => list.length > 0);
}

/** The project's name, shown as the inspector's source; empty until the tree has loaded. */
function useSourceName(dashboardId: number): string {
  const tree = useWorkspaceTree();
  return tree.data === undefined ? '' : (findDashboard(tree.data.projects, dashboardId)?.project.name ?? '');
}

function DashboardContent({ dashboard }: { dashboard: DashboardView }) {
  const widgets = useMemo(() => orderWidgets(dashboard.widgets), [dashboard.widgets]);
  // The URL holds the applied values, so a copied link opens the dashboard as it was seen.
  const [params, setParams] = useSearchParams();
  const applied = useMemo(() => readFilterValues(dashboard.filters, params), [dashboard.filters, params]);
  // The server sends each card's SQL to admins only (PROJECT_PLAN.md section 8), so
  // its presence decides who gets the inspector; everyone else gets the whole width.
  const canInspect = dashboard.widgets.some((widget) => widget.sql_query !== undefined);
  const [picked, setPicked] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const selected = canInspect ? (widgets.find((widget) => widget.id === picked) ?? widgets[0] ?? null) : null;
  const source = useSourceName(dashboard.id);
  const projectName = useProjectNames(dashboard.id);
  const closeSheet = useCallback(() => setSheetOpen(false), []);

  function apply(values: FilterValues) {
    setParams(writeFilterValues(dashboard.filters, values, params));
  }
  const onClearFilters = hasValues(applied) ? () => apply({}) : undefined;

  return (
    <div className={`grid h-full max-sheet:grid-cols-1 max-phone:h-auto ${canInspect ? 'grid-cols-[minmax(0,1fr)_360px]' : 'grid-cols-1'}`}>
      <div className="overflow-auto px-6 pt-4.5 pb-6 max-phone:overflow-visible max-phone:px-3.5 max-phone:pt-3.5">
        <DashboardHeader dashboard={dashboard} canEdit={canInspect} />
        {dashboard.filters.length > 0 ? (
          // Keyed by the URL, so going back or forward restarts the draft from the values in it.
          <FilterBar key={params.toString()} filters={dashboard.filters} applied={applied} onApply={apply} />
        ) : (
          <div className="h-4.5" />
        )}
        {widgets.length === 0 ? (
          <EmptyState message={t('dashboard.no_widgets')} />
        ) : (
          <div className={boardClass(dashboard.layout)}>
            {widgets.map((widget) => {
              const select = () => setPicked(widget.id);
              const showSql = () => {
                select();
                setSheetOpen(true);
              };
              return (
                <WidgetCard
                  key={widget.id}
                  widget={widget}
                  layout={dashboard.layout}
                  filters={applied}
                  actions={{ onClearFilters, onShowSql: canInspect ? showSql : undefined }}
                  selected={selected?.id === widget.id}
                  onSelect={canInspect ? select : undefined}
                  // The project is an admin's concern; a viewer sees the card as part of the board.
                  projectName={canInspect ? projectName(widget.project_id) : null}
                />
              );
            })}
          </div>
        )}
        <p className="mt-3.5 text-end text-label text-muted">{t('workspace.credit')}</p>
      </div>
      {canInspect && (
        <Inspector widget={selected} filters={applied} source={source} sheetOpen={sheetOpen} onCloseSheet={closeSheet} />
      )}
    </div>
  );
}

export function DashboardScreen() {
  const { id } = useParams();
  const dashboardId = Number(id);
  const valid = Number.isSafeInteger(dashboardId) && dashboardId > 0;
  const dashboard = useDashboard(dashboardId, valid);

  if (valid && dashboard.isSuccess) {
    return <DashboardContent dashboard={dashboard.data} />;
  }
  // The content lays out its own columns; the other states sit in the page's padding.
  return (
    <PagePadding>
      {valid ? (
        <QueryView query={dashboard} loading={<Skeleton lines={8} />}>
          {() => null}
        </QueryView>
      ) : (
        <NotFound message={t('page.not_found')} />
      )}
    </PagePadding>
  );
}
