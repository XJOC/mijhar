import { lazy, Suspense } from 'react';

import { Skeleton } from '../../components/Skeleton';

const TrashPage = lazy(() => import('./TrashPage').then((module) => ({ default: module.TrashPage })));

export function LazyTrashPage() {
  return (
    <Suspense fallback={<Skeleton lines={8} />}>
      <TrashPage />
    </Suspense>
  );
}
