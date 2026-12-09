import { lazy, Suspense, type ReactNode } from 'react';

import { Skeleton } from '../../components/Skeleton';

// Settings, data and the browse lists load on demand, so the first bundle
// holds the shell and the dashboard only.
const UsersPage = lazy(() => import('../admin/users/UsersPage').then((module) => ({ default: module.UsersPage })));
const ProjectsPage = lazy(() => import('../admin/projects/ProjectsPage').then((module) => ({ default: module.ProjectsPage })));
const ProjectPage = lazy(() => import('../admin/projects/ProjectPage').then((module) => ({ default: module.ProjectPage })));
const PermissionsPage = lazy(() => import('../admin/permissions/PermissionsPage').then((module) => ({ default: module.PermissionsPage })));
const DashboardsBrowsePage = lazy(() => import('./BrowsePages').then((module) => ({ default: module.DashboardsBrowsePage })));
const ProjectBrowsePage = lazy(() => import('./BrowsePages').then((module) => ({ default: module.ProjectBrowsePage })));
const FolderBrowsePage = lazy(() => import('./BrowsePages').then((module) => ({ default: module.FolderBrowsePage })));
const DataMapPage = lazy(() => import('./data/DataMapPage').then((module) => ({ default: module.DataMapPage })));
const DatabasePage = lazy(() => import('./data/DatabasePage').then((module) => ({ default: module.DatabasePage })));
const DataTablePage = lazy(() => import('./data/DataTablePage').then((module) => ({ default: module.DataTablePage })));

function Loading({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Skeleton lines={8} />}>{children}</Suspense>;
}

export const LazyUsersPage = () => <Loading><UsersPage /></Loading>;
export const LazyProjectsPage = () => <Loading><ProjectsPage /></Loading>;
export const LazyProjectPage = () => <Loading><ProjectPage /></Loading>;
export const LazyPermissionsPage = () => <Loading><PermissionsPage /></Loading>;
export const LazyDashboardsBrowsePage = () => <Loading><DashboardsBrowsePage /></Loading>;
export const LazyProjectBrowsePage = () => <Loading><ProjectBrowsePage /></Loading>;
export const LazyFolderBrowsePage = () => <Loading><FolderBrowsePage /></Loading>;
export const LazyDataMapPage = () => <Loading><DataMapPage /></Loading>;
export const LazyDatabasePage = () => <Loading><DatabasePage /></Loading>;
export const LazyDataTablePage = () => <Loading><DataTablePage /></Loading>;
