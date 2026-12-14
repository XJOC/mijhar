import { useParams } from 'react-router';

import { t } from '../../i18n';
import { useScreen } from '../../startup';
import { DashboardSkeleton } from './DashboardSkeleton';
import { ErrorBoundary, FailureNotice } from './ErrorBoundary';
import { PagePadding } from './PagePadding';

function DashboardRoute() {
  return useScreen('dashboard') ?? <DashboardSkeleton />;
}

export function DashboardPage() {
  const { id } = useParams();
  return (
    <ErrorBoundary
      key={id}
      fallback={() => (
        <PagePadding>
          <FailureNotice message={t('dashboard.load_failed')} onRetry={() => window.location.reload()} />
        </PagePadding>
      )}
    >
      <DashboardRoute />
    </ErrorBoundary>
  );
}
