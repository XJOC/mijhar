import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router';

import type { DashboardView, FilterValues } from '../../api/types';
import { EmptyState } from '../../components/EmptyState';
import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { DashboardHeader } from './DashboardHeader';
import { FilterBar } from './FilterBar';
import { PagePadding } from './PagePadding';
import { readFilterValues, writeFilterValues } from './filters';
import { cardEditorPath } from './cardTools';
import { boardClass, orderWidgets } from './grid';
import { useDashboard } from './useDashboard';
import { useProjectNames } from './widgetProject';
import { WidgetCard } from './WidgetCard';

function hasValues(values: FilterValues): boolean {
  return Object.values(values).some((list) => list.length > 0);
}

function DashboardContent({ dashboard }: { dashboard: DashboardView }) {
  const widgets = useMemo(() => orderWidgets(dashboard.widgets), [dashboard.widgets]);
  // The URL holds the applied values, so a copied link opens the dashboard as it was seen.
  const [params, setParams] = useSearchParams();
  const applied = useMemo(() => readFilterValues(dashboard.filters, params), [dashboard.filters, params]);
  const admin = useMe().data?.role === 'admin';
  const projectName = useProjectNames(dashboard.id);

  function apply(values: FilterValues) {
    setParams(writeFilterValues(dashboard.filters, values, params));
  }
  const onClearFilters = hasValues(applied) ? () => apply({}) : undefined;

  return (
    <div className="h-full overflow-auto px-6 pt-4.5 pb-6 max-phone:h-auto max-phone:overflow-visible max-phone:px-3.5 max-phone:pt-3.5">
      <DashboardHeader dashboard={dashboard} canEdit={admin} />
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
          {widgets.map((widget) => (
            <WidgetCard
              key={widget.id}
              widget={widget}
              layout={dashboard.layout}
              filters={applied}
              actions={{ onClearFilters, editTo: admin ? cardEditorPath(widget) : undefined }}
              // The project is an admin's concern; a viewer sees the card as part of the board.
              projectName={admin ? projectName(widget.project_id) : null}
            />
          ))}
        </div>
      )}
      <p className="mt-3.5 text-end text-label text-muted">{t('workspace.credit')}</p>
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
  // The content sets its own padding and scroll; the other states sit in the page's padding.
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
