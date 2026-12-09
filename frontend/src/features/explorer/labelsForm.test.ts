import { describe, expect, it } from 'vitest';

import type { ProjectLabels } from '../../api/builder';
import { buildLabelIndex } from '../builder/labels';
import { shopSchema } from '../builder/testSchema';
import { draftToInput, initialDraft, isDirty, LABEL_MAX_CHARS } from './labelsForm';

const labels: ProjectLabels = {
  tables: [
    {
      name: 'orders',
      label: 'الطلبات',
      columns: [
        { name: 'status', label: 'الحالة' },
        { name: 'gone', label: 'عمود محذوف' },
      ],
    },
  ],
};
const index = buildLabelIndex(labels, shopSchema());
const columns = ['id', 'status', 'total'];

describe('initialDraft', () => {
  it('starts from the saved names and leaves the rest empty', () => {
    expect(initialDraft(index, 'orders', columns)).toEqual({
      table: 'الطلبات',
      columns: { id: '', status: 'الحالة', total: '' },
    });
  });

  it('is empty for a table with no names', () => {
    expect(initialDraft(index, 'customers', ['id'])).toEqual({ table: '', columns: { id: '' } });
  });
});

describe('draftToInput', () => {
  it('trims names and leaves out the empty ones', () => {
    const draft = { table: '  الطلبات ', columns: { id: '', status: ' الحالة  ', total: '   ' } };
    expect(draftToInput(draft, columns)).toEqual({
      label: 'الطلبات',
      columns: [{ name: 'status', label: 'الحالة' }],
    });
  });

  it('removes the table names when everything is empty', () => {
    expect(draftToInput({ table: ' ', columns: { id: '', status: '', total: '' } }, columns)).toEqual({
      label: null,
      columns: [],
    });
  });

  it('keeps the order of the schema', () => {
    const draft = { table: '', columns: { total: 'المجموع', id: 'المعرّف', status: '' } };
    expect(draftToInput(draft, columns).columns.map((c) => c.name)).toEqual(['id', 'total']);
  });
});

describe('isDirty', () => {
  const start = initialDraft(index, 'orders', columns);

  it('is false for the draft it started from, and for a change of spaces only', () => {
    expect(isDirty(start, start, columns)).toBe(false);
    expect(isDirty({ ...start, table: ' الطلبات ' }, start, columns)).toBe(false);
  });

  it('is true once a name changes or is cleared', () => {
    expect(isDirty({ ...start, table: 'طلبات' }, start, columns)).toBe(true);
    expect(isDirty({ ...start, columns: { ...start.columns, status: '' } }, start, columns)).toBe(true);
  });
});

it('limits a name to 60 characters', () => {
  expect(LABEL_MAX_CHARS).toBe(60);
});
