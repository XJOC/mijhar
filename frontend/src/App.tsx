import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Outlet,
  Route,
  RouterProvider,
  ScrollRestoration,
} from 'react-router';

import { EmptyState } from './components/EmptyState';
import { NotFound } from './components/ErrorState';
import { initTheme } from './components/theme';
import { AdminGuard } from './features/admin/AdminGuard';
import { LazyAlertEditorPage, LazyAlertMessagePage, LazyAlertsPage } from './features/admin/alerts/lazyRoute';
import { DashboardsAdminPage } from './features/admin/dashboards/DashboardsAdminPage';
import { LazyPublicLinksPage } from './features/admin/links/lazyRoute';
import { PermissionsPage } from './features/admin/permissions/PermissionsPage';
import { ProjectPage } from './features/admin/projects/ProjectPage';
import { ProjectsPage } from './features/admin/projects/ProjectsPage';
import { UsersPage } from './features/admin/users/UsersPage';
import { AuthGuard } from './features/auth/AuthGuard';
import { LazyLoginPage, LazySetupPage } from './features/auth/lazyRoutes';
import { DashboardPage } from './features/dashboards/DashboardPage';
import { LazyRowsPage } from './features/dashboards/lazyRows';
import { LazyDashboardEditorPage, LazyEditWidgetPage, LazyNewFromTablePage, LazyNewWidgetPage } from './features/editor/lazyRoutes';
import { TablesPage } from './features/explorer/TablesPage';
import { TablePage } from './features/explorer/TablePage';
import { LazyAlertLeavePage } from './features/mail/lazyRoutes';
import { LazyPublicPage } from './features/public/lazyRoutes';
import { t } from './i18n';

// Before the first render, so the page never paints in the wrong theme.
initTheme();

// ScrollRestoration needs a data router; it starts each new page at the top
// and puts the old position back on "back".
function Root() {
  return (
    <>
      <Outlet />
      <ScrollRestoration />
    </>
  );
}

const router = createBrowserRouter(
  createRoutesFromElements(
    <Route element={<Root />}>
      <Route path="/login" element={<LazyLoginPage />} />
      <Route path="/setup" element={<LazySetupPage />} />
      {/* A visitor with a link has no account: this page sits outside AuthGuard and reads no session. */}
      <Route path="/p/:token" element={<LazyPublicPage />} />
      <Route element={<AuthGuard />}>
        <Route index element={<EmptyState message={t('page.home')} />} />
        <Route path="dashboards/:id" element={<DashboardPage />} />
        <Route path="dashboards/:id/rows" element={<LazyRowsPage />} />
        {/* The email's "stop it for me" link: any signed-in recipient, not an admin's page. */}
        <Route path="alerts/:id/leave" element={<LazyAlertLeavePage />} />
        <Route path="projects/:id/tables" element={<TablesPage />} />
        <Route path="projects/:id/tables/:table" element={<TablePage />} />
        <Route element={<AdminGuard />}>
          <Route path="editor/new" element={<LazyNewFromTablePage />} />
        </Route>
        <Route path="admin" element={<AdminGuard />}>
          <Route index element={<Navigate to="users" replace />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:id" element={<ProjectPage />} />
          <Route path="permissions" element={<PermissionsPage />} />
          <Route path="dashboards" element={<DashboardsAdminPage />} />
          <Route path="public-links" element={<LazyPublicLinksPage />} />
          <Route path="alerts" element={<LazyAlertsPage />} />
          <Route path="alerts/new" element={<LazyAlertEditorPage />} />
          <Route path="alerts/:id" element={<LazyAlertsPage />} />
          <Route path="alerts/:id/edit" element={<LazyAlertEditorPage />} />
          <Route path="alerts/:id/message" element={<LazyAlertMessagePage />} />
          <Route path="dashboards/:id" element={<LazyDashboardEditorPage />} />
          <Route path="dashboards/:id/widgets/new" element={<LazyNewWidgetPage />} />
          <Route path="widgets/:id" element={<LazyEditWidgetPage />} />
        </Route>
        <Route path="*" element={<NotFound message={t('page.not_found')} />} />
      </Route>
    </Route>,
  ),
);

export function App() {
  return <RouterProvider router={router} />;
}
