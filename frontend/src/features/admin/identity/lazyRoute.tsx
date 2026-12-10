import { lazy, Suspense } from 'react';

import { Skeleton } from '../../../components/Skeleton';

// An admin sets the identity once in a while, and the screen brings the colour maths: its own chunk.
const IdentityPage = lazy(() => import('./IdentityPage').then((module) => ({ default: module.IdentityPage })));

export function LazyIdentityPage() {
  return (
    <Suspense fallback={<Skeleton lines={8} />}>
      <IdentityPage />
    </Suspense>
  );
}
