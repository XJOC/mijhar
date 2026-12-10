import { expect, test } from 'vitest';

import type { SchemaTable } from '../../../api/types';
import { byName, engineLabel, mostRows, ruleLength } from './dataModel';

function table(name: string, rows: number | null): SchemaTable {
  return { name, approx_rows: rows, columns: [], relations: [] };
}

const tables = [table('view', null), table('b', 10), table('small', 58), table('big', 588000)];

test('the engine is named from the kind', () => {
  expect(engineLabel('mysql')).toBe('MySQL');
  expect(engineLabel('postgres')).toBe('PostgreSQL');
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

test('tables are listed by name, and the given list is left as it was', () => {
  expect(byName(tables).map((item) => item.name)).toEqual(['b', 'big', 'small', 'view']);
  expect(tables[0]?.name).toBe('view');
});
