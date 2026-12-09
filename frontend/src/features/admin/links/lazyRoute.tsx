import { lazy, Suspense } from 'react';

import { Skeleton } from '../../../components/Skeleton';

// The list is read by admins now and then, so it stays out of the first bundle.
const PublicLinksPage = lazy(() => import('./PublicLinksPage').then((module) => ({ default: module.PublicLinksPage })));

export function LazyPublicLinksPage() {
  return (
    <Suspense fallback={<Skeleton lines={6} />}>
      <PublicLinksPage />
    </Suspense>
  );
}
