import { describe, expect, test } from 'vitest';

import { ageUnit, isStale, parseServerTime, STALE_DAYS, wasNeverOpened } from './linkTime';

const DAY = 24 * 60 * 60 * 1000;

describe('parseServerTime', () => {
  test('reads the server time as UTC', () => {
    expect(parseServerTime('2026-12-09 10:00:00')).toBe(Date.UTC(2026, 11, 9, 10, 0, 0));
  });

  test('a text that is not a time is NaN, so nothing is drawn from it', () => {
    expect(Number.isNaN(parseServerTime('yesterday'))).toBe(true);
  });
});

describe('ageUnit', () => {
  test('picks the largest unit that holds the age at least once', () => {
    expect(ageUnit(20 * 1000)).toEqual({ value: 0, unit: 'second' });
    expect(ageUnit(5 * 60 * 1000)).toEqual({ value: -5, unit: 'minute' });
    expect(ageUnit(2 * 60 * 60 * 1000)).toEqual({ value: -2, unit: 'hour' });
    expect(ageUnit(3 * DAY)).toEqual({ value: -3, unit: 'day' });
    expect(ageUnit(65 * DAY)).toEqual({ value: -2, unit: 'month' });
  });

  test('an age below zero (a clock a little behind the server) reads as now', () => {
    expect(ageUnit(-5000)).toEqual({ value: 0, unit: 'second' });
  });
});

describe('a stale link', () => {
  const now = Date.UTC(2026, 11, 31, 12, 0, 0);
  const base = { created_at: '2026-10-01 00:00:00', last_opened_at: null };

  test('is one last opened STALE_DAYS or more ago', () => {
    expect(STALE_DAYS).toBe(30);
    expect(isStale({ ...base, last_opened_at: '2026-12-01 12:00:00' }, now)).toBe(true);
    expect(isStale({ ...base, last_opened_at: '2026-12-01 12:00:01' }, now)).toBe(false);
  });

  test('counts from its creation when it was never opened', () => {
    expect(isStale(base, now)).toBe(true);
    expect(isStale({ ...base, created_at: '2026-12-20 00:00:00' }, now)).toBe(false);
  });

  test('is told apart as "not opened yet" or "never opened" by the same 30 days', () => {
    expect(wasNeverOpened(base, now)).toBe(true);
    expect(wasNeverOpened({ ...base, created_at: '2026-12-20 00:00:00' }, now)).toBe(false);
    expect(wasNeverOpened({ ...base, last_opened_at: '2026-12-01 00:00:00' }, now)).toBe(false);
  });
});
