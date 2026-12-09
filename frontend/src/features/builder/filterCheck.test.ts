import { describe, expect, it } from 'vitest';

import type { BuilderCondition } from '../../api/builder';
import { filterProblems } from './filterCheck';
import { bareDef } from './testDefs';

const column = { table: 'orders', name: 'created_at' };
const filters = [
  { name: 'city', kind: 'text' as const },
  { name: 'min', kind: 'number' as const },
  { name: 'from', kind: 'date' as const },
  { name: 'to', kind: 'date' as const },
];

function problems(condition: BuilderCondition): string[] {
  return filterProblems({ ...bareDef(), conditions: [condition] }, filters).map(
    (p) => `${String(p.condition)}:${p.name}:${p.problem}`,
  );
}

describe('filterProblems', () => {
  it('accepts a text or number filter for filter', () => {
    expect(problems({ column, op: 'filter', filter: 'city' })).toEqual([]);
    expect(problems({ column, op: 'filter', filter: 'min' })).toEqual([]);
  });

  it('refuses a date filter for filter, and a text filter for a date range', () => {
    expect(problems({ column, op: 'filter', filter: 'from' })).toEqual(['0:from:wrong_kind']);
    expect(problems({ column, op: 'filter_range', from: 'city' })).toEqual(['0:city:wrong_kind']);
  });

  it('accepts a date pair, or one side', () => {
    expect(problems({ column, op: 'filter_range', from: 'from', to: 'to' })).toEqual([]);
    expect(problems({ column, op: 'filter_range', to: 'to' })).toEqual([]);
    expect(problems({ column, op: 'filter_month', filter: 'from' })).toEqual([]);
  });

  it('says which filter the dashboard no longer has', () => {
    expect(problems({ column, op: 'filter', filter: 'gone' })).toEqual(['0:gone:missing']);
    expect(problems({ column, op: 'filter_range', from: 'from', to: 'gone' })).toEqual(['0:gone:missing']);
  });

  it('ignores conditions that use no filter', () => {
    expect(problems({ column, op: 'null' })).toEqual([]);
  });
});
