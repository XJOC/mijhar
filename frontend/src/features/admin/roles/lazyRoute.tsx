import { lazy, Suspense } from 'react';

import { Skeleton } from '../../../components/Skeleton';

// Admins open these now and then, so they stay out of the first bundle.
const RolesPage = lazy(() => import('./RolesPage').then((module) => ({ default: module.RolesPage })));
const RoleEditorPage = lazy(() => import('./RoleEditorPage').then((module) => ({ default: module.RoleEditorPage })));

export function LazyRolesPage() {
  return (
    <Suspense fallback={<Skeleton lines={6} />}>
      <RolesPage />
    </Suspense>
  );
}

export function LazyRoleEditorPage() {
  return (
    <Suspense fallback={<Skeleton lines={8} />}>
      <RoleEditorPage />
    </Suspense>
  );
}
