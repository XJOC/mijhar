import { expect, test } from 'vitest';

import { saveBreakdown, saveMeasure } from './defOps';
import { rowAnswer } from './RowDrop';
import { bareDef } from './testDefs';
import { shopSchema } from './testSchema';

const column = (name: string) => ({ ref: { table: 'orders', name }, join: null });

test('a row says what a drop will do', () => {
  expect(rowAnswer(bareDef(), shopSchema(), column('total'), 'measure')).toEqual({ action: { zone: 'measure', fn: 'sum' } });
  expect(rowAnswer(bareDef(), shopSchema(), column('status'), 'breakdown')).toEqual({ action: { zone: 'breakdown' } });
  expect(rowAnswer(bareDef(), shopSchema(), column('status'), 'condition')).toEqual({ action: { zone: 'condition' } });
  expect(rowAnswer(bareDef(), shopSchema(), column('total'), 'sort')).toEqual({ action: { zone: 'sort' } });
});

test('a row that will not take a column says why', () => {
  const grouped = saveBreakdown(bareDef(), null, { column: { table: 'orders', name: 'status' }, bucket: null, as: 'status' });
  expect(rowAnswer(grouped, shopSchema(), column('status'), 'breakdown')).toEqual({ refuse: 'desk.drop_used' });
  expect(rowAnswer(grouped, shopSchema(), column('total'), 'sort')).toEqual({ refuse: 'desk.drop_sort_summary' });
  expect(rowAnswer(bareDef(), shopSchema(), column('channel'), 'condition')).toEqual({ refuse: 'desk.drop_gone' });
  const summed = saveMeasure(bareDef(), null, { fn: 'sum', column: { table: 'orders', name: 'total' }, as: 'sum_total' });
  expect(rowAnswer(summed, shopSchema(), column('total'), 'measure')).toEqual({ refuse: 'desk.drop_used' });
});
