import { expect, test } from 'vitest';

import type { Project, SchemaTable } from '../../../api/types';
import { engineLabel, engineOf, largestTables, mostRows, ruleLength, summarize } from './dataModel';

function table(name: string, rows: number | null): SchemaTable {
  return { name, approx_rows: rows, columns: [], relations: [] };
}

const tables = [table('b', 10), table('a', 10), table('big', 588000), table('view', null), table('mid', 4200), table('small', 58)];

test('the three largest tables lead the summary, views never', () => {
  expect(summarize(tables)).toEqual({ tableCount: 6, largest: ['big', 'mid', 'small'] });
});

test('a tie in rows goes by name, and a view comes last', () => {
  expect(largestTables(tables).map((item) => item.name)).toEqual(['big', 'mid', 'small', 'a', 'b', 'view']);
});

test('a database with fewer than three tables lists what it has', () => {
  expect(summarize([table('only', 5)])).toEqual({ tableCount: 1, largest: ['only'] });
  expect(summarize([])).toEqual({ tableCount: 0, largest: [] });
});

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
