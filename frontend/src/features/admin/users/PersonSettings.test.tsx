import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { User, WrittenRole } from '../../../api/types';
import { t } from '../../../i18n';
import { PersonSettings, type PersonSettingsProps } from './PersonSettings';

const USER: User = { id: 2, email: 'a@x.com', name: 'Ana', role: 'viewer', role_id: 4, is_active: true, is_linked: false, has_password: false, joined_by_sign_in: false };
const ROLE: WrittenRole = { id: 4, is_admin: false, name: 'Staff', folders: [], databases: [], users: 1 };

function render(user: Partial<User> = {}, props: Partial<PersonSettingsProps> = {}): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <PersonSettings
          user={{ ...USER, ...user }} isSelf={false} roles={[ROLE]} gives="Sees the shop" asked={false} added={false}
          showAccess={() => undefined} {...props}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('access can be inspected for both locked administrator roles and ordinary roles', () => {
  const regular = render();
  expect(regular).toContain(t('users.show_access'));
  expect(regular).toContain(t('users.open_role'));
  expect(regular).toContain('Sees the shop');
  const admin = render({ role: 'admin' }, { roles: [{ ...ROLE, is_admin: true }] });
  expect(admin).toContain('aria-haspopup="dialog"');
  expect(admin).not.toContain(t('users.open_role'));
  expect(render({}, { roles: [] })).not.toContain(t('users.show_access'));
});

test('the password line says whether there is one and offers what fits', () => {
  expect(render()).toContain(t('users.set_password'));
  const set = render({ has_password: true });
  expect(set).toContain(t('users.change_password'));
  expect(set).not.toContain(t('users.set_password'));
});

test('only a linked person has a sign-in to unlink', () => {
  expect(render()).not.toContain(t('users.linked'));
  const linked = render({ is_linked: true });
  expect(linked).toContain(t('users.linked'));
  expect(linked).toContain(t('users.unlink'));
});

test('an account is turned off, and on again, from one button', () => {
  expect(render()).toContain(t('users.deactivate'));
  const off = render({ is_active: false });
  expect(off).toContain(t('users.activate'));
  expect(off).toContain(t('users.inactive'));
});

test('your own role, account and sign-in are locked with the reason in place of each control', () => {
  const html = render({ is_linked: true, has_password: true }, { isSelf: true });
  expect(html).not.toContain('<select');
  expect(html).not.toContain(`>${t('users.deactivate')}<`);
  expect(html).not.toContain(`>${t('users.unlink')}<`);
  expect(html).toContain(t('users.self_locked'));
  expect(html).toContain(t('users.unlink_self_locked'));
  // Your own password is yours to change.
  expect(html).toContain(t('users.change_password'));
});

test('a person added a moment ago opens on what is still to do', () => {
  expect(render({}, { added: true })).toContain(t('users.added'));
  expect(render()).not.toContain(t('users.added'));
});
