import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { User, WrittenRole } from '../../../api/types';
import { t } from '../../../i18n';
import { UserRow } from './UserRow';

const USER: User = { id: 2, email: 'a@x.com', name: 'Ana', role: 'viewer', role_id: 4, is_active: true, is_linked: true, has_password: false, joined_by_sign_in: false };

function render(user: User, roles: WrittenRole[] = []): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <table>
          <tbody>
            <UserRow user={user} isSelf={false} roles={roles} showAccess={() => undefined} gives={undefined} focused={false} />
          </tbody>
        </table>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('a person who joined by signing in carries a small hint under the name', () => {
  expect(render({ ...USER, joined_by_sign_in: true })).toContain(t('users.joined_by_sign_in'));
});

test('a person an admin added carries none', () => {
  expect(render(USER)).not.toContain(t('users.joined_by_sign_in'));
});

test('access can be inspected for both locked administrator roles and ordinary roles', () => {
  const role = { id: USER.role_id, is_admin: false, name: 'Staff', folders: [], databases: [], users: 1 };
  const regular = render(USER, [role]);
  expect(regular).toContain(t('users.show_access'));
  expect(regular).toContain(t('users.open_role'));
  const admin = render({ ...USER, role: 'admin' }, [{ ...role, is_admin: true }]);
  expect(admin).toContain('aria-haspopup="dialog"');
  expect(admin).not.toContain(t('users.open_role'));
  expect(render(USER)).not.toContain(t('users.show_access'));
});
