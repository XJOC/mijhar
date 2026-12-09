import { expect, test } from 'vitest';

import type { Project, SchemaTable } from '../../../api/types';
import type { RecentView } from '../../../api/navigation';
import type { WorkspaceProject } from '../../../api/types';
import { engineLabel, engineOf, entryDatabase, mostRows, ruleLength } from './dataModel';

function table(name: string, rows: number | null): SchemaTable {
  return { name, approx_rows: rows, columns: [], relations: [] };
}

const tables = [table('b', 10), table('big', 588000), table('view', null), table('small', 58)];

test('the engine is named from the kind', () => {
  expect(engineLabel('mysql')).toBe('MySQL');
  expect(engineLabel('postgres')).toBe('PostgreSQL');
});

test('a viewer has no project list, so no engine', () => {
  const list = [{ id: 4, kind: 'mysql' } as Project];
  expect(engineOf(list, 4)).toBe('MySQL');
  expect(engineOf(list, 5)).toBeNull();
  expect(engineOf(undefined, 4)).toBeNull();
});

test('the rule is on a log scale against the largest table', () => {
  expect(ruleLength(588000, 588000)).toBe(1);
  expect(ruleLength(58, 588000)).toBeGreaterThan(0.2);
  expect(ruleLength(58, 588000)).toBeLessThan(ruleLength(5880, 588000));
  expect(ruleLength(0, 588000)).toBe(0);
  expect(ruleLength(null, 588000)).toBe(0);
  expect(ruleLength(5, 0)).toBe(0);
});

test('the most rows ignores tables with no estimate', () => {
  expect(mostRows(tables)).toBe(588000);
  expect(mostRows([table('v', null)])).toBe(0);
});

function database(id: number, name: string): WorkspaceProject {
  return { id, name, slug: name, can_browse_tables: true, folders: [] };
}

const at = '2026-12-09 10:00:00';

test('/data opens the only database, or the one a table was last opened from, or the first by name', () => {
  const two = [database(1, 'Warehouse'), database(2, 'Shop')];
  expect(entryDatabase([database(5, 'Only')], undefined)).toBe(5);
  expect(entryDatabase(two, undefined)).toBe(2);
  const recent: RecentView[] = [
    { kind: 'dashboard', id: 9, title: 'D', project_id: 2, folder_id: 1, viewed_at: at },
    { kind: 'table', project_id: 7, table: 'gone', viewed_at: at },
    { kind: 'table', project_id: 1, table: 'orders', viewed_at: at },
    { kind: 'table', project_id: 2, table: 'items', viewed_at: at },
  ];
  expect(entryDatabase(two, recent)).toBe(1);
  expect(entryDatabase([], recent)).toBeNull();
});
