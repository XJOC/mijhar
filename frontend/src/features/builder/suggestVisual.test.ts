import { describe, expect, it } from 'vitest';

import type { BuilderBreakdown, BuilderDef, BuilderMeasure } from '../../api/builder';
import { suggestVisual } from './suggestVisual';
import { bareDef, contractDef } from './testDefs';
import { shopSchema } from './testSchema';

const created = { table: 'orders', name: 'created_at' };
const status = { table: 'orders', name: 'status' };
const total = { table: 'orders', name: 'total' };

function def(measures: BuilderMeasure[], breakdowns: BuilderBreakdown[]): BuilderDef {
  return { ...bareDef(), measures, breakdowns };
}

const count: BuilderMeasure = { fn: 'count', as: 'n' };
const byMonth: BuilderBreakdown = { column: created, bucket: 'month', as: 'month' };
const byStatus: BuilderBreakdown = { column: status, bucket: null, as: 'status' };

describe('suggestVisual by the shape of the summary', () => {
  it('suggests a line for a date breakdown', () => {
    const suggestion = suggestVisual(def([count], [byMonth]), shopSchema());
    expect(suggestion).toEqual({ type: 'line', reason: 'date_breakdown', x: 'month', y: ['n'], money: [] });
  });

  it('reads a date column without a bucket as a date breakdown too', () => {
    const plain: BuilderBreakdown = { column: created, bucket: null, as: 'at' };
    expect(suggestVisual(def([count], [plain]), shopSchema()).type).toBe('line');
  });

  it('suggests bars for a text or number breakdown', () => {
    const suggestion = suggestVisual(def([count], [byStatus]), shopSchema());
    expect(suggestion).toMatchObject({ type: 'bar', reason: 'category_breakdown', x: 'status', y: ['n'] });
    const byTotal: BuilderBreakdown = { column: total, bucket: null, as: 'total' };
    expect(suggestVisual(def([count], [byTotal]), shopSchema()).type).toBe('bar');
  });

  it('suggests a KPI for one measure and no breakdown', () => {
    expect(suggestVisual(def([count], []), shopSchema())).toEqual({
      type: 'kpi',
      reason: 'single_measure',
      x: null,
      y: ['n'],
      money: [],
    });
  });

  it('crosses one measure over two breakdowns, even with a date', () => {
    const suggestion = suggestVisual(def([count], [byMonth, byStatus]), shopSchema());
    expect(suggestion).toEqual({ type: 'pivot', reason: 'two_breakdowns', x: 'month', col_col: 'status', y: ['n'], money: [] });
  });

  it('suggests a table for more than one measure over two breakdowns, and for a third breakdown', () => {
    const rows = { type: 'table', reason: 'two_breakdowns', x: null, y: [] };
    const two: BuilderMeasure[] = [count, { fn: 'sum', column: total, as: 's' }];
    const byTotal: BuilderBreakdown = { column: total, bucket: null, as: 'total' };
    expect(suggestVisual(def(two, [byMonth, byStatus]), shopSchema())).toMatchObject(rows);
    expect(suggestVisual(def([], [byMonth, byStatus]), shopSchema())).toMatchObject(rows);
    expect(suggestVisual(def([count], [byMonth, byStatus, byTotal]), shopSchema())).toMatchObject(rows);
  });

  it('suggests a table when there is no summary', () => {
    expect(suggestVisual(bareDef(), shopSchema())).toMatchObject({ type: 'table', reason: 'no_summary' });
  });

  it('suggests numbers side by side for several measures and no breakdown', () => {
    const two: BuilderMeasure[] = [count, { fn: 'sum', column: total, as: 's' }];
    expect(suggestVisual(def(two, []), shopSchema())).toEqual({ type: 'kpi', reason: 'several_measures', x: null, y: ['n', 's'], money: ['s'] });
  });

  it('suggests a table for several measures over one breakdown, which a drawing of the first would hide', () => {
    const measures: BuilderMeasure[] = [count, { fn: 'avg', column: total, as: 'avg_total' }];
    expect(suggestVisual(def(measures, [byMonth]), shopSchema())).toEqual({ type: 'table', reason: 'several_by_date', x: null, y: [], money: ['avg_total'] });
    expect(suggestVisual(def(measures, [byStatus]), shopSchema())).toMatchObject({ type: 'table', reason: 'several_by_category' });
  });
});

describe('suggestVisual amounts', () => {
  it('marks sum, avg, min and max of DECIMAL columns, and of computed numbers', () => {
    const measures: BuilderMeasure[] = [
      { fn: 'sum', column: total, as: 'a' },
      { fn: 'avg', column: total, as: 'b' },
      { fn: 'min', column: total, as: 'c' },
      { fn: 'max', column: total, as: 'd' },
      { fn: 'sum', column: { computed: 'net' }, as: 'e' },
    ];
    const withNet = { ...def(measures, []), computed: contractDef().computed };
    expect(suggestVisual(withNet, shopSchema()).money).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('does not mark counts, distinct counts, or DOUBLE and integer columns', () => {
    const measures: BuilderMeasure[] = [
      count,
      { fn: 'distinct', column: total, as: 'k' },
      { fn: 'sum', column: { table: 'orders', name: 'weight' }, as: 'w' },
      { fn: 'max', column: { table: 'orders', name: 'id' }, as: 'i' },
    ];
    expect(suggestVisual(def(measures, [byStatus]), shopSchema()).money).toEqual([]);
  });

  it('does not mark a computed column of another type', () => {
    const text = { ...bareDef(), computed: [{ name: 't', expr: "'x'", type: 'text' as const }] };
    const measures: BuilderMeasure[] = [{ fn: 'min', column: { computed: 't' }, as: 'm' }];
    expect(suggestVisual({ ...text, measures }, shopSchema()).money).toEqual([]);
  });
});
