import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { formatCell, formatNumber, formatPercent, toNumber } from './format';

test('toNumber keeps numbers and reads numbers sent as text', () => {
  expect(toNumber(42)).toBe(42);
  expect(toNumber(-3.5)).toBe(-3.5);
  expect(toNumber('1234.50')).toBe(1234.5);
  expect(toNumber('-0.25')).toBe(-0.25);
  expect(toNumber('18446744073709551615')).toBe(Number('18446744073709551615'));
});

test('toNumber gives null for anything that is not a number', () => {
  expect(toNumber(null)).toBeNull();
  expect(toNumber(true)).toBeNull();
  expect(toNumber('')).toBeNull();
  expect(toNumber('2024-01-31')).toBeNull();
  expect(toNumber('12 apples')).toBeNull();
  expect(toNumber(Number.NaN)).toBeNull();
});

test('formatNumber groups digits of a large integer sent as text without rounding', () => {
  expect(formatNumber('18446744073709551615')).toBe('18,446,744,073,709,551,615');
  expect(formatNumber(1234567)).toBe('1,234,567');
});

test('formatNumber keeps decimals', () => {
  expect(formatNumber(1234.5)).toBe('1,234.5');
  expect(formatNumber('-98765.125')).toBe('-98,765.125');
  expect(formatNumber(0.25)).toBe('0.25');
});

test('formatPercent signs the change', () => {
  expect(formatPercent(0.125)).toBe('+12.5%');
  expect(formatPercent(-0.2)).toBe('-20%');
  expect(formatPercent(0)).toBe('0%');
});

test('formatCell marks NULL and leaves text that is not a number as sent', () => {
  expect(formatCell(null)).toBe(t('value.null'));
  expect(formatCell('2024-01-31')).toBe('2024-01-31');
  expect(formatCell('99999999999999999999.99')).toBe('99,999,999,999,999,999,999.99');
  expect(formatCell(false)).toBe('false');
});
