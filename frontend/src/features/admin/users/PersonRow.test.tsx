import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { User } from '../../../api/types';
import { t } from '../../../i18n';
import { personNotes, PersonRow } from './PersonRow';

const USER: User = { id: 2, email: 'a@x.com', name: 'Ana', role: 'viewer', role_id: 4, is_active: true, is_linked: true, has_password: false, joined_by_sign_in: false };

function render(user: User, { isSelf = false, open = false } = {}): string {
  return renderToStaticMarkup(
    <PersonRow user={user} isSelf={isSelf} role="Staff" gives="Sees everything" open={open} added={false} onToggle={() => undefined}>
      <p>settings</p>
    </PersonRow>,
  );
}

test('a row is one button that says whether the settings under it are open', () => {
  const closed = render(USER);
  expect(closed).toMatch(/<button[^>]*aria-expanded="false"/);
  expect(closed).not.toContain('settings</p>');
  const open = render(USER, { open: true });
  expect(open).toMatch(/<button[^>]*aria-expanded="true"/);
  expect(open).toContain('settings</p>');
  const controls = /aria-controls="([^"]+)"/.exec(open)?.[1] ?? '';
  expect(open).toContain(`id="${controls}"`);
});

test('only what is out of the ordinary is noted beside a name', () => {
  expect(personNotes(USER)).toEqual([]);
  expect(personNotes({ ...USER, is_linked: false, has_password: true })).toEqual([]);
  expect(personNotes({ ...USER, is_linked: false })).toEqual(['users.no_password']);
  expect(personNotes({ ...USER, joined_by_sign_in: true })).toEqual(['users.joined_by_sign_in']);
  expect(personNotes({ ...USER, is_active: false })).toEqual(['users.inactive']);
  expect(render({ ...USER, joined_by_sign_in: true })).toContain(t('users.joined_by_sign_in'));
});

test('a long person name is isolated and can wrap', () => {
  const name = 'Example'.repeat(12);
  expect(render({ ...USER, name })).toContain(`<bdi class="wrap-anywhere">${name}</bdi>`);
});

test('a person without a name goes by the email, written once', () => {
  const html = render({ ...USER, name: '' });
  expect(html.split(USER.email)).toHaveLength(2);
  expect(render(USER)).toContain(USER.email);
});

test('the mark beside your own name moves to the next line whole', () => {
  expect(render(USER, { isSelf: true })).toMatch(new RegExp(`<span class="[^"]*whitespace-nowrap[^"]*">\\(${t('users.self')}\\)</span>`));
});
