import { useParams } from 'react-router';

import type { DashboardView } from '../../api/types';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { useMe } from '../auth/useMe';
import { useDashboard } from '../dashboards/useDashboard';
import { BoardAbout } from './BoardAbout';
import { closedPage } from './closedPage';
import { DeleteDashboardSection } from './DeleteDashboardSection';
import { FiltersSection } from './FiltersSection';
import { WidgetsSection } from './WidgetsSection';

/** `/dashboards/:id/edit`: the board drawn small, where every part of it is pressed to change it, for whoever builds in its folder. */
export function DashboardEditorPage() {
  const id = Number(useParams().id);
  const dashboard = useDashboard(id);
  return (
    <QueryView query={dashboard} loading={<Skeleton lines={8} />}>
      {(data) => closedPage(data) ?? <DashboardEditor key={data.id} dashboard={data} />}
    </QueryView>
  );
}

function DashboardEditor({ dashboard }: { dashboard: DashboardView }) {
  const admin = useMe().data?.role === 'admin';
  return (
    <div className="flex flex-col gap-6">
      <BoardAbout dashboard={dashboard} />
      <FiltersSection dashboard={dashboard} admin={admin} />
      <WidgetsSection dashboard={dashboard} admin={admin} />
      <DeleteDashboardSection dashboard={dashboard} />
    </div>
  );
}
