import { expect, test } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import type { VisualConfig } from '../../api/types';
import { emptyDef, rankNewPair, removeSort, saveBreakdown, saveMeasure, withTable } from './defOps';
import { outputs, relabel, stageLabels, suggestedName } from './outputNames';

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

test('a name somebody writes for a choice is what the answer shows, until it is taken off', () => {
  const first = relabel(empty, base, split, names);
  const renamed = saveMeasure(split, 0, { fn: 'sum', column: column('total'), as: 'المبيعات' });
  const shown = relabel(first, split, renamed, names);
  expect(named(shown)).toEqual([['city', 'المدينة'], ['المبيعات', 'المبيعات']]);
  const averaged = saveMeasure(renamed, 0, { fn: 'avg', column: column('total'), as: 'المبيعات' });
  expect(named(relabel(shown, renamed, averaged, names))?.[1]).toEqual(['المبيعات', 'المبيعات']);
  expect(named(relabel(shown, renamed, split, names))).toEqual(named(first));
  // It takes the place of a label from the table's settings, being the later of the two.
  const labelled: VisualConfig = { ...empty, table_columns: [{ name: 'sum_total', hidden: false, label: 'الدخل' }] };
  expect(named(relabel(labelled, split, renamed, names))?.[1]).toEqual(['المبيعات', 'المبيعات']);
  // An older question's own name says nothing the label should drop.
  const older = saveMeasure(summed, 0, { fn: 'sum', column: column('total'), as: 'total' });
  const olderShown: VisualConfig = { ...empty, table_columns: [{ name: 'total', hidden: false, label: 'مجموع المبلغ' }] };
  expect(named(relabel(olderShown, older, saveMeasure(older, 0, { fn: 'avg', column: column('total'), as: 'total' }), names))).toEqual([['total', 'متوسط المبلغ']]);
});

test("a later stage calls the results before it what the answer called them", () => {
  const stage = (source: BuilderDef): BuilderDef => ({ ...withTable(emptyDef(), 'stage'), source });
  const words = (source: BuilderDef) => stageLabels(stage(source), names).get('stage')?.columns.get(source.measures[0]?.as ?? '');
  expect(words(split)).toBe('مجموع المبلغ');
  expect(words(saveMeasure(split, 0, { fn: 'sum', column: column('total'), as: 'المبيعات' }))).toBe('المبيعات');
});

test('the suggested name is made of the same words', () => {
  expect(suggestedName(split, names)).toBe('مجموع المبلغ حسب المدينة');
  // A name somebody wrote is the better word for it.
  expect(suggestedName(saveMeasure(split, 0, { fn: 'sum', column: column('total'), as: 'المبيعات' }), names)).toBe('المبيعات حسب المدينة');
  // Rows as they are take the name of what they are rows of.
  expect(suggestedName(base as BuilderDef, names)).toBe('الطلبات');
  expect(suggestedName(emptyDef(), names)).toBe('');
  expect(outputs(null, names)).toEqual([]);
});
