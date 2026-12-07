import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router';

import type { DashboardView, FilterValues } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { EmptyState } from '../../components/EmptyState';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useDashboardCrumbs } from '../workspace/useDashboardCrumbs';
import { FilterBar } from './FilterBar';
import { readFilterValues, writeFilterValues } from './filters';
import { GRID_CLASS, orderWidgets } from './grid';
import { useDashboard } from './useDashboard';
import { WidgetCard } from './WidgetCard';

function DashboardContent({ dashboard }: { dashboard: DashboardView }) {
  const widgets = useMemo(() => orderWidgets(dashboard.widgets), [dashboard.widgets]);
  // The URL holds the applied values, so a copied link opens the dashboard as it was seen.
  const [params, setParams] = useSearchParams();
  const applied = useMemo(() => readFilterValues(dashboard.filters, params), [dashboard.filters, params]);
  const crumbs = useDashboardCrumbs(dashboard.id);

  function apply(values: FilterValues) {
    setParams(writeFilterValues(dashboard.filters, values, params));
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <Breadcrumbs items={crumbs} />
        <h1 className="text-headline font-semibold">{dashboard.title}</h1>
        {dashboard.description !== '' && <p className="text-muted">{dashboard.description}</p>}
      </header>
      {dashboard.filters.length > 0 && (
        // Keyed by the URL, so going back or forward restarts the draft from the values in it.
        <FilterBar key={params.toString()} filters={dashboard.filters} applied={applied} onApply={apply} />
      )}
      {widgets.length === 0 ? (
        <EmptyState message={t('dashboard.no_widgets')} />
      ) : (
        <div className={GRID_CLASS}>
          {widgets.map((widget) => (
            <WidgetCard key={widget.id} widget={widget} filters={applied} />
          ))}
        </div>
      )}
    </div>
  );
}

export function DashboardScreen() {
  const { id } = useParams();
  const dashboardId = Number(id);
  const valid = Number.isSafeInteger(dashboardId) && dashboardId > 0;
  const dashboard = useDashboard(dashboardId, valid);

  if (!valid) {
    return <EmptyState message={t('page.not_found')} />;
  }
  return (
    <QueryView query={dashboard} loading={<Skeleton lines={8} />}>
      {(data) => <DashboardContent dashboard={data} />}
    </QueryView>
  );
}
