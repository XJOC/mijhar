import { lazy, Suspense } from 'react';

import { Skeleton } from '../../components/Skeleton';

// A recipient opens this once, from an email; it stays out of the first bundle.
const AlertLeavePage = lazy(() => import('./AlertLeavePage').then((module) => ({ default: module.AlertLeavePage })));

export function LazyAlertLeavePage() {
  return (
    <Suspense fallback={<Skeleton lines={3} />}>
      <AlertLeavePage />
    </Suspense>
  );
}
