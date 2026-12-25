import { describe, expect, test } from 'vitest';

import { readRefresh, refreshDelay, refreshOffered, withoutRefresh, writeRefresh } from './autoRefresh';
import { writeFilterValues } from './filters';
import { withOpenTab } from './tabs';

const MINUTE = 60_000;
const at = (search: string) => new URLSearchParams(search);

describe('the interval in the address', () => {
  test('only the listed minutes are read', () => {
    for (const minutes of [1, 5, 15, 30, 60]) {
      expect(readRefresh([], at(`refresh=${String(minutes)}`))).toBe(minutes);
    }
    for (const junk of ['', 'refresh=', 'refresh=0', 'refresh=2', 'refresh=05', 'refresh=5.0', 'refresh=-5', 'refresh=often']) {
      expect(readRefresh([], at(junk))).toBeNull();
    }
  });

  test('a filter of the same name owns the parameter', () => {
    const filters = [{ name: 'refresh' }];
    expect(refreshOffered(filters)).toBe(false);
    expect(readRefresh(filters, at('refresh=5'))).toBeNull();
    expect(withoutRefresh('https://x.test/dashboards/1?refresh=5', filters)).toBe('https://x.test/dashboards/1?refresh=5');
  });

  test('it is written beside the rest and taken away', () => {
    expect(writeRefresh(at('city=a'), 5).toString()).toBe('city=a&refresh=5');
    expect(writeRefresh(at('city=a&refresh=5'), null).toString()).toBe('city=a');
  });

  test('it survives changing a filter and a tab', () => {
    const filtered = writeFilterValues([{ name: 'city', label: 'City', kind: 'text', multiple: false, allowed_values: [] }], { city: ['b'] }, at('city=a&refresh=15'));
    expect(withOpenTab(filtered, { id: 3 }).toString()).toBe('refresh=15&city=b&tab=3');
  });

  test('a copied link does not carry it', () => {
    expect(withoutRefresh('https://x.test/dashboards/1?city=a&refresh=5&tab=2', [])).toBe('https://x.test/dashboards/1?city=a&tab=2');
    expect(withoutRefresh('https://x.test/dashboards/1', [])).toBe('https://x.test/dashboards/1');
  });
});

describe('when the next refresh is due', () => {
  test('counts from the last one', () => {
    expect(refreshDelay(1000, 5, 1000, false)).toBe(5 * MINUTE);
    expect(refreshDelay(1000, 5, 1000 + 2 * MINUTE, false)).toBe(3 * MINUTE);
  });

  test('a hidden page waits, however long ago the time passed', () => {
    expect(refreshDelay(0, 1, 10 * MINUTE, true)).toBeNull();
  });

  test('a return after the time passed refreshes at once', () => {
    expect(refreshDelay(0, 5, 30 * MINUTE, false)).toBe(0);
  });
});
