import { useParams } from 'react-router';

import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { t } from '../../i18n';
import { DashboardContent } from './DashboardContent';
import { DashboardSkeleton } from './DashboardSkeleton';
import { PagePadding } from './PagePadding';
import { useDashboard } from './useDashboard';

export function DashboardScreen() {
  const { id } = useParams();
  const dashboardId = Number(id);
  const valid = Number.isSafeInteger(dashboardId) && dashboardId > 0;
  const dashboard = useDashboard(dashboardId, valid);

  if (valid && dashboard.isSuccess) {
    return <DashboardContent dashboard={dashboard.data} />;
  }
  // The content and its skeleton set their own padding and scroll; the other states sit in the page's padding.
  if (valid && dashboard.isPending) {
    return <DashboardSkeleton />;
  }
  return (
    <PagePadding>
      {valid ? (
        <QueryView query={dashboard}>{() => null}</QueryView>
      ) : (
        <NotFound message={t('page.not_found')} />
      )}
    </PagePadding>
  );
}
