import { lazy, Suspense } from 'react';

import { Skeleton } from '../../../components/Skeleton';

const Page = lazy(() => import('./MetabaseLayoutsPage'));

export function LazyMetabaseLayoutsPage() {
  return (
    <Suspense fallback={<Skeleton lines={6} />}>
      <Page />
    </Suspense>
  );
}
