import { lazy, Suspense } from 'react';

import { AuthCardSkeleton, AuthPage } from './authUi';

// The signed-out pages load on demand, so a user who is already in never downloads them.
const LoginPage = lazy(() => import('./LoginPage').then((module) => ({ default: module.LoginPage })));
const SetupPage = lazy(() => import('./SetupPage').then((module) => ({ default: module.SetupPage })));

function Loading() {
  return (
    <AuthPage>
      <AuthCardSkeleton />
    </AuthPage>
  );
}

export function LazyLoginPage() {
  return (
    <Suspense fallback={<Loading />}>
      <LoginPage />
    </Suspense>
  );
}

export function LazySetupPage() {
  return (
    <Suspense fallback={<Loading />}>
      <SetupPage />
    </Suspense>
  );
}
