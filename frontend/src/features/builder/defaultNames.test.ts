import { describe, expect, it } from 'vitest';

import { defaultBreakdownName, defaultMeasureName } from './defaultNames';

describe('default result names', () => {
  it('names a measure by its function and column, and a count by its own word', () => {
    expect(defaultMeasureName({ fn: 'sum', column: { table: 'orders', name: 'total' } }, [])).toBe('sum_total');
    expect(defaultMeasureName({ fn: 'avg', column: { computed: 'net' } }, [])).toBe('avg_net');
    expect(defaultMeasureName({ fn: 'count' }, [])).toBe('count');
  });

  it('names a breakdown by its period, or by its column when it has none', () => {
    expect(defaultBreakdownName({ column: { table: 'orders', name: 'created_at' }, bucket: 'month' }, [])).toBe('month');
    expect(defaultBreakdownName({ column: { table: 'orders', name: 'status' }, bucket: null }, [])).toBe('status');
  });

  it('does not repeat a name the question already has', () => {
    expect(defaultMeasureName({ fn: 'count' }, ['count'])).toBe('count_2');
    expect(defaultBreakdownName({ column: { table: 'o', name: 'd' }, bucket: 'day' }, ['day', 'day_2'])).toBe('day_3');
  });
});
