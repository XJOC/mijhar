import { afterEach, expect, test, vi } from 'vitest';

import { t } from '../../../i18n';
import {
  columnDecimals,
  decimalPlaces,
  formatAxisValue,
  formatCell,
  formatChange,
  formatFixed,
  formatMark,
  formatNumber,
  formatPercent,
  formatShare,
  groupSeparator,
  isDecimalText,
  isIdColumn,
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

afterEach(() => {
  vi.stubGlobal('navigator', { languages: ['ar'], language: 'ar' });
  vi.resetModules();
});

test('a German page writes decimal text, plain numbers and shares with the same signs', async () => {
  vi.stubGlobal('navigator', { languages: ['de'], language: 'de' });
  vi.resetModules();
  const german = await import('./format');
  expect(german.formatNumber('86871.32')).toBe('86.871,32');
  expect(german.formatNumber(86871.32)).toBe('86.871,32');
  expect(german.formatNumber('-1234567.50')).toBe('\u22121.234.567,50');
  expect(german.formatShare(0.8624)).toBe('86,2\u00a0%');
  // What the server sent is still read with its own point.
  expect(german.toNumber('86871.32')).toBe(86871.32);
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
  // Before many things the word says how much, and a card may say so of any such name.
  expect(isIdColumn('رقم المبيعات')).toBe(false);
  expect(isIdColumn('رقم المبيعات الشهري')).toBe(false);
  expect(isIdColumn('رقم الأعمال', ['رقم الأعمال'])).toBe(false);
  expect(isIdColumn('order_id', ['order_id'])).toBe(true);
});

test('what is not zero never reads as zero', () => {
  expect(formatNumber(0.0004)).toBe('0.0004');
  expect(formatFixed(0.0042, 2)).toBe('0.0042');
  expect(formatFixed(-0.0042, 2)).toBe('−0.0042');
  expect(formatFixed(0, 2)).toBe('0.00');
  expect(formatPercent(0.0003)).toBe('+0.03%');
  expect(formatPercent(-0.0003)).toBe('−0.03%');
  expect(formatChange(-0.0003)).toBe('0.03%');
  expect(formatShare(0.0004)).toBe('0.04%');
  expect(formatShare(0)).toBe('0.0%');
  // What is left of 0.1 + 0.2 - 0.3 is no figure.
  expect(formatFixed(0.1 + 0.2 - 0.3, 2)).toBe('0.00');
  expect(formatNumber(0.1 + 0.2 - 0.3)).toBe('0');
});

test('a value on its mark takes the unit of the largest beside it, from a hundred thousand', () => {
  expect(formatMark(54321, 99999)).toBe('54,321');
  expect(formatMark(413000, 413000)).toBe('413 ألف');
  expect(formatMark(1260000, 1260000)).toBe('1.26 مليون');
  expect(formatMark(413000, 1260000)).toBe('0.41 مليون');
  expect(formatMark(0, 1260000)).toBe('0');
});

test('a mark too small for the unit of the others takes its own', () => {
  expect(formatMark(3000, 1260000)).toBe('3,000');
  expect(formatMark(-3000, 1260000)).toBe('−3,000');
  expect(formatMark(150000, 5e9)).toBe('150 ألف');
  expect(formatMark(0.3, 5000)).toBe('0.3');
  expect(formatMark(0.0042, 12.5)).toBe('0.0042');
  expect(formatMark(0.1 + 0.2 - 0.3, 5000)).toBe('0');
});
