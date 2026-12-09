import { lazy, Suspense, type ReactNode } from 'react';

import { Skeleton } from '../../components/Skeleton';

// Settings, data and the browse lists load on demand, so the first bundle
// holds the shell and the dashboard only.
const UsersPage = lazy(() => import('../admin/users/UsersPage').then((module) => ({ default: module.UsersPage })));
const ProjectsPage = lazy(() => import('../admin/projects/ProjectsPage').then((module) => ({ default: module.ProjectsPage })));
const ProjectPage = lazy(() => import('../admin/projects/ProjectPage').then((module) => ({ default: module.ProjectPage })));
const PermissionsPage = lazy(() => import('../admin/permissions/PermissionsPage').then((module) => ({ default: module.PermissionsPage })));
const HomePage = lazy(() => import('../browse/HomePage').then((module) => ({ default: module.HomePage })));
const ProjectBrowsePage = lazy(() => import('../browse/ProjectMapPage').then((module) => ({ default: module.ProjectMapPage })));
const FolderBrowsePage = lazy(() => import('../browse/FolderMapPage').then((module) => ({ default: module.FolderMapPage })));
const GeneralSettingsPage = lazy(() => import('../settings/GeneralPage').then((module) => ({ default: module.GeneralPage })));
const DataEntry = lazy(() => import('./data/DataEntry').then((module) => ({ default: module.DataEntry })));
const DatabasePage = lazy(() => import('./data/DatabasePage').then((module) => ({ default: module.DatabasePage })));
const DataTablePage = lazy(() => import('./data/DataTablePage').then((module) => ({ default: module.DataTablePage })));

function Loading({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Skeleton lines={8} />}>{children}</Suspense>;
}

export const LazyUsersPage = () => <Loading><UsersPage /></Loading>;
export const LazyProjectsPage = () => <Loading><ProjectsPage /></Loading>;
export const LazyProjectPage = () => <Loading><ProjectPage /></Loading>;
export const LazyPermissionsPage = () => <Loading><PermissionsPage /></Loading>;
export const LazyHomePage = () => <Loading><HomePage /></Loading>;
export const LazyGeneralSettingsPage = () => <Loading><GeneralSettingsPage /></Loading>;
export const LazyProjectBrowsePage = () => <Loading><ProjectBrowsePage /></Loading>;
export const LazyFolderBrowsePage = () => <Loading><FolderBrowsePage /></Loading>;
export const LazyDataEntry = () => <Loading><DataEntry /></Loading>;
export const LazyDatabasePage = () => <Loading><DatabasePage /></Loading>;
export const LazyDataTablePage = () => <Loading><DataTablePage /></Loading>;
