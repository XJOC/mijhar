import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { User, WrittenRole } from '../../../api/types';
import { t } from '../../../i18n';
import { indexFolders } from './folderIndex';
import { RoleEditorPage } from './RoleEditorPage';
import { useRoleData } from './useRoleData';

vi.mock('./useRoleData', () => ({ useRoleData: vi.fn() }));

const admin: WrittenRole = { id: 1, name: 'admin', is_admin: true, folders: [], databases: [], users: 1 };
const person = (id: number, name: string, role_id: number): User => ({
  id, name, email: `${name}@example.test`, role: 'viewer', role_id, is_active: true, is_linked: false, has_password: true, joined_by_sign_in: false,
});

test('the admin role names the people who hold it, as every other role does', () => {
  vi.mocked(useRoleData).mockReturnValue({
    status: 'ready',
    data: { index: indexFolders([]), databases: [], roles: [admin], users: [person(4, 'Maha', 1), person(5, 'Badr', 2)] },
  });
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/roles/1']}>
        <Routes><Route path="/roles/:id" element={<RoleEditorPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(html).toContain(`>${t('roles.holders')}</dt>`);
  expect(html).toContain('href="/settings/people?focus=4"');
  expect(html).not.toContain('Badr');
});
