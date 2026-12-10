import { lazy, Suspense } from 'react';

import { Skeleton } from '../../../components/Skeleton';

// An admin reads the log now and then, so it stays out of the first bundle.
const QueryLogPage = lazy(() => import('./QueryLogPage').then((module) => ({ default: module.QueryLogPage })));

export function LazyQueryLogPage() {
  return (
    <Suspense
      fallback={
        <div className="px-6 py-4.5">
          <Skeleton lines={8} />
        </div>
      }
    >
      <QueryLogPage />
    </Suspense>
  );
}
