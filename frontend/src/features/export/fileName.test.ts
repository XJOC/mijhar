import { expect, test } from 'vitest';

import { cardPdfName, dashboardPdfName } from './fileName';

test('a dashboard PDF is named by its title', () => {
  expect(dashboardPdfName('مبيعات الشهر', null, 3)).toBe('مبيعات الشهر.pdf');
});

test('a one-tab export adds the tab name', () => {
  expect(dashboardPdfName('مبيعات الشهر', 'نظرة عامة', 3)).toBe('مبيعات الشهر - نظرة عامة.pdf');
});

test('characters file systems refuse become dashes, and an empty title falls back to the id', () => {
  expect(dashboardPdfName('a/b', null, 3)).toBe('a-b.pdf');
  expect(dashboardPdfName('  ', null, 3)).toBe('dashboard-3.pdf');
  expect(cardPdfName('', 7)).toBe('widget-7.pdf');
});
