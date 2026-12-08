import { describe, expect, it } from 'vitest';

import type { ValueOption } from './valueList';
import { buildRows, cursorAfterKey, VISIBLE_ROWS } from './listRows';

const many = (count: number): ValueOption[] =>
  Array.from({ length: count }, (_, index) => ({ value: String(index), label: `قيمة ${String(index)}` }));

describe('buildRows', () => {
  it('draws at most the first 100 rows and reports how many matched', () => {
    const { rows, total } = buildRows(many(250), '', { multiple: true, allLabel: 'الكل' });
    expect(rows).toHaveLength(VISIBLE_ROWS);
    expect(total).toBe(250);
  });

  it('starts a single choice with the "all" row, until a search is typed', () => {
    const idle = buildRows(many(3), '', { multiple: false, allLabel: 'الكل' });
    expect(idle.rows[0]).toMatchObject({ value: '', label: 'الكل', all: true });
    expect(idle.rows).toHaveLength(4);
    expect(idle.total).toBe(3);
    const typed = buildRows(many(3), 'قيمة 1', { multiple: false, allLabel: 'الكل' });
    expect(typed.rows.some((row) => row.all)).toBe(false);
  });

  it('gives a multiple choice no "all" row', () => {
    expect(buildRows(many(2), '', { multiple: true, allLabel: 'الكل' }).rows.some((row) => row.all)).toBe(false);
  });

  it('keeps the matched stretches of each row for the weight mark', () => {
    const { rows } = buildRows([{ value: '1', label: 'الخبر' }], 'خبر', { multiple: true, allLabel: 'الكل' });
    expect(rows[0]?.marks).toEqual([[2, 5]]);
  });

  it('is empty when nothing matches', () => {
    expect(buildRows(many(3), 'zzz', { multiple: true, allLabel: 'الكل' })).toEqual({ rows: [], total: 0 });
  });
});

describe('cursorAfterKey', () => {
  it('starts at the first row on ArrowDown when no row is active', () => {
    expect(cursorAfterKey('ArrowDown', -1, 5)).toBe(0);
  });

  it('moves down and up one row, and stops at the ends', () => {
    expect(cursorAfterKey('ArrowDown', 2, 5)).toBe(3);
    expect(cursorAfterKey('ArrowDown', 4, 5)).toBe(4);
    expect(cursorAfterKey('ArrowUp', 2, 5)).toBe(1);
    expect(cursorAfterKey('ArrowUp', 0, 5)).toBe(0);
  });

  it('leaves other keys alone, and an empty list too', () => {
    expect(cursorAfterKey('a', 1, 5)).toBeNull();
    expect(cursorAfterKey('ArrowDown', -1, 0)).toBeNull();
  });
});
