import { expect, test } from 'vitest';

import { dayHeading, relative, secondsClock, stamp, when } from './logTime';

// Written from local moments, so the expectations hold in any time zone.
const NOW = new Date(2026, 11, 7, 10, 24, 0);
const server = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute, 5).toISOString().slice(0, 19).replace('T', ' ');

test('today and yesterday keep their hour, and an older day is its date', () => {
  expect(when(server(7, 9, 12), NOW)).toBe('اليوم 09:12');
  expect(when(server(6, 14, 32), NOW)).toBe('أمس 14:32');
  expect(when(server(3, 14, 32), NOW)).toBe('3 ديسمبر');
  expect(stamp(server(3, 14, 32), NOW)).toBe('3 ديسمبر 14:32');
  expect(secondsClock(server(7, 9, 12))).toBe('09:12:05');
});

test('the day heading names today and yesterday, and further back the weekday', () => {
  expect(dayHeading(server(7, 1, 0), NOW)).toBe('اليوم، 7 ديسمبر');
  expect(dayHeading(server(6, 23, 0), NOW)).toBe('أمس، 6 ديسمبر');
  expect(dayHeading(server(4, 8, 0), NOW)).toContain('الجمعة');
});

test('the last run is told as a time ago within the day', () => {
  expect(relative(server(7, 10, 24), NOW)).toBe('الآن');
  expect(relative(server(7, 10, 10), NOW)).toBe('قبل 13 دقيقة');
  expect(relative(server(7, 8, 20), NOW)).toBe('قبل ساعتين');
  expect(relative(server(6, 8, 20), NOW)).toBe('أمس 08:20');
});
