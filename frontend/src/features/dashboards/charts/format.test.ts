import { afterEach, expect, test, vi } from 'vitest';

import { t } from '../../../i18n';
import {
  formatAxisValue,
  formatDateLabels,
  formatMark,
  formatDateTime,
  columnDecimals,
  decimalPlaces,
  formatCell,
  formatFixed,
  formatNumber,
  groupSeparator,
  formatShare,
  formatPercent,
  isDecimalText,
  isIdColumn,
  omittedYear,
  isMonthColumn,
  writtenDate,
  isNumericCell,
  readPlaces,
  toNumber,
} from './format';

test('toNumber keeps numbers and reads numbers sent as text', () => {
  expect(toNumber(42)).toBe(42);
  expect(toNumber(-3.5)).toBe(-3.5);
  expect(toNumber('1234.50')).toBe(1234.5);
  expect(toNumber('-0.25')).toBe(-0.25);
  expect(toNumber('18446744073709551615')).toBe(Number('18446744073709551615'));
});

test('isDecimalText accepts digits with a sign and one point, as DECIMAL prints them', () => {
  for (const text of ['47.10', '0.00', '-0.50', '+5', '0', '123456789012345678901234567890']) {
    expect(isDecimalText(text)).toBe(true);
  }
});

test('isDecimalText refuses exponents, leading zeros and anything else', () => {
  for (const text of ['1e5', '0501234567', '00', '.5', '5.', '-', '', '1,5', '1 5', 'NaN', 'Infinity', '0x1f']) {
    expect(isDecimalText(text)).toBe(false);
  }
});

test('isNumericCell takes numbers and decimal text, not other values', () => {
  expect(isNumericCell(47.1)).toBe(true);
  expect(isNumericCell('47.10')).toBe(true);
  expect(isNumericCell('0501234567')).toBe(false);
  expect(isNumericCell('2024-01-31')).toBe(false);
  expect(isNumericCell(true)).toBe(false);
  expect(isNumericCell(null)).toBe(false);
});

test('toNumber gives null for anything that is not a number', () => {
  expect(toNumber(null)).toBeNull();
  expect(toNumber(true)).toBeNull();
  expect(toNumber('')).toBeNull();
  expect(toNumber('2024-01-31')).toBeNull();
  expect(toNumber('12 apples')).toBeNull();
  expect(toNumber(Number.NaN)).toBeNull();
  expect(toNumber('1e5')).toBeNull();
  expect(toNumber('0501234567')).toBeNull();
});

test('formatNumber groups digits of a large integer sent as text without rounding', () => {
  expect(formatNumber('18446744073709551615')).toBe('18,446,744,073,709,551,615');
  expect(formatNumber(1234567)).toBe('1,234,567');
});

test('formatNumber keeps decimals', () => {
  expect(formatNumber(1234.5)).toBe('1,234.5');
  expect(formatNumber('-98765.125')).toBe('\u221298,765.125');
  expect(formatNumber(0.25)).toBe('0.25');
});

test('formatNumber keeps every digit of decimal text, trailing zeros included', () => {
  expect(formatNumber('47.10')).toBe('47.10');
  expect(formatNumber('0.00')).toBe('0.00');
  expect(formatNumber('-0.50')).toBe('\u22120.50');
  expect(formatNumber('1234567.5000')).toBe('1,234,567.5000');
  expect(formatNumber('-123456789012345678901234.123456')).toBe('\u2212123,456,789,012,345,678,901,234.123456');
});

test('formatPercent signs the change', () => {
  expect(formatPercent(0.125)).toBe('+12.5%');
  expect(formatPercent(-0.2)).toBe('\u221220%');
  expect(formatPercent(0)).toBe('0%');
});

test('formatCell marks NULL and leaves text that is not a number as sent', () => {
  expect(formatCell(null)).toBe(t('value.null'));
  expect(formatCell('2024-01-31')).toBe('2024-01-31');
  expect(formatCell('99999999999999999999.99')).toBe('99,999,999,999,999,999,999.99');
  expect(formatCell('47.10')).toBe('47.10');
  expect(formatCell('0501234567')).toBe('0501234567');
  expect(formatCell(false)).toBe('false');
});

test('a drop takes a true minus sign', () => {
  expect(formatPercent(-0.023)).toBe('\u22122.3%');
  expect(formatPercent(0.124)).toBe('+12.4%');
});

// Every label of one value axis, written as Chart.js asks for them.
const axisLabels = (axis: number[]) => axis.map((value) => formatAxisValue(value, axis));

test('an axis below 10,000 keeps whole numbers with separators, never one label in thousands', () => {
  expect(axisLabels([0, 200, 400, 600, 800, 1000])).toEqual(['0', '200', '400', '600', '800', '1,000']);
  expect(axisLabels([0, 2500, 5000, 7500])).toEqual(['0', '2,500', '5,000', '7,500']);
  expect(axisLabels([0, 0.25, 0.5])).toEqual(['0', '0.25', '0.5']);
});

test('an axis from 10,000 writes every label in thousands', () => {
  const thousand = t('unit.thousand');
  expect(axisLabels([0, 2000, 4000, 6000, 8000, 10000])).toEqual(['0', `2 ${thousand}`, `4 ${thousand}`, `6 ${thousand}`, `8 ${thousand}`, `10 ${thousand}`]);
  expect(axisLabels([0, 50000, 100000, 150000])).toEqual(['0', `50 ${thousand}`, `100 ${thousand}`, `150 ${thousand}`]);
});

test('an axis from a million writes every label in millions, and from a billion in billions', () => {
  const million = t('unit.million');
  expect(axisLabels([0, 500000, 1000000, 1500000])).toEqual(['0', `0.5 ${million}`, `1 ${million}`, `1.5 ${million}`]);
  // A label between round steps keeps its digits, so it names its own gridline.
  expect(axisLabels([0, 250000, 500000, 750000, 1000000, 1250000])).toEqual([
    '0',
    `0.25 ${million}`,
    `0.5 ${million}`,
    `0.75 ${million}`,
    `1 ${million}`,
    `1.25 ${million}`,
  ]);
  const billion = t('unit.billion');
  expect(axisLabels([0, 500000000, 1000000000])).toEqual(['0', `0.5 ${billion}`, `1 ${billion}`]);
});

test('an axis below zero takes its unit from the largest size and a true minus sign', () => {
  const thousand = t('unit.thousand');
  expect(axisLabels([-150000, -100000, -50000, 0, 50000])).toEqual([
    `\u2212150 ${thousand}`,
    `\u2212100 ${thousand}`,
    `\u221250 ${thousand}`,
    '0',
    `50 ${thousand}`,
  ]);
  expect(axisLabels([-1000, -500, 0, 500])).toEqual(['\u22121,000', '\u2212500', '0', '500']);
});

test('a negative number takes a true minus sign, as a number and as text', () => {
  expect(formatNumber(-1234567)).toBe('\u22121,234,567');
  expect(formatCell(-45000.5)).toBe('\u221245,000.5');
  expect(formatCell('-1786.80')).toBe('\u22121,786.80');
  expect(formatNumber('+5')).toBe('+5');
});

test('a large integer and DECIMAL text are grouped with their own digits', () => {
  expect(formatCell(9007199254740991)).toBe('9,007,199,254,740,991');
  expect(formatCell('18446744073709551615')).toBe('18,446,744,073,709,551,615');
  expect(formatCell('1786.80')).toBe('1,786.80');
  expect(formatCell('1000000.000')).toBe('1,000,000.000');
});

test('an identifier column reads as stored, without grouping', () => {
  for (const name of ['id', 'ID', 'user_id', 'Order_ID']) {
    expect(isIdColumn(name)).toBe(true);
  }
  for (const name of ['idea', 'paid', 'identity', 'ids', 'total']) {
    expect(isIdColumn(name)).toBe(false);
  }
  expect(formatCell(1234567, true)).toBe('1234567');
  expect(formatCell('18446744073709551615', true)).toBe('18446744073709551615');
  expect(formatCell(-12, true)).toBe('-12');
  expect(formatCell(null, true)).toBe(t('value.null'));
});

test('a value that is not a number stays as sent', () => {
  for (const text of ['2024-01-31', '0501234567', 'abc 1234', '1e5', '12,345']) {
    expect(formatCell(text)).toBe(text);
  }
  expect(formatCell(true)).toBe('true');
});

test('a value drawn from a DECIMAL column keeps the column\'s digits after the point', () => {
  expect(decimalPlaces('44906.00')).toBe(2);
  expect(decimalPlaces('-0.5')).toBe(1);
  expect(decimalPlaces('12')).toBe(0);
  expect(decimalPlaces(12.5)).toBeNull();
  expect(decimalPlaces('2024-01-31')).toBeNull();
  expect(columnDecimals(['1.50', null, '2.25'])).toBe(2);
  expect(columnDecimals([1.5, null])).toBeNull();
  expect(formatFixed(44906, 2)).toBe('44,906.00');
  expect(formatFixed(-1234.5, 2)).toBe('\u22121,234.50');
});

test('an average is drawn with the digits that are read of it, and a small ratio with the first that say something', () => {
  // MySQL sends the average of a DECIMAL(10,2) with six digits after the point.
  expect(columnDecimals(['284.374718', '1.500000', null])).toBe(2);
  expect(columnDecimals(['0.345100', '0.020000'])).toBe(3);
  expect(columnDecimals(['0.0345'])).toBe(4);
  expect(columnDecimals(['0.0000'])).toBe(2);
  // Never more than it came with, and never more than a DECIMAL can hold.
  expect(columnDecimals(['0.5'])).toBe(1);
  expect(readPlaces(1e-200)).toBe(30);
});

test('a column of plain numbers is grouped as it is, never rounded to a scale', () => {
  expect(formatFixed(76454.6, null)).toBe('76,454.6');
  expect(formatFixed(-3, null)).toBe('\u22123');
});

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

test('a share is an unsigned percentage with one decimal', () => {
  expect(formatShare(0.8624)).toBe('86.2%');
  expect(formatShare(1)).toBe('100.0%');
  expect(formatShare(0.04004)).toBe('4.0%');
  expect(formatShare(1.077)).toBe('107.7%');
});

test('the thousands separator of text numbers follows the locale', () => {
  expect(groupSeparator('en-US')).toBe(',');
  expect(groupSeparator('de-u-nu-latn')).toBe('.');
  expect(groupSeparator('fr-u-nu-latn')).toMatch(/^\s$/u);
});

test('an Arabic name that starts with the word for a number of something is an identifier', () => {
  expect(isIdColumn('رقم الطلب')).toBe(true);
  expect(isIdColumn('رقم')).toBe(true);
  expect(isIdColumn('أرقام المبيعات')).toBe(false);
  expect(isIdColumn('متوسط رقم الطلب')).toBe(false);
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

test('a value on its mark takes the unit of the largest beside it, from a hundred thousand', () => {
  expect(formatMark(54321, 99999)).toBe('54,321');
  expect(formatMark(413000, 413000)).toBe('413 ألف');
  expect(formatMark(1260000, 1260000)).toBe('1.26 مليون');
  expect(formatMark(413000, 1260000)).toBe('0.41 مليون');
  expect(formatMark(0, 1260000)).toBe('0');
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
