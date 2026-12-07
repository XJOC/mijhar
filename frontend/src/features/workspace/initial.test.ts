import { expect, test } from 'vitest';

import { initialOf } from './initial';

test('the Arabic article is skipped', () => {
  expect(initialOf('المتجر الإلكتروني')).toBe('م');
  expect(initialOf('مبيعات')).toBe('م');
});

test('an empty name falls back, and Latin letters are capitalized', () => {
  expect(initialOf('  ', 'admin@example.com')).toBe('A');
  expect(initialOf('ال')).toBe('ا');
});
