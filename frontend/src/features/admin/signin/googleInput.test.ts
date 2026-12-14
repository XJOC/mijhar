import { expect, test } from 'vitest';

import { validClientField } from './googleInput';

test('client fields accept the same visible ASCII range and length as the server', () => {
  expect(validClientField('client.apps.googleusercontent.com')).toBe(true);
  expect(validClientField('!~'.repeat(256))).toBe(true);
  for (const text of ['', 'space here', 'line\nbreak', 'x'.repeat(513), 'مجهر']) {
    expect(validClientField(text)).toBe(false);
  }
});
