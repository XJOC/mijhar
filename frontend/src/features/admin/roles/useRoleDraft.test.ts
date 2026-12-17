import { expect, test } from 'vitest';

import { grantsOf, NO_GRANTS, roleInput } from './grants';
import { INDEX } from './testTree';
import { roleDatabases } from './useRoleData';
import { withDatabase, type TreeDraft } from './useRoleDraft';

const visible = { id: 1, name: 'Sales', kind: 'mysql' as const, is_active: true };
const hidden = { ...visible, id: 2, name: 'Stock' };
const legacy = { ...visible, id: 3, name: 'Archive', is_active: false };
const projects = [visible, hidden, legacy];
const tree = [{ ...visible, field_scope: 'all' as const, builder_only: false }, legacy];
const empty: TreeDraft = { grants: NO_GRANTS, view: 'all', open: new Map(), touched: new Set() };

test('the admin list names unavailable sources without adding them to the tree or granting them', () => {
  const { databases, editableDatabases } = roleDatabases(tree, projects, []);
  expect(databases).toContainEqual({ ...hidden, field_suspended: true });
  expect(tree).toHaveLength(2);
  expect(editableDatabases).toEqual(new Set([3]));
  for (const id of [1, 2, 99]) {
    expect(withDatabase(empty, id, 'sql', editableDatabases)).toBe(empty);
  }
});

test('a protected snapshot survives level changes, removal and edits to a legacy database', () => {
  const databases = [
    { project_id: 1, field_scope: 'selected' as const, builder_only: true },
    { project_id: 2, field_scope: 'all' as const, builder_only: false },
  ];
  const draft = { ...empty, grants: grantsOf({ folders: [], databases }) };
  for (const level of ['no', 'sql', 'builder'] as const) {
    for (const id of [1, 2]) expect(withDatabase(draft, id, level)).toBe(draft);
  }
  const changed = withDatabase(draft, 3, 'sql', new Set([3]));
  expect(roleInput(INDEX, 'Edited', changed.grants).databases).toStrictEqual([...databases, { project_id: 3 }]);
});

test('an empty tree keeps admin names and saved scopes separate', () => {
  const { databases, editableDatabases } = roleDatabases([], [hidden], []);
  expect(databases).toEqual([{ ...hidden, field_suspended: true }]);
  expect(editableDatabases.size).toBe(0);
});

test('a protected role locks a stale legacy row and retains an unlisted grant by id', () => {
  const role = {
    id: 5, name: 'Sales', is_admin: false, users: 0, folders: [],
    databases: [1, 4].map((project_id) => ({ project_id, field_scope: 'selected' as const, builder_only: true })),
  };
  const { databases, editableDatabases } = roleDatabases([visible], [visible], [role]);
  expect(databases).toContainEqual({ ...visible, field_suspended: true });
  expect(databases.find((db) => db.id === 4)).toMatchObject({ name: '4', field_suspended: true });
  expect(editableDatabases.size).toBe(0);
  expect(roleInput(INDEX, role.name, grantsOf(role)).databases).toStrictEqual(role.databases);
});
