import { describe, expect, it } from 'vitest';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { boardLinkValues, type BoardLinkMapping } from './boardLink';

function filter(name: string, extra: Partial<DashboardFilter> = {}): DashboardFilter {
  return { name, label: name, kind: 'text', multiple: false, allowed_values: [], ...extra };
}

const link: BoardLinkMapping = {
  column: 'city',
  target: 'delivery_city',
  filters: [{ source: 'order_month', target: 'purchase_month' }],
};
const mark = { column: 'city', value: 'جدة' };
const month = filter('order_month', { allowed_values: ['2026-10', '2026-11'] });
const source = [filter('city'), month, filter('channel')];
const city = filter('delivery_city', { allowed_values: ['جدة', 'الرياض'], default_values: ['الرياض'] });
const purchase = filter('purchase_month', { allowed_values: ['2026-10', '2026-11'] });
const destination = [city, purchase, filter('channel')];

describe('board link values', () => {
  it('sends only the clicked city and applied month without changing the source', () => {
    const applied: FilterValues = { city: [], order_month: ['2026-11'], channel: ['web'] };
    const values = boardLinkValues(link, mark, applied, source, destination);

    expect(values).toEqual({ delivery_city: ['جدة'], purchase_month: ['2026-11'] });
    expect(values?.purchase_month).not.toBe(applied.order_month);
    expect(applied).toEqual({ city: [], order_month: ['2026-11'], channel: ['web'] });
  });

  it('leaves a disabled month to the destination default even if the source has a month', () => {
    const defaults = [city, { ...purchase, default_values: ['2026-10'] }];
    const values = boardLinkValues({ ...link, filters: [] }, mark, { order_month: ['2026-11'] }, source, defaults);
    expect(values).toEqual({ delivery_city: ['جدة'] });
  });

  it('refuses a stale city or month instead of falling back to a wider result', () => {
    const applied = { order_month: ['2026-10'] };
    const november = ['2026-11'];
    expect(boardLinkValues(link, { ...mark, value: 'مكة' }, applied, source, destination)).toBeNull();
    expect(boardLinkValues(link, mark, applied, source, [city, { ...purchase, allowed_values: november }])).toBeNull();
    expect(boardLinkValues(link, mark, applied, [{ ...month, allowed_values: november }], destination)).toBeNull();
  });

  it('refuses duplicate targets, including a collision with the mark', () => {
    const applied = { order_month: ['2026-11'], channel: ['جدة'] };
    const repeated = { ...link, filters: [...link.filters, ...link.filters] };
    const collision = { ...link, filters: [{ source: 'channel', target: 'delivery_city' }] };
    expect(boardLinkValues(repeated, mark, applied, source, destination)).toBeNull();
    expect(boardLinkValues(collision, mark, applied, source, destination)).toBeNull();
  });

  it('requires a single raw mark of the configured column', () => {
    const applied = { city: ['جدة'], order_month: ['2026-11'] };
    expect(boardLinkValues(link, null, applied, source, destination)).toBeNull();
    expect(boardLinkValues(link, { ...mark, column: 'region' }, applied, source, destination)).toBeNull();
    expect(boardLinkValues(link, { ...mark, value: '  ' }, applied, source, [filter(city.name), purchase])).toBeNull();
  });

  it('rejects a missing mapped field, a changed kind or changed multiplicity', () => {
    const applied = { order_month: ['2026-10'] };
    expect(boardLinkValues(link, mark, applied, [], destination)).toBeNull();
    expect(boardLinkValues(link, mark, applied, source, [purchase])).toBeNull();
    expect(boardLinkValues(link, mark, applied, source, [city])).toBeNull();
    const dates = [city, filter(purchase.name, { kind: 'date' })];
    expect(boardLinkValues(link, mark, { order_month: ['2026-10-01'] }, [filter(month.name)], dates)).toBeNull();
    expect(boardLinkValues(link, mark, applied, source, [city, { ...purchase, multiple: true }])).toBeNull();
  });

  it('does not drop a required month or truncate a single selection', () => {
    const cases: FilterValues[] = [{}, { order_month: [] }, { order_month: [''] }, { order_month: ['2026-10', '2026-11'] }];
    for (const applied of cases) {
      expect(boardLinkValues(link, mark, applied, source, destination)).toBeNull();
    }
  });
});

describe('mapped filter types', () => {
  it('keeps a multiple selection in order and rejects the whole list if one value is stale', () => {
    const from = [{ ...month, multiple: true }];
    const to = [city, { ...purchase, multiple: true }];
    const applied = { order_month: ['2026-11', '2026-10'] };
    expect(boardLinkValues(link, mark, applied, from, to)).toEqual({
      delivery_city: ['جدة'],
      purchase_month: ['2026-11', '2026-10'],
    });
    const changed = [city, { ...purchase, multiple: true, allowed_values: ['2026-11'] }];
    expect(boardLinkValues(link, mark, applied, from, changed)).toBeNull();
  });

  it('checks numeric marks without rounding or formatting them', () => {
    const mapping = { column: 'id', target: 'order_id', filters: [] };
    const to = [filter('order_id', { kind: 'number' })];
    const value = '9007199254740993';
    expect(boardLinkValues(mapping, { column: 'id', value }, {}, [], to)).toEqual({ order_id: [value] });
    for (const bad of ['1,700', 'NaN', '1e400', '0x10']) {
      expect(boardLinkValues(mapping, { column: 'id', value: bad }, {}, [], to)).toBeNull();
    }
  });

  it('preserves a full list of 100 values and refuses overflow without truncating the source', () => {
    const from = [filter('ids', { multiple: true })];
    const to = [city, filter('orders', { multiple: true })];
    const mapping = { ...link, filters: [{ source: 'ids', target: 'orders' }] };
    const ids = Array.from({ length: 100 }, (_, index) => String(index));
    expect(boardLinkValues(mapping, mark, { ids }, from, to)?.orders).toEqual(ids);
    const overflow = { ids: [...ids, '100'] };
    expect(boardLinkValues(mapping, mark, overflow, from, to)).toBeNull();
    expect(overflow.ids).toHaveLength(101);
  });

  it('keeps date tokens unresolved and rejects invalid days', () => {
    const from = [filter(month.name, { kind: 'date' })];
    const to = [city, filter(purchase.name, { kind: 'date' })];
    for (const value of ['2024-02-29', '@month:1']) {
      expect(boardLinkValues(link, mark, { order_month: [value] }, from, to)?.purchase_month).toEqual([value]);
    }
    for (const value of ['2026-02-29', '@month:25', '@month_end:0']) {
      expect(boardLinkValues(link, mark, { order_month: [value] }, from, to)).toBeNull();
    }
  });
});
