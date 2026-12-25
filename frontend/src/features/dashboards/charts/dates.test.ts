import { afterEach, expect, test, vi } from 'vitest';

import { t } from '../../../i18n';
import { formatDateLabels, formatDateTime, isMonthColumn, monthSpans, omittedYear, writtenDate } from './dates';

test('a day is written as the day and the Arabic Gregorian month, in Latin digits', () => {
  expect(formatDateLabels(['2026-11-06', '2026-12-01'])).toEqual(['6 نوفمبر', '1 ديسمبر']);
});

test('the year is added when the chart spans more than one year', () => {
  expect(formatDateLabels(['2025-12-31', '2026-01-01'])).toEqual(['31 ديسمبر 2025', '1 يناير 2026']);
});

test('a month-only value is the month and its year', () => {
  expect(formatDateLabels(['2026-11'])).toEqual(['نوفمبر 2026']);
});

test('dates that are all the first of a month are read as months', () => {
  expect(formatDateLabels(['2025-12-01', '2026-01-01'])).toEqual(['ديسمبر 2025', 'يناير 2026']);
  expect(formatDateLabels(['2026-01-01', '2026-01-02'])).toEqual(['1 يناير', '2 يناير']);
  expect(formatDateLabels(['2026-01-01'])).toEqual(['1 يناير']);
});

test('a DATETIME keeps its time after the date', () => {
  expect(formatDateLabels(['2026-11-06 14:30:00', '2026-11-06T09:05:12'])).toEqual(['6 نوفمبر 14:30', '6 نوفمبر 09:05:12']);
});

test('a month and its first day stay distinct when adjacent timestamps reuse a day', () => {
  const labels = ['2024-02', '2024-02-01', '2024-02', '2024-02-29T03:01', '2024-02-29 03:02:09', '2025-02-29'];
  expect(formatDateLabels(labels)).toEqual([
    'فبراير 2024', '1 فبراير', 'فبراير 2024', '29 فبراير 03:01', '29 فبراير 03:02:09', '2025-02-29',
  ]);
});

test('the year decision belongs to one axis, including a later month without a day', () => {
  expect(formatDateLabels(['2025-12-31', '2025-12-31 12:00', '2026-01'])).toEqual([
    '31 ديسمبر 2025', '31 ديسمبر 2025 12:00', 'يناير 2026',
  ]);
  expect(formatDateLabels(['2025-12-31'])).toEqual(['31 ديسمبر']);
  expect(formatDateLabels([])).toEqual([]);
});

test('values that are not dates stay as they are', () => {
  const labels = ['الرياض', '2026', '14:30', '0000-00-00', '2026-02-30', t('value.null')];
  expect(formatDateLabels(labels)).toEqual(labels);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

test('a time zone behind UTC does not move the day', () => {
  vi.stubEnv('TZ', 'America/Los_Angeles');
  expect(new Date(2026, 0, 1).getTimezoneOffset()).toBeGreaterThan(0);
  expect(formatDateLabels(['2026-11-06', '2026-01-01 00:00:00'])).toEqual(['6 نوفمبر', '1 يناير 00:00']);
});

test('a date-time reads as MySQL prints it, with a space for the "T"', () => {
  expect(formatDateTime('2026-12-06T17:58:12')).toBe('2026-12-06 17:58:12');
  expect(formatDateTime('2024-02-29T07:08:09.000120')).toBe('2024-02-29 07:08:09.000120');
  expect(formatDateTime('2026-12-06T18:03:12.250')).toBe('2026-12-06 18:03:12.250');
});

test('a date alone, and text with a T in it, stay as they are', () => {
  expect(formatDateTime('2026-12-06')).toBe('2026-12-06');
  expect(formatDateTime('Tabuk')).toBe('Tabuk');
  expect(formatDateTime('2026-12-06 Tabuk')).toBe('2026-12-06 Tabuk');
  expect(formatDateTime('2026-12-06T')).toBe('2026-12-06T');
});

test('months of one year are named without it, and the year is handed to the header', () => {
  expect(formatDateLabels(['2026-11', '2026-12'])).toEqual(['نوفمبر', 'ديسمبر']);
  expect(omittedYear(['2026-11', '2026-12'])).toBe('2026');
  expect(omittedYear(['2026-12-21'])).toBe('2026');
  // These write their own years, or have none.
  expect(omittedYear(['2025-12', '2026-01'])).toBeNull();
  expect(omittedYear(['2026-12'])).toBeNull();
  expect(omittedYear(['الرياض'])).toBeNull();
});

test('a written date is in words, with a time after it and its seconds only when they are not zero', () => {
  expect(writtenDate('2026-12-20')).toBe('20 ديسمبر 2026');
  expect(writtenDate('2026-12-20 21:56:00')).toBe('20 ديسمبر 2026 21:56');
  expect(writtenDate('2026-12-20T21:56:05')).toBe('20 ديسمبر 2026 21:56:05');
  expect(writtenDate('2026-12')).toBe('ديسمبر 2026');
  expect(writtenDate('Tabuk')).toBeNull();
});

test('a column whose dates are all the first of a month is a column of months', () => {
  expect(isMonthColumn(['2025-01-01', null, '2025-02-01'])).toBe(true);
  expect(isMonthColumn(['2025-01', '2025-02'])).toBe(true);
  expect(isMonthColumn(['2025-01-01', '2025-02-03'])).toBe(false);
  expect(isMonthColumn(['2025-01-01 08:00:00', '2025-02-01 00:00:00'])).toBe(false);
  // One alone may be a day.
  expect(isMonthColumn(['2025-01-01'])).toBe(false);
  expect(isMonthColumn(['2025-01-01', 'Tabuk'])).toBe(false);
  expect(writtenDate('2025-01-01', true)).toBe('يناير 2025');
});

test('weeks over several months are read as those months, and one at an end that is hardly there is marked', () => {
  const weeks = ['2026-04-26', '2026-05-03', '2026-05-10', '2026-05-17', '2026-05-24', '2026-05-31', '2026-06-07', '2026-06-14', '2026-06-21', '2026-06-28', '2026-07-05', '2026-07-12'];
  expect(monthSpans(weeks)).toEqual([
    { name: 'أبريل', first: 0, last: 0, partial: true },
    { name: 'مايو', first: 1, last: 5, partial: false },
    { name: 'يونيو', first: 6, last: 9, partial: false },
    { name: 'يوليو', first: 10, last: 11, partial: false },
  ]);
});

test('months of more than one year carry it', () => {
  expect(monthSpans(['2025-11-09', '2025-12-14', '2026-01-11']).map(({ name }) => name)).toEqual(['نوفمبر 2025', 'ديسمبر 2025', 'يناير 2026']);
});

test('months are not read into fewer than three, into months themselves, or into labels that are not all dates in order', () => {
  expect(monthSpans(['2026-11-09', '2026-12-14'])).toEqual([]);
  expect(monthSpans(['2026-10-01', '2026-11-01', '2026-12-01'])).toEqual([]);
  expect(monthSpans(['2026-10-09', '2026-11-09', t('value.null'), '2026-12-14'])).toEqual([]);
  expect(monthSpans(['2026-10-09', '2026-11-09', '2026-12-14', '2026-10-10'])).toEqual([]);
});
