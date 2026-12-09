import { expect, test } from 'vitest';

import { startingDatabase } from './startingDatabase';

const databases = [
  { id: 1, name: 'Warehouse', is_active: true },
  { id: 2, name: 'Archive', is_active: false },
  { id: 3, name: 'Shop', is_active: true },
];

test('starts on the last database used while it exists', () => {
  expect(startingDatabase(databases, 1)).toBe(1);
  expect(startingDatabase(databases, 2)).toBe(2);
});

test('else on the first by name that is on', () => {
  expect(startingDatabase(databases, null)).toBe(3);
  expect(startingDatabase(databases, 9)).toBe(3);
  expect(startingDatabase([databases[1] as (typeof databases)[number]], null)).toBe(2);
});

test('with no database there is none to start on', () => {
  expect(startingDatabase([], 1)).toBeNull();
});
