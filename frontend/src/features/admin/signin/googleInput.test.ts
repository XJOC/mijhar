import { expect, test } from 'vitest';

import { clientErrors, validClientField } from './googleInput';

test('client fields accept the same visible ASCII range and length as the server', () => {
  expect(validClientField('client.apps.googleusercontent.com')).toBe(true);
  expect(validClientField('!~'.repeat(256))).toBe(true);
  for (const text of ['', 'space here', 'line\nbreak', 'x'.repeat(513), 'مجهر']) {
    expect(validClientField(text)).toBe(false);
  }
});

test('a client is refused under the field that is wrong, and an empty one is asked for', () => {
  expect(clientErrors({ id: 'client.apps', secret: 'shh' })).toEqual({});
  expect(clientErrors({ id: '', secret: 'two words' })).toEqual({ id: 'form.required', secret: 'signin.client_invalid' });
});
