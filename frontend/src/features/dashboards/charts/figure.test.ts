import { expect, test } from 'vitest';

import { formatFigure } from './figure';

test('a lone figure drops the long tail of an average and keeps every other digit it came with', () => {
  expect(formatFigure('271.481411')).toBe('271.48');
  expect(formatFigure('405.265000')).toBe('405.27');
  expect(formatFigure('-1234.555')).toBe('\u22121,234.56');
  expect(formatFigure('1284500.00')).toBe('1,284,500.00');
  expect(formatFigure('0.034512')).toBe('0.0345');
  expect(formatFigure('0.0000')).toBe('0.00');
});

test('an amount past what a double holds is rounded as text', () => {
  expect(formatFigure('18446744073709551615.995')).toBe('18,446,744,073,709,551,616.00');
});

test('what is not a DECIMAL is written as any cell is', () => {
  expect(formatFigure(5428)).toBe('5,428');
  expect(formatFigure('0501234567')).toBe('0501234567');
  expect(formatFigure('+5')).toBe('+5');
  expect(formatFigure(null)).toBe('NULL');
});
