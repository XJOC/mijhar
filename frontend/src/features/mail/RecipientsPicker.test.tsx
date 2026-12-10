import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { Me, User } from '../../api/types';
import { t } from '../../i18n';
import { RecipientsPicker } from './RecipientsPicker';

const ME: Me = { id: 1, email: 'badr@x.test', name: 'بدر', role: 'admin' };
const USERS: User[] = [
  { id: 1, email: 'badr@x.test', name: 'بدر', role: 'admin', role_id: 1, is_active: true, is_linked: true, has_password: true, joined_by_sign_in: false },
  { id: 2, email: 'noura@x.test', name: 'نورة', role: 'viewer', role_id: 2, is_active: true, is_linked: true, has_password: true, joined_by_sign_in: false },
];

function draw(selected: number[]): string {
  return renderToStaticMarkup(<RecipientsPicker users={USERS} me={ME} selected={selected} onChange={() => undefined} eligibility={() => ({ ok: true })} folderName="المبيعات" />);
}

test('the chosen are rows with the name, the email in LTR mono and a remove button; the admin is marked as the reader', () => {
  const html = draw([1, 2]);
  expect(html).toContain('بدر');
  expect(html).toContain(t('mail.you'));
  expect(html).toContain('dir="ltr"');
  expect(html).toContain('noura@x.test');
  expect(html).toContain('aria-label="إزالة نورة من المستلمين"');
});

test('with nobody chosen it says so and asks for one', () => {
  expect(draw([])).toContain(t('mail.recipients_none'));
});

test('the box is a combobox that owns its list', () => {
  const html = draw([]);
  expect(html).toContain('role="combobox"');
  expect(html).toContain('aria-autocomplete="list"');
});

test('at 50 people the box is off and says why', () => {
  const many = Array.from({ length: 50 }, (_, index) => index + 1);
  const html = draw(many);
  expect(html).toContain('disabled=""');
  expect(html).toContain(t('mail.limit'));
});
