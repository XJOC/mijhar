import { describe, expect, test } from 'vitest';

import { accessMap, accessOf, grantsOf, normalized, roleInput, sameGrants } from './grants';
import { grants, INDEX } from './testTree';

describe('the access a folder inherits', () => {
  const access = accessMap(INDEX, grants({ 1: 'view', 11: 'build' }).folders);
  const of = (id: number) => accessOf(access, id);

  test('a grant holds for everything under it, from the nearest folder that gives it', () => {
    expect(of(1)).toMatchObject({ level: 'view', above: 'no', source: 1 });
    expect(of(12)).toMatchObject({ level: 'view', above: 'view', source: 1 });
    expect(of(11)).toMatchObject({ level: 'build', above: 'view', source: 11 });
    expect(of(112)).toMatchObject({ level: 'build', above: 'build', source: 11 });
    expect(of(2)).toMatchObject({ level: 'no', source: null });
  });

  test('a folder knows whether something under it is granted', () => {
    expect(of(1).grantBelow).toBe(true);
    expect(of(11).grantBelow).toBe(false);
    expect(accessOf(accessMap(INDEX, grants({ 111: 'view' }).folders), 1)).toMatchObject({ level: 'no', grantBelow: true });
  });
});

test('only what adds to a grant above it is stored', () => {
  const kept = normalized(INDEX, grants({ 1: 'view', 12: 'view', 11: 'build', 111: 'view', 112: 'build', 99: 'view' }, [2]));
  expect([...kept.folders]).toEqual([
    [1, 'view'],
    [11, 'build'],
  ]);
  expect([...kept.databases]).toEqual([2]);
});

test('two sets of grants that open the same are the same', () => {
  expect(sameGrants(INDEX, grants({ 1: 'view' }), grants({ 1: 'view', 12: 'view' }))).toBe(true);
  expect(sameGrants(INDEX, grants({ 1: 'view' }), grants({ 1: 'build' }))).toBe(false);
  expect(sameGrants(INDEX, grants({}, [1]), grants({}, [2]))).toBe(false);
});

test('a role is read from the server and sent back trimmed and normalized', () => {
  const read = grantsOf({
    folders: [
      { folder_id: 11, can_build: true },
      { folder_id: 2, can_build: false },
    ],
    databases: [{ project_id: 1 }],
  });
  expect(roleInput(INDEX, '  Sales ', read)).toEqual({
    name: 'Sales',
    folders: [
      { folder_id: 11, can_build: true },
      { folder_id: 2, can_build: false },
    ],
    databases: [{ project_id: 1 }],
  });
});

test('a builder-only database survives a role edit and differs from an original full grant', () => {
  const input = { folders: [], databases: [{ project_id: 1, builder_only: true }, { project_id: 2 }] };
  const read = grantsOf(input);
  expect(roleInput(INDEX, 'Staff', read)).toEqual({ name: 'Staff', ...input });
  expect(sameGrants(INDEX, read, grants({}, [1, 2]))).toBe(false);
  expect(sameGrants(INDEX, read, grantsOf(input))).toBe(true);
});

test('protected grants round trip with explicit levels alongside legacy grants', () => {
  const databases = [
    { project_id: 1, field_scope: 'selected' as const, builder_only: true },
    { project_id: 2, field_scope: 'all' as const, builder_only: false },
    { project_id: 3, field_scope: 'all' as const, builder_only: true },
    { project_id: 4 },
  ];
  const read = grantsOf({ folders: [], databases });
  expect(roleInput(INDEX, 'Sales', read).databases).toStrictEqual(databases);
  expect(sameGrants(INDEX, read, { ...read, scopes: new Map(read.scopes).set(1, 'all') })).toBe(false);
  expect(sameGrants(INDEX, read, { ...read, scopes: new Map() })).toBe(false);
  expect(sameGrants(INDEX, read, grantsOf({ folders: [], databases: [...databases].reverse() }))).toBe(true);
});
