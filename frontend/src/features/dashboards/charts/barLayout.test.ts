import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { barLayout } from './barLayout';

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
