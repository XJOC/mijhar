import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { User, WrittenRole } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { indexFolders } from './folderIndex';
import { RoleLines } from './RoleLines';
import { quoted } from './sentence';
import { HolderList } from './SideColumn';

const role: WrittenRole = { id: 9, name: 'Sales', is_admin: false, folders: [], databases: [], users: 0 };
const holder: User = {
  id: 1, name: 'Sara', email: 'sara@example.test', role: 'viewer', role_id: 9, is_active: true,
  is_linked: false, has_password: true, joined_by_sign_in: false,
};

function show(holders: User[]) {
  const data = { index: indexFolders([]), databases: [], roles: [role], users: holders };
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><RoleLines data={data} role={role} holders={holders} allowLeave={vi.fn()} /></MemoryRouter>
    </QueryClientProvider>,
  );
}

test('a role nobody holds can be deleted from its page', () => {
  expect(show([])).toContain(`>${t('roles.confirm_yes')}</button>`);
});

test('a role someone holds says why it cannot be deleted in the place of the button', () => {
  const html = show([holder]);
  expect(html).toContain(fill(plural('roles.refuse', 1, '1'), { name: quoted('Sales') }));
  expect(html).not.toContain(t('roles.confirm_yes'));
});

test('the first six holders are named, and a button stands for the rest', () => {
  const people = Array.from({ length: 9 }, (_, index): User => ({ ...holder, id: index + 1, name: `P${String(index + 1)}` }));
  const names = (count: number) => renderToStaticMarkup(<MemoryRouter><HolderList holders={people.slice(0, count)} /></MemoryRouter>);
  expect(names(9)).toMatch(new RegExp(`<button[^>]*>${plural('roles.holders_more', 3, '3')}<`));
  expect(names(9)).toContain('>P6</a>');
  expect(names(9)).not.toContain('>P7</a>');
  expect(names(6)).not.toContain('<button');
});

test('sharing with the assistant is set on the role it belongs to', () => {
  const html = show([holder]);
  expect(html).toContain(t('assistant.policy_hint'));
  expect(html).toMatch(new RegExp(`aria-haspopup="dialog"[^>]*>${t('assistant.set_policy')}</button>`));
});
