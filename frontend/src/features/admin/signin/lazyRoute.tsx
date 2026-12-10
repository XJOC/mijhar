import { lazy, Suspense } from 'react';

import { Skeleton } from '../../../components/Skeleton';

// An admin opens it once in a while, so it stays out of the first bundle.
const SignInPage = lazy(() => import('./SignInPage').then((module) => ({ default: module.SignInPage })));

export function LazySignInPage() {
  return (
    <Suspense fallback={<Skeleton lines={6} />}>
      <SignInPage />
    </Suspense>
  );
}
