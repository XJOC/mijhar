import { lazy, Suspense, type ReactNode } from 'react';

import { Skeleton } from '../../components/Skeleton';

// The editor screens load on demand, so a viewer never downloads them
// (or CodeMirror with them). This file is the only part in the main bundle.
const DashboardEditorPage = lazy(() =>
  import('./DashboardEditorPage').then((module) => ({ default: module.DashboardEditorPage })),
);

function Loading({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Skeleton lines={8} />}>{children}</Suspense>;
}

export function LazyDashboardEditorPage() {
  return (
    <Loading>
      <DashboardEditorPage />
    </Loading>
  );
}
