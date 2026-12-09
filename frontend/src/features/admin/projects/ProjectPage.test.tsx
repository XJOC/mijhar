import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { adminKeys } from '../adminQueries';
import { ProjectPage } from './ProjectPage';

test('a project missing from the list links back home without asking for a refresh', () => {
  const client = new QueryClient();
  client.setQueryData(adminKeys.projects, []);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/settings/databases/7']}>
        <Routes>
          <Route path="/settings/databases/:id" element={<ProjectPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(html).toContain(t('state.not_found'));
  expect(html).not.toContain(t('errors.not_found'));
  expect(html).toContain('href="/"');
});
