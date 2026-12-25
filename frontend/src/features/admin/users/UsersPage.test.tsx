import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { User } from '../../../api/types';
import { t } from '../../../i18n';
import { UsersPage } from './UsersPage';

const person = (id: number, name: string): User => ({ id, email: `${name}@x.com`, name, role: 'viewer', role_id: 4, is_active: true, is_linked: true, has_password: false, joined_by_sign_in: false });
const role = { id: 4, is_admin: false, name: 'Staff', folders: [], databases: [], users: 2 };

vi.mock('../roles/useRoleData', () => ({
  useRoleData: () => ({
    status: 'ready',
    data: { roles: [role], users: [person(2, 'Ana'), person(3, 'Basma')], databases: [], index: { nodes: new Map(), roots: [], ids: [] } },
  }),
}));

function render(address = '/settings/people'): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[address]}>
        <UsersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('the page opens on the people, closed, with one way to add another', () => {
  const html = render();
  expect(html).toContain(`aria-label="${t('users.list')}"`);
  expect(html.match(/aria-expanded="false"/g)).toHaveLength(2);
  expect(html).not.toContain('aria-expanded="true"');
  // The form comes with a press on the button, so no field stands over the list before.
  expect(html).not.toContain('<input');
  expect(html.split(t('users.add'))).toHaveLength(2);
});

test.each(['focus', 'user'])('a link with ?%s= opens the settings of that person alone', (param) => {
  const html = render(`/settings/people?${param}=3`);
  expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
  expect(html.indexOf('aria-expanded="true"')).toBeGreaterThan(html.indexOf('Ana'));
  expect(html).toContain('<select');
});

test('every button has a touch target on phones', () => {
  expect(render()).toContain('max-phone:[&amp;_button:not(dialog_button)]:min-h-11');
});
