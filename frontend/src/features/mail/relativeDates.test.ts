import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { choiceOfPreset, dateValue, describeChoice, offsetMinutes, parseDateValue, presetOf, relativeFromFixed, todayIn } from './relativeDates';

test('a relative value reads back as the choice that wrote it', () => {
  expect(parseDateValue(['@day:0'])).toEqual({ kind: 'days', n: 0 });
  expect(parseDateValue(['@day:7'])).toEqual({ kind: 'days', n: 7 });
  expect(parseDateValue(['@month:1'])).toEqual({ kind: 'months', n: 1 });
  for (const value of ['@day:0', '@day:1', '@day:90', '@day:366', '@month:0', '@month:24']) {
    expect(dateValue(parseDateValue([value]))).toEqual([value]);
  }
});

test('a plain date is a fixed choice, and no value is none', () => {
  expect(parseDateValue(['2026-12-01'])).toEqual({ kind: 'fixed', date: '2026-12-01' });
  expect(dateValue({ kind: 'fixed', date: '2026-12-01' })).toEqual(['2026-12-01']);
  expect(parseDateValue([])).toEqual({ kind: 'none' });
  expect(parseDateValue(undefined)).toEqual({ kind: 'none' });
  expect(parseDateValue([''])).toEqual({ kind: 'none' });
  expect(dateValue({ kind: 'none' })).toEqual([]);
});

test('a relative number outside the server range is kept as typed, so the server can name it', () => {
  expect(parseDateValue(['@day:367'])).toEqual({ kind: 'fixed', date: '@day:367' });
  expect(parseDateValue(['@month:25'])).toEqual({ kind: 'fixed', date: '@month:25' });
});

test('the preset list names today, yesterday and the rolling starts, and any other count is "days"', () => {
  expect(presetOf({ kind: 'days', n: 0 })).toBe('today');
  expect(presetOf({ kind: 'days', n: 1 })).toBe('yesterday');
  expect(presetOf({ kind: 'days', n: 7 })).toBe('days7');
  expect(presetOf({ kind: 'days', n: 30 })).toBe('days30');
  expect(presetOf({ kind: 'days', n: 90 })).toBe('days90');
  expect(presetOf({ kind: 'days', n: 12 })).toBe('days');
  expect(presetOf({ kind: 'months', n: 0 })).toBe('month0');
  expect(presetOf({ kind: 'months', n: 1 })).toBe('month1');
  expect(presetOf({ kind: 'months', n: 5 })).toBe('month1');
  expect(presetOf({ kind: 'fixed', date: '2026-12-01' })).toBe('fixed');
  expect(presetOf({ kind: 'none' })).toBe('none');
});

test('choosing a preset writes its relative value, and the custom kinds keep what was typed', () => {
  const none = { kind: 'none' } as const;
  expect(choiceOfPreset('today', none)).toEqual({ kind: 'days', n: 0 });
  expect(choiceOfPreset('days7', none)).toEqual({ kind: 'days', n: 7 });
  expect(choiceOfPreset('month0', none)).toEqual({ kind: 'months', n: 0 });
  expect(choiceOfPreset('days', { kind: 'days', n: 12 })).toEqual({ kind: 'days', n: 12 });
  expect(choiceOfPreset('days', none)).toEqual({ kind: 'days', n: 14 });
  expect(choiceOfPreset('fixed', { kind: 'fixed', date: '2026-12-01' })).toEqual({ kind: 'fixed', date: '2026-12-01' });
  expect(choiceOfPreset('fixed', none)).toEqual({ kind: 'fixed', date: '' });
  expect(choiceOfPreset('none', { kind: 'days', n: 3 })).toEqual(none);
});

test('each choice is said in words', () => {
  expect(describeChoice({ kind: 'days', n: 0 })).toBe(t('rel.today'));
  expect(describeChoice({ kind: 'days', n: 1 })).toBe(t('rel.yesterday'));
  expect(describeChoice({ kind: 'days', n: 7 })).toBe('قبل 7 أيام');
  expect(describeChoice({ kind: 'days', n: 30 })).toBe('قبل 30 يوماً');
  expect(describeChoice({ kind: 'months', n: 0 })).toBe(t('rel.month0'));
  expect(describeChoice({ kind: 'fixed', date: '2026-12-01' })).toBe('2026-12-01');
  expect(describeChoice({ kind: 'none' })).toBe(t('rel.none'));
});

test('a fixed date becomes the day count that keeps today\'s window, and a future or distant date does not', () => {
  expect(relativeFromFixed('2026-12-01', '2026-12-09')).toEqual({ kind: 'days', n: 8 });
  expect(relativeFromFixed('2026-12-09', '2026-12-09')).toEqual({ kind: 'days', n: 0 });
  expect(relativeFromFixed('2025-12-09', '2026-12-09')).toEqual({ kind: 'days', n: 365 });
  expect(relativeFromFixed('2026-12-10', '2026-12-09')).toBeNull();
  expect(relativeFromFixed('2024-01-01', '2026-12-09')).toBeNull();
  expect(relativeFromFixed('not a date', '2026-12-09')).toBeNull();
});

test('today is counted in the server\'s offset, not the browser\'s', () => {
  expect(offsetMinutes('+03:00')).toBe(180);
  expect(offsetMinutes('-05:30')).toBe(-330);
  expect(offsetMinutes('junk')).toBe(0);
  // 22:30 UTC on the 8th is already the 9th at +03:00.
  expect(todayIn('+03:00', new Date('2026-12-08T22:30:00Z'))).toBe('2026-12-09');
  expect(todayIn('+00:00', new Date('2026-12-08T22:30:00Z'))).toBe('2026-12-08');
  expect(todayIn('-05:00', new Date('2026-12-09T03:00:00Z'))).toBe('2026-12-08');
});

test('the end of an earlier month is read, written back and said, so "last month" has its end date', () => {
  expect(parseDateValue(['@month_end:1'])).toEqual({ kind: 'monthEnds', n: 1 });
  expect(dateValue({ kind: 'monthEnds', n: 3 })).toEqual(['@month_end:3']);
  // The server takes 1 to 24 months back: the current month has not ended.
  expect(parseDateValue(['@month_end:0'])).toEqual({ kind: 'fixed', date: '@month_end:0' });
  expect(parseDateValue(['@month_end:25'])).toEqual({ kind: 'fixed', date: '@month_end:25' });
  expect(presetOf({ kind: 'monthEnds', n: 1 })).toBe('monthEnd1');
  expect(choiceOfPreset('monthEnd1', { kind: 'none' })).toEqual({ kind: 'monthEnds', n: 1 });
  expect(describeChoice({ kind: 'monthEnds', n: 1 })).toBe('آخر يوم في الشهر الماضي');
  expect(describeChoice({ kind: 'monthEnds', n: 3 })).toBe('آخر يوم في الشهر قبل 3 أشهر');
});
