import { lazy, Suspense } from 'react';

import { Skeleton } from '../../../components/Skeleton';

// The alerts screens are read by admins now and then, so they stay out of the first bundle.
const AlertsPage = lazy(() => import('./AlertsPage').then((module) => ({ default: module.AlertsPage })));

export function LazyAlertsPage() {
  return (
    <Suspense fallback={<Skeleton lines={6} />}>
      <AlertsPage />
    </Suspense>
  );
}
