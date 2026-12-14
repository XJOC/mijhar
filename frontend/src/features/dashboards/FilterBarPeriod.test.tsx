import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { DashboardFilter } from '../../api/types';
import { t } from '../../i18n';
import { FilterBar } from './FilterBar';
import { formatSpan } from './period';

function date(name: string, extra: Partial<DashboardFilter> = {}): DashboardFilter {
  return { name, label: `label-${name}`, kind: 'date', multiple: false, allowed_values: [], ...extra };
}

const CITY: DashboardFilter = { name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] };

function draw(filters: DashboardFilter[], applied: Record<string, string[]>): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <FilterBar owner={{ kind: 'dashboards', id: 1 }} filters={filters} applied={applied} onApply={() => undefined} />
    </MemoryRouter>,
  );
}

describe('a dashboard with a paired period', () => {
  const pair = [date('from', { range_to: 'to' }), date('to')];

  it('shows one chip in place of the two date fields, first in the bar', () => {
    const html = draw([CITY, ...pair], { from: ['@day:29'], to: ['@day:0'] });
    expect(html).toContain(t('period.label'));
    expect(html).toContain(t('period.last_30'));
    expect(html).not.toContain('label-from');
    expect(html).not.toContain('label-to');
    expect(html.indexOf(t('period.label'))).toBeLessThan(html.indexOf('المدينة'));
  });

  it('names a custom period by its dates and shows all time without a value', () => {
    const custom = draw(pair, { from: ['2026-10-01'], to: ['2026-10-31'] });
    expect(custom).toContain(formatSpan('2026-10-01', '2026-10-31'));
    expect(draw(pair, {})).toContain(t('period.all_time'));
  });

  it('has no apply button when the chip is all the bar holds, since it applies at once', () => {
    expect(draw(pair, {})).not.toContain(t('filters.apply'));
    expect(draw([CITY, ...pair], {})).toContain(t('filters.apply'));
  });

  it('applies a fixed single choice immediately and keeps multi-selection batched', () => {
    const city = { ...CITY, allowed_values: ['الرياض', 'جدة'] };
    expect(draw([city, ...pair], {})).not.toContain(t('filters.apply'));
    expect(draw([{ ...city, multiple: true }], {})).toContain(t('filters.apply'));
  });

  it('offers one clear action only when the address contains active filters', () => {
    expect(draw([CITY, ...pair], { city: [] })).not.toContain(t('filters.clear'));
    expect(draw([CITY, ...pair], { city: ['جدة'], from: ['@day:29'] }).split(t('filters.clear'))).toHaveLength(2);
  });

  it('keeps two date fields when nothing pairs them', () => {
    const html = draw([date('from'), date('to')], {});
    expect(html).toContain('label-from');
    expect(html).not.toContain(t('period.label'));
  });
});
