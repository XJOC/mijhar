import { describe, expect, it } from 'vitest';

import { columnKind, isDecimal } from './columnKind';

describe('columnKind', () => {
  it.each([
    ['int', 'number'],
    ['INT', 'number'],
    ['bigint', 'number'],
    ['tinyint', 'number'],
    ['decimal', 'number'],
    ['double', 'number'],
    ['varchar', 'text'],
    ['text', 'text'],
    ['longtext', 'text'],
    ['enum', 'text'],
    ['date', 'date'],
    ['datetime', 'date'],
    ['timestamp', 'date'],
    ['json', 'other'],
    ['bit', 'other'],
    ['blob', 'other'],
    ['time', 'other'],
    ['', 'other'],
  ])('reads %s as %s', (type, kind) => {
    expect(columnKind(type)).toBe(kind);
  });

  it('knows decimal columns', () => {
    expect(isDecimal('decimal')).toBe(true);
    expect(isDecimal(' DECIMAL ')).toBe(true);
    expect(isDecimal('double')).toBe(false);
  });
});
