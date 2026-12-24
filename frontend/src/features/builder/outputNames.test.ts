import { expect, test } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import type { VisualConfig } from '../../api/types';
import { emptyDef, rankNewPair, removeSort, saveBreakdown, saveMeasure, withTable } from './defOps';
import { outputs, relabel, suggestedName } from './outputNames';

const names = { schema: undefined, labels: new Map([['orders', { label: 'الطلبات', columns: new Map([['total', 'المبلغ'], ['city', 'المدينة'], ['made', 'التاريخ']]) }]]) };
const column = (name: string) => ({ table: 'orders', name });
const base = withTable(emptyDef(), 'orders');
const summed = saveMeasure(base, null, { fn: 'sum', column: column('total'), as: 'sum_total' });
const split = saveBreakdown(summed, null, { column: column('city'), bucket: null, as: 'city' });
const text = () => true;
const empty: VisualConfig = { x: null, y: [], money: [] };

test('a measure split by words is ordered by the measure, once', () => {
  const ranked = rankNewPair(summed, split, text);
  expect(ranked.sort).toEqual([{ by: { result: 'sum_total' }, dir: 'desc' }]);
  // Removed, it stays removed: the pair is not new again.
  const bare = removeSort(ranked, 0);
  const more = saveMeasure(bare, null, { fn: 'count', as: 'count' });
  expect(rankNewPair(bare, more, text).sort).toEqual([]);
  expect(rankNewPair(split, split, text).sort).toEqual([]);
});

test('a date or a number keeps its own order', () => {
  const byDate = saveBreakdown(summed, null, { column: column('made'), bucket: 'month', as: 'month' });
  expect(rankNewPair(summed, byDate, text).sort).toEqual(byDate.sort);
  expect(rankNewPair(summed, split, () => false).sort).toEqual([]);
});

const named = (visual: VisualConfig) => visual.table_columns?.map((c) => [c.name, c.label]);

test('a new output takes the words of its pill, in the order of the result, and follows its measure', () => {
  const first = relabel(empty, base, split, names);
  expect(named(first)).toEqual([['city', 'المدينة'], ['sum_total', 'مجموع المبلغ']]);
  const average = saveMeasure(split, 0, { fn: 'avg', column: column('total'), as: 'avg_total' });
  expect(named(relabel(first, split, average, names))).toEqual([['city', 'المدينة'], ['avg_total', 'متوسط المبلغ']]);
  expect(relabel(first, split, base, names).table_columns).toBeUndefined();
});

test("a person's label stays, and a saved question's outputs are never named", () => {
  const written: VisualConfig = { ...empty, table_columns: [{ name: 'sum_total', hidden: false, label: 'الدخل' }] };
  const average = saveMeasure(summed, 0, { fn: 'avg', column: column('total'), as: 'avg_total' });
  expect(named(relabel(written, summed, average, names))).toEqual([['avg_total', 'الدخل']]);
  // Saved without labels: only what is added now gets one, and the columns keep the result's order.
  expect(named(relabel(empty, summed, split, names))).toEqual([['city', 'المدينة'], ['sum_total', undefined]]);
  expect(relabel(written, summed, summed, names)).toBe(written);
});

test('the suggested name is made of the same words', () => {
  expect(suggestedName(split, names)).toBe('مجموع المبلغ حسب المدينة');
  // Rows as they are take the name of what they are rows of.
  expect(suggestedName(base as BuilderDef, names)).toBe('الطلبات');
  expect(suggestedName(emptyDef(), names)).toBe('');
  expect(outputs(null, names)).toEqual([]);
});
