import { BrowserRouter, Route, Routes } from 'react-router';

import { EmptyState } from './components/EmptyState';
import { AuthGuard } from './features/auth/AuthGuard';
import { LoginPage } from './features/auth/LoginPage';
import { LogoutButton } from './features/auth/LogoutButton';
import { t } from './i18n';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<AuthGuard />}>
          <Route
            index
            element={
              <>
                <EmptyState message={t('page.home')} />
                <LogoutButton />
              </>
            }
          />
          <Route path="*" element={<EmptyState message={t('page.not_found')} />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
