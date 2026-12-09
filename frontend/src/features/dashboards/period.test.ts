import { describe, expect, it } from 'vitest';

import type { DashboardFilter } from '../../api/types';
import { t } from '../../i18n';
import { checkDates } from './PeriodChip';
import { describePeriod, findPeriod, formatSpan, PRESETS, readPeriod, resolveDate } from './period';

function filter(name: string, extra: Partial<DashboardFilter> = {}): DashboardFilter {
  return { name, label: name, kind: 'date', multiple: false, allowed_values: [], ...extra };
}

// 9 December 2026 in the browser's own zone, as `new Date(y, m, d)` builds it.
const TODAY = new Date(2026, 11, 9, 23, 30);

describe('relative dates for display', () => {
  it('counts days back from the browser date', () => {
    expect(resolveDate('@day:0', TODAY)).toBe('2026-12-09');
    expect(resolveDate('@day:29', TODAY)).toBe('2026-11-10');
    expect(resolveDate('@day:366', TODAY)).toBe('2025-12-08');
  });

  it('gives the first and the last day of a month back', () => {
    expect(resolveDate('@month:0', TODAY)).toBe('2026-12-01');
    expect(resolveDate('@month:1', TODAY)).toBe('2026-11-01');
    expect(resolveDate('@month_end:1', TODAY)).toBe('2026-11-30');
    expect(resolveDate('@month_end:10', TODAY)).toBe('2026-02-28');
    expect(resolveDate('@month_end:1', new Date(2024, 2, 31))).toBe('2024-02-29');
    expect(resolveDate('@month_end:12', TODAY)).toBe('2025-12-31');
  });

  it('keeps plain dates and refuses anything else', () => {
    expect(resolveDate('2026-10-01', TODAY)).toBe('2026-10-01');
    expect(resolveDate('@week:1', TODAY)).toBeNull();
    expect(resolveDate('soon', TODAY)).toBeNull();
  });
});

describe('what the two values say', () => {
  it('names each ready-made period by its exact words', () => {
    for (const preset of PRESETS) {
      expect(readPeriod(preset.from, preset.to)).toEqual({ kind: 'preset', preset });
    }
  });

  it('reads two blanks as all time and anything else as custom', () => {
    expect(readPeriod(undefined, undefined)).toEqual({ kind: 'all' });
    expect(readPeriod('', '')).toEqual({ kind: 'all' });
    expect(readPeriod('2026-10-01', '2026-10-31')).toEqual({ kind: 'custom', from: '2026-10-01', to: '2026-10-31' });
    expect(readPeriod('@day:29', undefined)).toEqual({ kind: 'custom', from: '@day:29', to: '' });
    // The same words in another pairing are not a preset.
    expect(readPeriod('@day:6', '@day:1').kind).toBe('custom');
  });
});

describe('the dates the chip writes', () => {
  it('joins days with an en dash and shows the year only across years', () => {
    expect(formatSpan('2026-11-10', '2026-12-09')).toMatch(/^10 .+ – 9 .+$/);
    expect(formatSpan('2026-10-01', '2026-10-31')).toMatch(/^1 – 31 [^\d]+$/);
    expect(formatSpan('2026-12-09', '2026-12-09')).toMatch(/^9 [^\d]+$/);
    expect(formatSpan('2025-12-20', '2026-01-10')).toMatch(/2025.+2026/);
    expect(formatSpan('2026-10-01', '2026-10-31')).not.toMatch(/2026/);
  });

  it('describes a preset by name with its dates, and a custom period by its dates alone', () => {
    const last30 = describePeriod(readPeriod('@day:29', '@day:0'), TODAY);
    expect(last30.name).toBe(t('period.last_30'));
    expect(last30.dates).toBe(formatSpan('2026-11-10', '2026-12-09'));
    const custom = describePeriod(readPeriod('2026-10-01', '2026-10-31'), TODAY);
    expect(custom).toEqual({ name: formatSpan('2026-10-01', '2026-10-31'), dates: '' });
    expect(describePeriod({ kind: 'all' }, TODAY)).toEqual({ name: t('period.all_time'), dates: '' });
    expect(describePeriod(readPeriod('2026-10-01', ''), TODAY).name).toBe(t('period.from_only').replace('{date}', formatSpan('2026-10-01', '2026-10-01')));
  });
});

describe('which filters make the chip', () => {
  it('pairs the filter that names another date filter', () => {
    const from = filter('from', { range_to: 'to' });
    const to = filter('to');
    expect(findPeriod([filter('city', { kind: 'text' }), from, to])).toEqual({ from, to });
  });

  it('finds nothing without a pair, or when the pair is not two date filters', () => {
    expect(findPeriod([filter('from'), filter('to')])).toBeNull();
    expect(findPeriod([filter('from', { range_to: 'gone' })])).toBeNull();
    expect(findPeriod([filter('from', { range_to: 'to' }), filter('to', { kind: 'text' })])).toBeNull();
    expect(findPeriod([filter('from', { range_to: 'from' })])).toBeNull();
  });
});

describe('the two custom dates', () => {
  it('need both, and the start may not be after the end', () => {
    expect(checkDates('', '2026-10-31')).toBe('period.missing');
    expect(checkDates('2026-10-01', '')).toBe('period.missing');
    expect(checkDates('2026-11-01', '2026-10-31')).toBe('period.reversed');
    expect(checkDates('2026-10-31', '2026-10-31')).toBeNull();
    expect(checkDates('2026-10-01', '2026-10-31')).toBeNull();
  });
});
