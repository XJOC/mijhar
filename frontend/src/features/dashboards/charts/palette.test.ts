import { expect, test } from 'vitest';

import { mixHex, seriesColors, sliceColors } from './palette';

const palette = { accent: '#4cb5d5', prev: '#6b727d', panel: '#16191e' };

test('one series is the accent, two are the accent and the previous period', () => {
  expect(seriesColors(palette, 1)).toEqual(['#4cb5d5']);
  expect(seriesColors(palette, 2)).toEqual(['#4cb5d5', '#6b727d']);
});

test('past two series and in a pie the accent steps toward the panel', () => {
  const three = seriesColors(palette, 3);
  expect(three[0]).toBe('#4cb5d5');
  expect(new Set(three).size).toBe(3);
  expect(three).not.toContain('#6b727d');
  expect(sliceColors(palette, 7)[5]).toBe('#4cb5d5');
});

test('mixHex blends hex colors and leaves other forms alone', () => {
  expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
  expect(mixHex('#fff', '#000', 1)).toBe('#000000');
  expect(mixHex('rgb(1, 2, 3)', '#000', 0.5)).toBe('rgb(1, 2, 3)');
});
