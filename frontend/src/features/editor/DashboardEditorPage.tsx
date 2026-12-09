import { Link, useParams } from 'react-router';

import type { DashboardView } from '../../api/types';
import { QueryView } from '../../components/QueryView';
import { ShowColumnButton } from '../../components/ShowColumnButton';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { AdminPage } from '../admin/AdminPage';
import { useDashboard } from '../dashboards/useDashboard';
import { DescriptionSection } from './DescriptionSection';
import { FiltersSection } from './FiltersSection';
import { WidgetsSection } from './WidgetsSection';

/** `/dashboards/:id/edit`: the dashboard's filters and its widgets. */
export function DashboardEditorPage() {
  const id = Number(useParams().id);
  const dashboard = useDashboard(id);
  return (
    <QueryView query={dashboard} loading={<Skeleton lines={8} />}>
      {(data) => <DashboardEditor key={data.id} dashboard={data} />}
    </QueryView>
  );
}

function DashboardEditor({ dashboard }: { dashboard: DashboardView }) {
  return (
    <AdminPage title={dashboard.title}>
      <DescriptionSection dashboard={dashboard} />
      <nav className="flex flex-wrap items-center gap-4 text-control">
        <ShowColumnButton />
        <Link to="/dashboards" className="text-accent-text">
          {t('editor.back_to_dashboards')}
        </Link>
        <Link to={`/dashboards/${String(dashboard.id)}`} className="text-accent-text">
          {t('editor.open_dashboard')}
        </Link>
      </nav>
      <WidgetsSection dashboard={dashboard} />
      <FiltersSection dashboard={dashboard} />
    </AdminPage>
  );
}
