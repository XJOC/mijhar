import { describe, expect, it } from 'vitest';

import { VALUE_CACHE_COLUMNS, rememberValues } from './valueCache';

describe('rememberValues', () => {
  it('stores the values of a column under its key', () => {
    const cache = rememberValues(new Map(), 'orders.status', ['a', 'b']);
    expect(cache.get('orders.status')).toEqual(['a', 'b']);
  });

  it('keeps at most 20 columns, dropping the oldest', () => {
    let cache = new Map<string, string[]>();
    for (let i = 0; i < VALUE_CACHE_COLUMNS + 1; i += 1) {
      cache = rememberValues(cache, `t.c${String(i)}`, [String(i)]);
    }
    expect(cache.size).toBe(VALUE_CACHE_COLUMNS);
    expect(cache.has('t.c0')).toBe(false);
    expect(cache.has('t.c20')).toBe(true);
  });

  it('counts a column asked again as the newest', () => {
    let cache = new Map<string, string[]>();
    for (let i = 0; i < VALUE_CACHE_COLUMNS; i += 1) {
      cache = rememberValues(cache, `t.c${String(i)}`, []);
    }
    cache = rememberValues(cache, 't.c0', ['again']);
    cache = rememberValues(cache, 't.new', []);
    expect(cache.has('t.c0')).toBe(true);
    expect(cache.has('t.c1')).toBe(false);
  });

  it('does not change the map it was given', () => {
    const before = new Map([['a', ['1']]]);
    rememberValues(before, 'b', ['2']);
    expect([...before.keys()]).toEqual(['a']);
  });
});
