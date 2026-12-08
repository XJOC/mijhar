import { describe, expect, it } from 'vitest';

import type { QueryResult } from '../../api/types';
import { readValueList } from '../dashboards/valueList';
import { columnRoles, previewBody, previewRows, PREVIEW_ROWS } from './previewValues';

function listOf(result: QueryResult) {
  const read = readValueList(result);
  if (!read.ok) {
    throw new Error('expected a list');
  }
  return read.list;
}

describe('previewBody', () => {
  it('sends the SQL with no dashboard filters, which a values query cannot use', () => {
    expect(previewBody('SELECT 1')).toEqual({ sql: 'SELECT 1', filters: [], values: {} });
  });
});

describe('columnRoles', () => {
  it('names the one column as both sent and shown', () => {
    expect(columnRoles(['city'])).toEqual({ sent: 'city', shown: null });
  });

  it('names the first column as sent and the second as shown', () => {
    expect(columnRoles(['id', 'name'])).toEqual({ sent: 'id', shown: 'name' });
  });

  it('names none for any other count', () => {
    expect(columnRoles([])).toBeNull();
    expect(columnRoles(['a', 'b', 'c'])).toBeNull();
  });
});

describe('previewRows', () => {
  const rows = Array.from({ length: 12 }, (_, index) => [index, `n${String(index)}`]);

  it('shows the first 8 rows and counts the rest', () => {
    const { shown, rest } = previewRows(listOf({ columns: ['id', 'name'], rows, truncated: false }));
    expect(shown).toHaveLength(PREVIEW_ROWS);
    expect(rest).toBe(4);
  });

  it('has no rest for a short list', () => {
    expect(previewRows(listOf({ columns: ['id'], rows: [[1], [2]], truncated: false }))).toMatchObject({ rest: 0 });
  });
});
