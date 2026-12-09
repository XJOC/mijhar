import { useParams } from 'react-router';

import { NotFound } from '../../../components/ErrorState';
import { QueryView } from '../../../components/QueryView';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { PagePadding } from '../PagePadding';
import { useDashboard } from '../useDashboard';
import { RowsLoading } from './RowsPanel';
import { RowsScreen } from './RowsScreen';

/** The header's shape while the dashboard arrives, so the page does not jump. */
function PageSkeleton() {
  return (
    <PagePadding>
      <SkeletonBar className="w-40" />
      <SkeletonBar className="mt-4 h-6 w-1/3" />
      <SkeletonBar className="mt-2.5 mb-6 w-1/2" />
      <RowsLoading />
    </PagePadding>
  );
}

/** `/dashboards/:id/rows`: loads the dashboard (the card, its filters, who may edit), then the rows. */
export function RowsPage() {
  const { id } = useParams();
  const dashboardId = Number(id);
  const valid = Number.isSafeInteger(dashboardId) && dashboardId > 0;
  const dashboard = useDashboard(dashboardId, valid);
  if (!valid) {
    return (
      <PagePadding>
        <NotFound message={t('page.not_found')} />
      </PagePadding>
    );
  }
  return (
    <QueryView query={dashboard} loading={<PageSkeleton />}>
      {(data) => <RowsScreen dashboard={data} />}
    </QueryView>
  );
}
