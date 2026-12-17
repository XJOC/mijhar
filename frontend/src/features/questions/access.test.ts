import { expect, test } from 'vitest';

import type { WorkspaceDatabase } from '../../api/types';
import { authorable, usesDatabase } from './access';

test('only legacy and full scopes allow authoring', () => {
  expect(authorable({})).toBe(true);
  expect(authorable({ field_scope: 'all' })).toBe(true);
  expect(authorable({ field_scope: 'selected' })).toBe(false);
});

test('a saved question needs its own source even when another grant allows authoring', () => {
  const databases: WorkspaceDatabase[] = [
    { id: 1, name: 'A', kind: 'mysql', is_active: true, field_scope: 'selected', builder_only: true },
    { id: 2, name: 'B', kind: 'mysql', is_active: true, field_scope: 'all', builder_only: true },
    { id: 3, name: 'C', kind: 'sqlite', is_active: true },
  ];
  expect(usesDatabase(false, databases, 1)).toBe(false);
  expect(usesDatabase(false, databases, 2)).toBe(true);
  expect(usesDatabase(false, databases, 3)).toBe(true);
  expect(usesDatabase(false, databases, 4)).toBe(false);
  expect(usesDatabase(true, [], 4)).toBe(true);
});
