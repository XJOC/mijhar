import { lazy, Suspense, type ReactNode } from 'react';

import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';

// The people and permissions page is opened now and then, so none of it is in the first bundle.
const AccessPage = lazy(() => import('./AccessPage').then((module) => ({ default: module.AccessPage })));
const UsersPage = lazy(() => import('../users/UsersPage').then((module) => ({ default: module.UsersPage })));
const RolesPage = lazy(() => import('../roles/RolesPage').then((module) => ({ default: module.RolesPage })));
const FieldsPage = lazy(() => import('../fields/FieldsPage').then((module) => ({ default: module.FieldsPage })));
const FoldersPage = lazy(() => import('./FoldersPage').then((module) => ({ default: module.FoldersPage })));
const RoleEditorPage = lazy(() => import('../roles/RoleEditorPage').then((module) => ({ default: module.RoleEditorPage })));

function Loading({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Skeleton lines={8} />}>{children}</Suspense>;
}

export const LazyAccessPage = () => <Loading><AccessPage /></Loading>;
export const LazyUsersPage = () => <Loading><UsersPage /></Loading>;
export const LazyRolesPage = () => <Loading><RolesPage /></Loading>;
export const LazyFieldsPage = () => (
  <section aria-label={t('fieldNav.title')}>
    <Loading><FieldsPage /></Loading>
  </section>
);
export const LazyFoldersPage = () => <Loading><FoldersPage /></Loading>;
export const LazyRoleEditorPage = () => <Loading><RoleEditorPage /></Loading>;
