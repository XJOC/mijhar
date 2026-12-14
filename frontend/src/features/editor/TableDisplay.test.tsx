import { expect, test } from 'vitest';

import { availableColumns, valueOptions } from './TableDisplay';
import { visualFor } from './typeConfig';

const result = { columns: ['id', 'status'], rows: [[10000, 'active'], [10001, null]], truncated: false };
const status = { name: 'status', label: 'State', hidden: false, values: { pending: 'Pending' } };

test('a value not in the current sample stays editable and columns keep their order', () => {
  expect(availableColumns(result, [status])).toEqual([status, { name: 'id', hidden: false }]);
  expect(valueOptions(result, status)).toEqual(['pending', 'active']);
  expect(visualFor('table', { x: null, y: [], money: [], table_columns: [status] }).table_columns).toEqual([status]);
});

test('a new projection cannot leave every column hidden', () => {
  const columns = availableColumns({ ...result, columns: ['status'] }, [{ ...status, hidden: true }]);
  expect(columns[0]?.hidden).toBe(false);
});
