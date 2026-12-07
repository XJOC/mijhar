import { useMemo } from 'react';
import { useParams } from 'react-router';

import type { DashboardView, FilterValues } from '../../api/types';
import { EmptyState } from '../../components/EmptyState';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { GRID_CLASS, orderWidgets } from './grid';
import { useDashboard } from './useDashboard';
import { WidgetCard } from './WidgetCard';

const NO_FILTERS: FilterValues = {};

function DashboardContent({ dashboard }: { dashboard: DashboardView }) {
  const widgets = useMemo(() => orderWidgets(dashboard.widgets), [dashboard.widgets]);
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{dashboard.title}</h1>
        {dashboard.description !== '' && <p className="text-text-muted">{dashboard.description}</p>}
      </header>
      {widgets.length === 0 ? (
        <EmptyState message={t('dashboard.no_widgets')} />
      ) : (
        <div className={GRID_CLASS}>
          {widgets.map((widget) => (
            <WidgetCard key={widget.id} widget={widget} filters={NO_FILTERS} />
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
