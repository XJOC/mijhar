import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { t } from '../../i18n';
import { DashboardContent } from './DashboardContent';
import { DashboardSkeleton } from './DashboardSkeleton';
import { PagePadding } from './PagePadding';
import type { useDashboard } from './useDashboard';

export function DashboardScreen({ dashboard }: { dashboard: ReturnType<typeof useDashboard> | null }) {
  if (dashboard?.isSuccess) {
    return <DashboardContent dashboard={dashboard.data} />;
  }
  // The content and its skeleton set their own padding and scroll; the other states sit in the page's padding.
  if (dashboard?.isPending) {
    return <DashboardSkeleton />;
  }
  return (
    <PagePadding>
      {dashboard ? (
        <QueryView query={dashboard}>{() => null}</QueryView>
      ) : (
        <NotFound message={t('page.not_found')} />
      )}
    </PagePadding>
  );
}
