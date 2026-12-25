import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { WrittenRole } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { indexFolders } from './folderIndex';
import { RolesPage } from './RolesPage';
import { quoted } from './sentence';
import { useRoleData } from './useRoleData';

vi.mock('./useRoleData', () => ({ useRoleData: vi.fn() }));

const name = 'Reviewer'.repeat(8);
const email = 'member'.repeat(8) + '@example.test';
const written: WrittenRole = { id: 9, name, is_admin: false, folders: [], databases: [], users: 1 };
const admin: WrittenRole = { id: 1, name: 'admin', is_admin: true, folders: [], databases: [], users: 0 };

function show(roles: WrittenRole[], deleted?: string) {
  vi.mocked(useRoleData).mockReturnValue({
    status: 'ready',
    data: {
      index: indexFolders([]), databases: [], roles,
      users: roles.includes(written) ? [{
        id: 1, name: '', email, role: 'viewer', role_id: 9, is_active: true,
        is_linked: false, has_password: true, joined_by_sign_in: false,
      }] : [],
    },
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[{ pathname: '/', state: { deleted } }]}><RolesPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

test.each([['none is written', [admin], 'roles.first'], ['there are some', [admin, written], 'roles.new']] as const)('the way to write a role is offered once, with room for wrapped words on phones, when %s', (_when, roles, words) => {
  const links = show([...roles]).match(/<a [^>]*href="\/settings\/people\/roles\/new"[^>]*>.*?<\/a>/g) ?? [];
  expect(links).toHaveLength(1);
  expect(links[0]).toContain(t(words));
  expect(links[0]).toContain('max-phone:min-h-11');
  expect(links[0]).toContain('max-phone:whitespace-normal');
});

test('a row is one link to the role, with what it gives and who holds it, and nothing else to press', () => {
  const html = show([admin, written]);
  const list = html.slice(html.indexOf('<ul'));
  expect(list).toContain('href="/settings/people/roles/9"');
  expect(list).toContain(`>${name}</a>`);
  expect(list).toContain(t('roles.say.nothing'));
  expect(list).toContain(plural('roles.people', 1, '1'));
  expect(list).toContain(email);
  expect(list).not.toContain('<button');
  expect(html).toContain('wrap-anywhere');
});

test('the ready-made role stands after the written ones and says that it stays as it is', () => {
  const html = show([admin, written]);
  expect(html.indexOf('/roles/9"')).toBeLessThan(html.indexOf('/roles/1"'));
  expect(html.split(t('roles.ready_note'))).toHaveLength(2);
});

test('a role deleted on its own page is named over the list', () => {
  expect(show([admin])).not.toContain('tabindex="-1"');
  expect(show([admin], 'Sales')).toContain(fill(t('roles.deleted'), { name: quoted('Sales') }));
});
