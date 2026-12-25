import { Link, useParams } from 'react-router';

import type { DashboardView } from '../../api/types';
import { QueryView } from '../../components/QueryView';
import { ShowColumnButton } from '../../components/ShowColumnButton';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { AdminPage } from '../admin/AdminPage';
import { useMe } from '../auth/useMe';
import { useDashboard } from '../dashboards/useDashboard';
import { closedPage } from './closedPage';
import { DeleteDashboardSection } from './DeleteDashboardSection';
import { DescriptionSection } from './DescriptionSection';
import { FiltersSection } from './FiltersSection';
import { WidgetsSection } from './WidgetsSection';

/** `/dashboards/:id/edit`: the dashboard's filters and its widgets, for whoever builds in its folder. */
export function DashboardEditorPage() {
  const id = Number(useParams().id);
  const dashboard = useDashboard(id);
  return (
    <QueryView query={dashboard} loading={<Skeleton lines={8} />}>
      {(data) => closedPage(data) ?? <DashboardEditor key={data.id} dashboard={data} />}
    </QueryView>
  );
}

const PLACE = 'inline-flex min-h-control items-center text-accent-text';

function DashboardEditor({ dashboard }: { dashboard: DashboardView }) {
  const admin = useMe().data?.role === 'admin';
  return (
    <AdminPage title={dashboard.title}>
      <DescriptionSection dashboard={dashboard} />
      <nav className="flex flex-wrap items-center gap-4 text-control">
        <ShowColumnButton />
        <Link to="/" className={PLACE}>
          {t('editor.back_to_dashboards')}
        </Link>
        <Link to={`/dashboards/${String(dashboard.id)}`} className={PLACE}>
          {t('editor.open_dashboard')}
        </Link>
      </nav>
      <WidgetsSection dashboard={dashboard} admin={admin} />
      <FiltersSection dashboard={dashboard} admin={admin} />
      <DeleteDashboardSection dashboard={dashboard} />
    </AdminPage>
  );
}
