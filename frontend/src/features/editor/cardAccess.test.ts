import { expect, test } from 'vitest';

import type { WorkspaceDatabase } from '../../api/types';
import { bareDef } from '../builder/testDefs';
import { cardAccess, cardDatabases } from './cardAccess';
import { startingDatabase } from './startingDatabase';

const selected: WorkspaceDatabase = { id: 1, name: 'A', kind: 'mysql', is_active: true, field_scope: 'selected', builder_only: true };
const full: WorkspaceDatabase = { id: 2, name: 'B', kind: 'mysql', is_active: true, field_scope: 'all', builder_only: false };

test('a remembered source and a table link cannot reselect a browse-only database', () => {
  const choices = cardDatabases([selected, full]);
  expect(choices).toEqual([full]);
  expect(choices.find((db) => db.id === selected.id)).toBeUndefined();
  expect(startingDatabase(choices, selected.id)).toBe(full.id);
  expect(startingDatabase(cardDatabases([selected]), selected.id)).toBeNull();
});

test('a saved definition cannot grant query access on a selected source', () => {
  const databases = [selected, full];
  expect(cardAccess(false, { project_id: selected.id, builder: bareDef() }, databases)).toBe('looks');
  expect(cardAccess(false, { project_id: selected.id, builder: null }, databases)).toBe('looks');
  expect(cardAccess(false, { project_id: full.id, builder: null }, databases)).toBe('uses');
});

test('full scope keeps the existing builder and engine restrictions', () => {
  const builder = { ...full, builder_only: true };
  const legacy: WorkspaceDatabase = { id: 3, name: 'C', kind: 'sqlite', is_active: true };
  expect(cardDatabases([selected, builder, legacy, { ...builder, id: 4, kind: 'postgres' }])).toEqual([builder, legacy]);
  expect(cardAccess(false, { project_id: builder.id, builder: bareDef() }, [builder])).toBe('uses');
  expect(cardAccess(false, { project_id: builder.id, builder: null }, [builder])).toBe('looks');
});
