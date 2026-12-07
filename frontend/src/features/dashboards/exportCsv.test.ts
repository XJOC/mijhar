import { describe, expect, it } from 'vitest';

import { csvFileName, readExportHeaders } from './exportCsv';

describe('csvFileName', () => {
  it('keeps an Arabic title as it is', () => {
    expect(csvFileName('المبيعات حسب المدينة', 3)).toBe('المبيعات حسب المدينة.csv');
  });

  it('replaces characters file systems refuse', () => {
    expect(csvFileName('a/b\\c:d*e?"f<g>h|i\tj', 3)).toBe('a-b-c-d-e--f-g-h-i-j.csv');
  });

  it('falls back to the widget id when nothing is left', () => {
    expect(csvFileName('   ', 7)).toBe('widget-7.csv');
  });
});

describe('readExportHeaders', () => {
  it('reads a cut export', () => {
    const headers = new Headers({ 'X-Truncated': 'true', 'X-Row-Count': '5000' });
    expect(readExportHeaders(headers)).toEqual({ truncated: true, rowCount: 5000 });
  });

  it('reads a whole export, where X-Truncated is absent', () => {
    expect(readExportHeaders(new Headers({ 'X-Row-Count': '12' }))).toEqual({ truncated: false, rowCount: 12 });
  });

  it('gives no count for a missing or broken header', () => {
    expect(readExportHeaders(new Headers()).rowCount).toBeNull();
    expect(readExportHeaders(new Headers({ 'X-Row-Count': 'x' })).rowCount).toBeNull();
    expect(readExportHeaders(new Headers({ 'X-Row-Count': '-1' })).rowCount).toBeNull();
  });
});
