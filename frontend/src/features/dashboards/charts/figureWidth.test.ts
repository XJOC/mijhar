import { afterEach, expect, test, vi } from 'vitest';

import { figureEm, splitFraction } from './figureWidth';

test('a figure of three digits or more before the point is split, so its fraction is written small', () => {
  expect(splitFraction('1,234.50')).toEqual(['1,234', '.50']);
  expect(splitFraction('\u2212538.25')).toEqual(['\u2212538', '.25']);
});

test('a small or whole figure stays as one', () => {
  for (const text of ['4.7', '12.5%', '1,234', '54.25']) {
    expect(splitFraction(text)).toEqual([text, '']);
  }
});

afterEach(() => {
  vi.stubGlobal('navigator', { languages: ['ar'], language: 'ar' });
  vi.resetModules();
});

test('a page whose decimals start with a comma splits at the comma', async () => {
  vi.stubGlobal('navigator', { languages: ['de'], language: 'de' });
  vi.resetModules();
  const german = await import('./figureWidth');
  expect(german.splitFraction('1.234,50')).toEqual(['1.234', ',50']);
  expect(german.splitFraction('1.234')).toEqual(['1.234', '']);
});

test('a figure takes less room for its small fraction, and more for the riyal symbol', () => {
  const whole = figureEm('1234', '', false);
  const digit = figureEm('1', '', false);
  expect(whole).toBeCloseTo(4 * digit);
  expect(figureEm('1234', '50', false) - whole).toBeGreaterThan(0);
  expect(figureEm('1234', '50', false) - whole).toBeLessThan(2 * digit);
  expect(figureEm('1234', '', true)).toBeGreaterThan(whole);
});
