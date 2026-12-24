import { expect, test } from 'vitest';

import type { QueryResult } from '../../../api/types';
import { t } from '../../../i18n';
import { barLayout, barWidth, drawsBarList, inlineBar } from './barLayout';

function days(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `2024-03-${String(index + 1).padStart(2, '0')}`);
}

function categories(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `فئة ${String(index + 1)}`);
}

test('five cities are a list', () => {
  expect(barLayout(['الرياض', 'جدة', 'الدمام', 'مكة', 'المدينة'])).toBe('list');
});

test('thirty days are columns', () => {
  expect(barLayout(days(30))).toBe('columns');
});

test('thirteen categories are columns', () => {
  expect(barLayout(categories(13))).toBe('columns');
});

test('twelve categories are a list', () => {
  expect(barLayout(categories(12))).toBe('list');
});

test('a few dates, months, date-times or times are columns', () => {
  expect(barLayout(days(3))).toBe('columns');
  expect(barLayout(['2024-01', '2024-02'])).toBe('columns');
  expect(barLayout(['2024-01-05 10:30:00', '2024-01-05T11:00:00'])).toBe('columns');
  expect(barLayout(['09:00', '10:00:00'])).toBe('columns');
});

test('a NULL label does not hide a time axis', () => {
  expect(barLayout(['2024-01-01', t('value.null'), '2024-01-03'])).toBe('columns');
});

test('categories that only start like a date stay a list', () => {
  expect(barLayout(['2024-01 خطة', 'أخرى'])).toBe('list');
  expect(barLayout([t('value.null')])).toBe('list');
});

function byLabel(labels: string[]): QueryResult {
  return { columns: ['x', 'n'], rows: labels.map((label, index) => [label, index]), truncated: false };
}

test('a widget draws a list only for one series of bars over categories', () => {
  const one = { x: 'x', y: ['n'], money: [] };
  expect(drawsBarList('bar', one, byLabel(['الرياض', 'جدة']))).toBe(true);
  expect(drawsBarList('bar', one, byLabel(days(30)))).toBe(false);
  expect(drawsBarList('bar', { x: 'x', y: ['n', 'n'], money: [] }, byLabel(['الرياض']))).toBe(false);
  expect(drawsBarList('line', one, byLabel(['الرياض']))).toBe(false);
});

test('before the result arrives one series of bars is taken for a list', () => {
  expect(drawsBarList('bar', { x: 'x', y: ['n'], money: [] }, undefined)).toBe(true);
});

test('beside its value the longest bar leaves room for the figure; under it the bar takes the row', () => {
  expect(barWidth(200, 200, 'inline')).toBe(76);
  expect(barWidth(200, 200, 'stacked')).toBe(100);
  expect(barWidth(50, 200, 'inline')).toBe(19);
  expect(barWidth(50, 200, 'stacked')).toBe(25);
});

test('beside a long figure every bar gives up the same share, so lengths stay in proportion', () => {
  const room = 'max(0px, min(76%, 100% - 14ch - 10px))';
  expect(inlineBar(200, 200, 14)).toBe(`calc(${room} * 1.0000)`);
  expect(inlineBar(50, 200, 14)).toBe(`calc(${room} * 0.2500)`);
  expect(inlineBar(null, 200, 14)).toBe(`calc(${room} * 0.0000)`);
});

test('a NULL, a negative value or an all-zero list draws no bar in either row', () => {
  for (const row of ['inline', 'stacked'] as const) {
    expect(barWidth(null, 200, row)).toBe(0);
    expect(barWidth(-40, 200, row)).toBe(0);
    expect(barWidth(0, 0, row)).toBe(0);
  }
});
