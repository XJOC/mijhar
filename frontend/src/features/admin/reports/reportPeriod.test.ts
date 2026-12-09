import { expect, test } from 'vitest';

import { excludingSendDay, periodValues, periodWords, readPeriodChoice } from './reportPeriod';

test('a rolling period is read with or without the send day, and written back the same', () => {
  expect(readPeriodChoice('@day:7', '@day:1')).toEqual({ kind: 'rolling', days: 7, excludeSendDay: true });
  expect(readPeriodChoice('@day:6', '@day:0')).toEqual({ kind: 'rolling', days: 7, excludeSendDay: false });
  expect(readPeriodChoice('@day:30', '@day:1')).toEqual({ kind: 'rolling', days: 30, excludeSendDay: true });
  expect(periodValues({ kind: 'rolling', days: 90, excludeSendDay: true })).toEqual(['@day:90', '@day:1']);
  expect(periodValues({ kind: 'rolling', days: 90, excludeSendDay: false })).toEqual(['@day:89', '@day:0']);
});

test('last month is the first and the last day of the month before', () => {
  expect(periodValues({ kind: 'preset', id: 'last_month' })).toEqual(['@month:1', '@month_end:1']);
  expect(readPeriodChoice('@month:1', '@month_end:1')).toEqual({ kind: 'preset', id: 'last_month' });
});

test('every other value is all time, two dates, or the values as they are', () => {
  expect(readPeriodChoice(undefined, '')).toEqual({ kind: 'all' });
  expect(readPeriodChoice('2026-12-01', '2026-12-07')).toEqual({ kind: 'dates', from: '2026-12-01', to: '2026-12-07' });
  expect(readPeriodChoice('2026-12-01', undefined)).toEqual({ kind: 'dates', from: '2026-12-01', to: '' });
  expect(readPeriodChoice('@day:14', '@day:0')).toEqual({ kind: 'other', from: '@day:14', to: '@day:0' });
  expect(periodValues({ kind: 'other', from: '@day:14', to: '@day:0' })).toEqual(['@day:14', '@day:0']);
  expect(periodValues({ kind: 'all' })).toEqual(['', '']);
});

test('a report copied from a board starts with the send day left out of a rolling period, and nothing else changes', () => {
  expect(excludingSendDay('@day:29', '@day:0')).toEqual(['@day:30', '@day:1']);
  expect(excludingSendDay('@month:0', '@day:0')).toEqual(['@month:0', '@day:0']);
  expect(excludingSendDay('2026-12-01', '2026-12-07')).toEqual(['2026-12-01', '2026-12-07']);
});

test('the period is said in words, as the sentence and the tags need it', () => {
  expect(periodWords('@day:7', '@day:1')).toBe('آخر 7 أيام حتى أمس');
  expect(periodWords('@day:6', '@day:0')).toBe('آخر 7 أيام');
  expect(periodWords('@month:1', '@month_end:1')).toBe('الشهر الماضي');
  expect(periodWords('@day:1', '@day:1')).toBe('أمس');
  expect(periodWords('2026-12-01', '2026-12-07')).toBe('1 – 7 ديسمبر');
  expect(periodWords('', '')).toBe('كل الوقت');
  expect(periodWords('@day:14', '@day:0')).toBe('من قبل 14 يوماً إلى اليوم');
});
