import { lazy, Suspense } from 'react';

import { Skeleton } from '../../../components/Skeleton';

// The alerts screens are read by admins now and then, so they stay out of the first bundle.
const AlertsPage = lazy(() => import('./AlertsPage').then((module) => ({ default: module.AlertsPage })));
const AlertEditorRoute = lazy(() => import('./AlertEditorPage').then((module) => ({ default: module.AlertEditorRoute })));

export function LazyAlertsPage() {
  return (
    <Suspense fallback={<Skeleton lines={6} />}>
      <AlertsPage />
    </Suspense>
  );
}

/** `/admin/alerts/new` and `/admin/alerts/:id/edit`: the editor is the heaviest of the alerts screens, so it is its own chunk. */
export function LazyAlertEditorPage() {
  return (
    <Suspense fallback={<Skeleton lines={8} />}>
      <AlertEditorRoute />
    </Suspense>
  );
}
