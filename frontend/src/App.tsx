import { BrowserRouter, Navigate, Route, Routes } from 'react-router';

import { EmptyState } from './components/EmptyState';
import { AdminGuard } from './features/admin/AdminGuard';
import { DashboardsAdminPage } from './features/admin/dashboards/DashboardsAdminPage';
import { PermissionsPage } from './features/admin/permissions/PermissionsPage';
import { ProjectPage } from './features/admin/projects/ProjectPage';
import { ProjectsPage } from './features/admin/projects/ProjectsPage';
import { UsersPage } from './features/admin/users/UsersPage';
import { AuthGuard } from './features/auth/AuthGuard';
import { LoginPage } from './features/auth/LoginPage';
import { DashboardPage } from './features/dashboards/DashboardPage';
import { LazyDashboardEditorPage, LazyEditWidgetPage, LazyNewWidgetPage } from './features/editor/lazyRoutes';
import { TablesPage } from './features/explorer/TablesPage';
import { TablePage } from './features/explorer/TablePage';
import { t } from './i18n';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<AuthGuard />}>
          <Route index element={<EmptyState message={t('page.home')} />} />
          <Route path="dashboards/:id" element={<DashboardPage />} />
          <Route path="projects/:id/tables" element={<TablesPage />} />
          <Route path="projects/:id/tables/:table" element={<TablePage />} />
          <Route path="admin" element={<AdminGuard />}>
            <Route index element={<Navigate to="users" replace />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="projects/:id" element={<ProjectPage />} />
            <Route path="permissions" element={<PermissionsPage />} />
            <Route path="dashboards" element={<DashboardsAdminPage />} />
            <Route path="dashboards/:id" element={<LazyDashboardEditorPage />} />
            <Route path="dashboards/:id/widgets/new" element={<LazyNewWidgetPage />} />
            <Route path="widgets/:id" element={<LazyEditWidgetPage />} />
          </Route>
          <Route path="*" element={<EmptyState message={t('page.not_found')} />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
