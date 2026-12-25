import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Outlet,
  Route,
  RouterProvider,
  ScrollRestoration,
} from 'react-router';

import { NotFound } from './components/ErrorState';
import { initTheme } from './components/theme';
import { BuildGuard, SettingsGuard } from './features/admin/AdminGuard';
import { LazyIdentityPage } from './features/admin/identity/lazyRoute';
import { LazyAccessPage, LazyFieldsPage, LazyFoldersPage, LazyRoleEditorPage, LazyRolesPage, LazyUsersPage } from './features/admin/access/lazyRoute';
import { LazyAlertEditorPage, LazyAlertMessagePage, LazyAlertsPage } from './features/admin/alerts/lazyRoute';
import { LazyPublicLinksPage } from './features/admin/links/lazyRoute';
import { LazyMetabaseLayoutsPage } from './features/admin/layouts/lazyRoute';
import { LazySignInPage } from './features/admin/signin/lazyRoute';
import { LazyQueryLogPage } from './features/admin/querylog/lazyRoute';
import { LazyReportEditorPage, LazyReportMessagePage, LazyReportsPage } from './features/admin/reports/lazyRoute';
import { AuthGuard } from './features/auth/AuthGuard';
import { LazyLoginPage, LazySetupPage } from './features/auth/lazyRoutes';
import { CatalogWorkspace, LazyCatalogPage } from './features/catalog/lazyRoute';
import { DashboardPage } from './features/dashboards/DashboardPage';
import { LazyRowsPage } from './features/dashboards/lazyRows';
import {
  LazyDashboardEditorPage,
  LazyEditQuestionPage,
  LazyEditWidgetPage,
  LazyNewFromTablePage,
  LazyNewQuestionPage,
  LazyNewWidgetPage,
} from './features/editor/lazyRoutes';
import { LazyAlertLeavePage, LazyReportLeavePage } from './features/mail/lazyRoutes';
import { LazyPublicPage } from './features/public/lazyRoutes';
import { IdentitySync } from './features/identity/IdentitySync';
import { LazyQuestionPage } from './features/questions/lazyPage';
import { LazyTrashPage } from './features/trash/lazyRoute';
import { DataGuard } from './features/workspace/DataGuard';
import { LEGACY_ROUTES } from './features/workspace/legacyRoutes';
import {
  LazyAssistantPage,
  LazyDatabasePage,
  LazyDatabasesPage,
  LazyDataTablePage,
  LazyFolderBrowsePage,
  LazyHomePage,
  LazyNewProjectPage,
  LazyProjectPage,
  LazyProjectsPage,
} from './features/workspace/lazyPages';
import { Redirect } from './features/workspace/Redirect';
import { SettingsLayout } from './features/workspace/SettingsLayout';
import { t } from './i18n';
import { DASHBOARD_PATH } from './startup';

// Before the first render, so the page never paints in the wrong theme.
initTheme();

// ScrollRestoration needs a data router; it starts each new page at the top
// and puts the old position back on "back".
function Root() {
  return (
    <>
      <IdentitySync />
      <Outlet />
      <ScrollRestoration />
    </>
  );
}

// Routes and redirects: docs/design/navigation.md. Old addresses are listed in `LEGACY_ROUTES`.
const router = createBrowserRouter(
  createRoutesFromElements(
    <Route element={<Root />}>
      <Route path="/login" element={<LazyLoginPage />} />
      <Route path="/setup" element={<LazySetupPage />} />
      {/* A visitor with a link has no account: this page sits outside AuthGuard and reads no session. */}
      <Route path="/p/:token" element={<LazyPublicPage />} />
      <Route element={<AuthGuard />}>
        <Route index element={<LazyHomePage />} />
        <Route path="assistant" element={<LazyAssistantPage />} />
        {/* Every project is in the sidebar now, and a project is a folder. */}
        <Route path="dashboards" element={<Navigate to="/" replace />} />
        <Route path="projects/:id" element={<Navigate to="/" replace />} />
        <Route path="folders/:id" element={<LazyFolderBrowsePage />} />
        {/* One route for the board and its arrange mode, so entering the mode keeps every card mounted. */}
        <Route path={DASHBOARD_PATH} element={<DashboardPage />} />
        <Route path="dashboards/:id/rows" element={<LazyRowsPage />} />
        <Route path="questions/:id" element={<LazyQuestionPage />} />
        {/* The email's "stop it for me" link: any signed-in recipient, not an admin's page. */}
        <Route path="alerts/:id/leave" element={<LazyAlertLeavePage />} />
        <Route path="schedules/:id/leave" element={<LazyReportLeavePage />} />
        {/* A draft's test email names this address where a saved report names its stop page. */}
        <Route path="admin/schedules" element={<Navigate to="/settings/reports" replace />} />
        <Route element={<BuildGuard />}>
          <Route element={<CatalogWorkspace />}>
            <Route path="questions/new" element={<LazyNewQuestionPage />} />
            <Route path="catalog" element={<LazyCatalogPage />} />
          </Route>
          <Route path="dashboards/:id/edit" element={<LazyDashboardEditorPage />} />
          <Route path="dashboards/:id/cards/new" element={<LazyNewWidgetPage />} />
          <Route path="cards/:id/edit" element={<LazyEditWidgetPage />} />
          <Route path="questions/:id/edit" element={<LazyEditQuestionPage />} />
          <Route path="editor/new" element={<LazyNewFromTablePage />} />
          <Route path="trash" element={<LazyTrashPage />} />
        </Route>
        <Route path="data">
          {/* The list draws its own loading shape, and sends home who may browse nothing. */}
          <Route index element={<LazyDatabasesPage />} />
          <Route element={<DataGuard />}>
            <Route path=":id" element={<LazyDatabasePage />} />
            <Route path=":id/:table" element={<LazyDataTablePage />} />
          </Route>
        </Route>
        <Route path="settings" element={<SettingsGuard />}>
          <Route element={<SettingsLayout />}>
            <Route index element={<Navigate to="identity" replace />} />
            <Route path="identity" element={<LazyIdentityPage />} />
            <Route path="people" element={<LazyAccessPage />}>
              <Route index element={<LazyUsersPage />} />
              <Route path="roles" element={<LazyRolesPage />} />
              <Route path="folders" element={<LazyFoldersPage />} />
            </Route>
            {/* A role being written is a page of its own, with its breadcrumb back to the roles. */}
            <Route path="people/roles/new" element={<LazyRoleEditorPage />} />
            <Route path="people/roles/:id" element={<LazyRoleEditorPage />} />
            <Route path="databases" element={<LazyProjectsPage />} />
            <Route path="databases/new" element={<LazyNewProjectPage />} />
            <Route path="databases/:id" element={<LazyProjectPage />} />
            <Route path="databases/:id/fields" element={<LazyFieldsPage />} />
            <Route path="metabase-layouts" element={<LazyMetabaseLayoutsPage />} />
            <Route path="sign-in" element={<LazySignInPage />} />
            <Route path="public-links" element={<LazyPublicLinksPage />} />
            <Route path="reports" element={<LazyReportsPage />} />
            <Route path="reports/new" element={<LazyReportEditorPage />} />
            <Route path="reports/:id" element={<LazyReportsPage />} />
            <Route path="reports/:id/edit" element={<LazyReportEditorPage />} />
            <Route path="reports/:id/message" element={<LazyReportMessagePage />} />
            <Route path="reports/:id/runs/:runId" element={<LazyReportMessagePage />} />
            <Route path="alerts" element={<LazyAlertsPage />} />
            <Route path="alerts/new" element={<LazyAlertEditorPage />} />
            <Route path="alerts/:id" element={<LazyAlertsPage />} />
            <Route path="alerts/:id/edit" element={<LazyAlertEditorPage />} />
            <Route path="alerts/:id/message" element={<LazyAlertMessagePage />} />
            <Route path="query-log" element={<LazyQueryLogPage />} />
            <Route path="*" element={<NotFound message={t('page.not_found')} />} />
          </Route>
        </Route>
        {LEGACY_ROUTES.map((route) => (
          <Route key={route.from} path={route.from} element={<Redirect to={route.to} />} />
        ))}
        <Route path="*" element={<NotFound message={t('page.not_found')} />} />
      </Route>
    </Route>,
  ),
);

export function App() {
  return <RouterProvider router={router} />;
}
