import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { Debouncer, PREVIEW_DELAY_MS } from './useDebouncedValue';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('the preview waits 800 ms after the last change', () => {
  expect(PREVIEW_DELAY_MS).toBe(800);
});

test('a burst of changes settles once, on the last value, after the quiet time', () => {
  const settled: string[] = [];
  const debouncer = new Debouncer<string>((value) => settled.push(value), PREVIEW_DELAY_MS);
  for (const letter of ['ا', 'ال', 'الط', 'الطل']) {
    debouncer.push(letter);
    vi.advanceTimersByTime(300);
  }
  expect(settled).toEqual([]);
  vi.advanceTimersByTime(PREVIEW_DELAY_MS);
  expect(settled).toEqual(['الطل']);
});

test('a value that arrives exactly at the delay still counts as settled', () => {
  const settled: number[] = [];
  const debouncer = new Debouncer<number>((value) => settled.push(value), 800);
  debouncer.push(1);
  vi.advanceTimersByTime(800);
  expect(settled).toEqual([1]);
});

test('cancelling drops the pending value, as when the editor closes', () => {
  const settled: number[] = [];
  const debouncer = new Debouncer<number>((value) => settled.push(value), 800);
  debouncer.push(1);
  debouncer.cancel();
  vi.advanceTimersByTime(5000);
  expect(settled).toEqual([]);
});
