import { lazy, Suspense, type ReactNode } from 'react';

import { Skeleton } from '../../components/Skeleton';
import { useScreen } from '../../startup';

// Settings, data and the browse lists load on demand, so the first bundle
// holds the shell and the dashboard only.
const AssistantPage = lazy(() => import('../assistant/AssistantPage').then((module) => ({ default: module.AssistantPage })));
const ProjectsPage = lazy(() => import('../admin/projects/ProjectsPage').then((module) => ({ default: module.ProjectsPage })));
const NewProjectPage = lazy(() => import('../admin/projects/NewProjectPage').then((module) => ({ default: module.NewProjectPage })));
const ProjectPage = lazy(() => import('../admin/projects/ProjectPage').then((module) => ({ default: module.ProjectPage })));
const FolderBrowsePage = lazy(() => import('../browse/FolderMapPage').then((module) => ({ default: module.FolderMapPage })));
const DatabasesPage = lazy(() => import('./data/DatabasesPage').then((module) => ({ default: module.DatabasesPage })));
const DatabasePage = lazy(() => import('./data/DatabasePage').then((module) => ({ default: module.DatabasePage })));
const DataTablePage = lazy(() => import('./data/DataTablePage').then((module) => ({ default: module.DataTablePage })));

function Loading({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Skeleton lines={8} />}>{children}</Suspense>;
}

export const LazyAssistantPage = () => <Loading><AssistantPage /></Loading>;
export const LazyProjectsPage = () => <Loading><ProjectsPage /></Loading>;
export const LazyNewProjectPage = () => <Loading><NewProjectPage /></Loading>;
export const LazyProjectPage = () => <Loading><ProjectPage /></Loading>;
export const LazyFolderBrowsePage = () => <Loading><FolderBrowsePage /></Loading>;
export const LazyDatabasesPage = () => <Loading><DatabasesPage /></Loading>;
export const LazyDatabasePage = () => <Loading><DatabasePage /></Loading>;
export const LazyDataTablePage = () => <Loading><DataTablePage /></Loading>;

export function LazyHomePage() {
  return useScreen('home') ?? <Skeleton lines={8} />;
}
