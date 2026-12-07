import { BrowserRouter, Route, Routes } from 'react-router';

import { EmptyState } from './components/EmptyState';
import { AuthGuard } from './features/auth/AuthGuard';
import { LoginPage } from './features/auth/LoginPage';
import { DashboardPage } from './features/dashboards/DashboardPage';
import { TablesPage } from './features/explorer/TablesPage';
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
          <Route path="*" element={<EmptyState message={t('page.not_found')} />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
