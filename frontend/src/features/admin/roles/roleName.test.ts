import { expect, test } from 'vitest';

import { nameError } from './roleName';

test('a taken name and the ready-made names are refused, in any case', () => {
  expect(nameError('Sales', ['sales'])).toBe('roles.name_taken');
  expect(nameError('  ADMIN ', [])).toBe('roles.name_taken');
  expect(nameError('مدير', [])).toBe('roles.name_taken');
  expect(nameError('Viewer', [])).toBe('roles.name_taken');
});

test('a name is 60 characters at most', () => {
  expect(nameError('x'.repeat(60), [])).toBeNull();
  expect(nameError('x'.repeat(61), [])).toBe('roles.name_long');
});

test('an empty name is not an error yet', () => {
  expect(nameError('   ', ['sales'])).toBeNull();
});
