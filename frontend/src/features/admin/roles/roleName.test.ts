import { expect, test } from 'vitest';

import { nameError } from './roleName';

test('a taken name and the admin role’s names are refused, in any case', () => {
  expect(nameError('Sales', ['sales'])).toBe('roles.name_taken');
  expect(nameError('  ADMIN ', [])).toBe('roles.name_taken');
  expect(nameError('مدير', [])).toBe('roles.name_taken');
  // "مشاهد" is an ordinary role now, taken only while one holds the name.
  expect(nameError('Viewer', [])).toBeNull();
});

test('a name is 60 characters at most', () => {
  expect(nameError('x'.repeat(60), [])).toBeNull();
  expect(nameError('x'.repeat(61), [])).toBe('roles.name_long');
});

test('an empty name is not an error yet', () => {
  expect(nameError('   ', ['sales'])).toBeNull();
});
