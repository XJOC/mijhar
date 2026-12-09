import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { DashboardFilter } from '../../api/types';
import { drillTarget, type MarkTarget } from './drill';
import type { PickRequest } from './drillContext';
import { MarkMenu } from './MarkMenu';

const city: DashboardFilter = { name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] };

function menu(target: MarkTarget, applied: Record<string, string[]> = {}): string {
  const request: PickRequest = { target, source: 'الطلبات', cardId: 5, point: { x: 100, y: 100, touch: false }, figure: '1,500', returnTo: null };
  return renderToStaticMarkup(<MarkMenu request={request} applied={applied} onChoose={() => undefined} onClose={() => undefined} />);
}

describe('the mark menu', () => {
  it('lists the filter first and the rows second, under the value and the card figure', () => {
    const html = menu(drillTarget('city', 'الرياض', [city], true) as MarkTarget);
    expect(html.indexOf('فلترة اللوحة بـ «الرياض»')).toBeGreaterThan(-1);
    expect(html.indexOf('عرض الصفوف')).toBeGreaterThan(html.indexOf('فلترة اللوحة'));
    expect(html).toContain('1,500');
    expect(html.match(/role="menuitem"/g)).toHaveLength(2);
  });

  it('reads "remove" for a filter that already holds the value', () => {
    const html = menu(drillTarget('city', 'الرياض', [city], true) as MarkTarget, { city: ['الرياض'] });
    expect(html).toContain('إزالة فلتر «الرياض»');
    expect(html).not.toContain('فلترة اللوحة بـ');
  });

  it('has one item when the mark has one action', () => {
    expect(menu(drillTarget('city', 'الرياض', [city]) as MarkTarget).match(/role="menuitem"/g)).toHaveLength(1);
    const rowsOnly = menu(drillTarget('region', 'x', [city], true) as MarkTarget);
    expect(rowsOnly.match(/role="menuitem"/g)).toHaveLength(1);
    expect(rowsOnly).toContain('عرض الصفوف');
    expect(rowsOnly).not.toContain('فلترة');
  });
});
