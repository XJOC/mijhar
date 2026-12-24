import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { User, WrittenRole } from '../../../api/types';
import { t } from '../../../i18n';
import { UsersPage } from './UsersPage';
import { UserRow } from './UserRow';

const USER: User = { id: 2, email: 'a@x.com', name: 'Ana', role: 'viewer', role_id: 4, is_active: true, is_linked: true, has_password: false, joined_by_sign_in: false };

function render(user: User, roles: WrittenRole[] = [], isSelf = false): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <table>
          <tbody>
            <UserRow user={user} isSelf={isSelf} roles={roles} showAccess={() => undefined} gives={undefined} focused={false} />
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

vi.mock('../roles/useRoleData', () => ({
  useRoleData: () => ({
    status: 'ready',
    data: { roles: [], users: [USER], databases: [], index: { nodes: new Map(), roots: [], ids: [] } },
  }),
}));

test('the phone add action has a touch target and the table can scroll by keyboard', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><UsersPage /></MemoryRouter>
    </QueryClientProvider>,
  );
  expect(html).toContain('max-phone:[&amp;_button:not(dialog_button)]:min-h-11');
  expect(html).toMatch(/<button[^>]*type="submit"/);
  expect(html).toContain(`aria-label="${t('users.list')}"`);
  expect(html).toMatch(/<div[^>]*tabindex="0"[^>]*overflow-x-auto/i);
});

test('a long person name is isolated and can wrap independently of the status', () => {
  const name = 'Example'.repeat(12);
  const html = render({ ...USER, name });
  expect(html).toContain(`<bdi class="wrap-anywhere">${name}</bdi>`);
  expect(html).toContain('max-[320px]:flex-col');
});

test('the mark beside your own name moves to the next line whole', () => {
  expect(render(USER, [], true)).toMatch(new RegExp(`<span class="[^"]*whitespace-nowrap[^"]*">\\(${t('users.self')}\\)</span>`));
});
