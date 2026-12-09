import { expect, test } from 'vitest';

import { databasesRead, mixedDatabaseName } from './cardDatabase';

const databases = [
  { id: 1, name: 'Shop' },
  { id: 2, name: 'Analytics' },
];

test('a board of several databases names each card’s own', () => {
  expect(mixedDatabaseName(2, [1, 2], databases)).toBe('Analytics');
  expect(mixedDatabaseName(1, [1, 2], databases)).toBe('Shop');
});

test('a board of one database names none, and a text card reads none', () => {
  expect(mixedDatabaseName(1, [1], databases)).toBeNull();
  expect(mixedDatabaseName(null, [1, 2], databases)).toBeNull();
  expect(mixedDatabaseName(3, [1, 3], databases)).toBeNull();
});

test('the databases of a board are listed once each, text cards aside', () => {
  expect(databasesRead([{ project_id: 2 }, { project_id: null }, { project_id: 1 }, { project_id: 2 }])).toEqual([2, 1]);
});
