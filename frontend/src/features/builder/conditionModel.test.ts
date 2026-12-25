import { describe, expect, it } from 'vitest';

import { generateSql } from './generate';
import { bareDef } from './testDefs';
import { PRESETS, defaultCondition, presetCondition, presetOf, withOp, withTyped } from './conditionModel';

const column = { table: 'orders', name: 'created_at' };

describe('the nine period buttons', () => {
  it('each writes a distinct last period and reads back as itself', () => {
    expect(PRESETS).toHaveLength(9);
    const seen = new Set<string>();
    for (const preset of PRESETS) {
      const condition = presetCondition(column, preset.id);
      expect(presetOf(condition)).toBe(preset.id);
      seen.add(JSON.stringify([condition.unit, condition.count, condition.current]));
    }
    expect(seen.size).toBe(9);
  });

  it('reads a period outside the nine as none of them', () => {
    expect(presetOf({ column, op: 'last', unit: 'quarter', count: 2, current: true })).toBeNull();
  });

  it('writes yesterday and the last 7 days the way the contract table says', () => {
    const sql = (id: Parameters<typeof presetCondition>[1]) =>
      generateSql({ ...bareDef(), conditions: [presetCondition(column, id)] }).sql;
    expect(sql('yesterday')).toContain('>= CURDATE() - INTERVAL 1 DAY');
    expect(sql('yesterday')).toContain('< CURDATE()');
    expect(sql('last_7_days')).toContain('>= CURDATE() - INTERVAL 6 DAY');
    expect(sql('last_7_days')).toContain('< CURDATE() + INTERVAL 1 DAY');
  });
});

describe('a column of each kind starts with its first operation', () => {
  it('text, number, date and other', () => {
    expect(defaultCondition(column, 'text')).toMatchObject({ op: 'is', values: [] });
    expect(defaultCondition(column, 'number')).toMatchObject({ op: 'eq', values: [] });
    expect(defaultCondition(column, 'date')).toMatchObject({ op: 'last', unit: 'day', count: 30, current: true });
    expect(defaultCondition(column, 'other')).toEqual({ column, op: 'null' });
  });
});

describe('withTyped', () => {
  it('counts what stands in the field of a list, once, and leaves every other operation alone', () => {
    const list = { column, op: 'eq' as const, values: ['5'] };
    expect(withTyped(list, '7')).toEqual({ column, op: 'eq', values: ['5', '7'] });
    expect(withTyped(list, '5')).toBe(list);
    expect(withTyped(list, '')).toBe(list);
    const above = { column, op: 'gt' as const, values: ['5'] };
    expect(withTyped(above, '7')).toBe(above);
  });
});

describe('withOp', () => {
  it('keeps what the new operation can hold and drops the rest', () => {
    const list = { column, op: 'is' as const, values: ['a', 'b'] };
    expect(withOp(list, 'is_not')).toEqual({ column, op: 'is_not', values: ['a', 'b'] });
    expect(withOp(list, 'contains')).toEqual({ column, op: 'contains', values: ['a'] });
    expect(withOp(list, 'between')).toEqual({ column, op: 'between', values: ['a', 'b'] });
    expect(withOp(list, 'empty')).toEqual({ column, op: 'empty' });
  });

  it('gives a filter operation only its own fields', () => {
    expect(withOp({ column, op: 'null' }, 'filter')).toEqual({ column, op: 'filter', filter: '' });
    expect(withOp({ column, op: 'null' }, 'filter_range')).toEqual({ column, op: 'filter_range', from: null, to: null });
  });
});
