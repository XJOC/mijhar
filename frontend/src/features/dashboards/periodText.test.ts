import { describe, expect, it } from 'vitest';

import { dateWords, findFrozenPeriod, periodWords } from './periodText';

// 9 December 2026 in the browser's own zone.
const TODAY = new Date(2026, 11, 9, 12);

describe('dateWords', () => {
  it('writes a relative date as the day it means', () => {
    expect(dateWords('@day:29', TODAY)).toBe('2026-11-10');
    expect(dateWords('@month_end:1', TODAY)).toBe('2026-11-30');
  });

  it('leaves a plain date and any other text as it is', () => {
    expect(dateWords('2026-10-01', TODAY)).toBe('2026-10-01');
    expect(dateWords('الرياض', TODAY)).toBe('الرياض');
    expect(dateWords('@week:1', TODAY)).toBe('@week:1');
  });
});

describe('periodWords', () => {
  it('names a ready-made period with its two dates', () => {
    expect(periodWords('@day:29', '@day:0', TODAY)).toBe('آخر 30 يوماً (10 نوفمبر – 9 ديسمبر)');
    expect(periodWords('@month:1', '@month_end:1', TODAY)).toBe('الشهر الماضي (1 – 30 نوفمبر)');
  });

  it('has no words for two values that match no ready-made period', () => {
    expect(periodWords('@day:12', '@day:0', TODAY)).toBeNull();
    expect(periodWords('2026-10-01', '2026-10-31', TODAY)).toBeNull();
  });
});

describe('findFrozenPeriod', () => {
  it('finds the two entries that hold a ready-made period, whatever their order', () => {
    expect(findFrozenPeriod([['الرياض'], ['@day:0'], ['@day:29']], TODAY)).toEqual({
      from: 2,
      to: 1,
      words: 'آخر 30 يوماً (10 نوفمبر – 9 ديسمبر)',
    });
  });

  it('needs two entries even when the period starts and ends on one day', () => {
    expect(findFrozenPeriod([['@day:0']], TODAY)).toBeNull();
    expect(findFrozenPeriod([['@day:0'], ['@day:0']], TODAY)?.words).toMatch(/^اليوم/);
  });

  it('ignores entries with several values and values that are not relative', () => {
    expect(findFrozenPeriod([['@day:29', '@day:28'], ['@day:0']], TODAY)).toBeNull();
    expect(findFrozenPeriod([['2026-11-10'], ['2026-12-09']], TODAY)).toBeNull();
  });
});
