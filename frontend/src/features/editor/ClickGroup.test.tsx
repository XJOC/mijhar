import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { DashboardFilter, VisualConfig } from '../../api/types';
import { ClickGroup } from './ClickGroup';

const city: DashboardFilter = { name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] };
const visual: VisualConfig = { x: 'city', y: ['n'], money: [] };

function render(extra: Partial<VisualConfig>, hasRows: boolean, filters: DashboardFilter[] = [city], type: 'bar' | 'kpi' = 'bar') {
  return renderToStaticMarkup(
    <ClickGroup type={type} visual={{ ...visual, ...extra }} onVisual={() => undefined} result={null} filters={filters} hasRows={hasRows} />,
  );
}

describe('the click settings of a card', () => {
  it('shows the switch on, and the filter a click on the column sets', () => {
    const html = render({}, false);
    expect(html).toContain('السماح بالنقر على هذه البطاقة');
    expect(html).toContain('checked=""');
    expect(html).toContain('النقر على «city» يفلتر «المدينة»');
    expect(html).not.toContain('يفتح الصفوف');
  });

  it('tells the admin to name the filter when none has the column name', () => {
    expect(render({}, false, [])).toContain('لا فلتر باسم «city»');
  });

  it('says a click opens the rows when the card has a rows query', () => {
    expect(render({}, true)).toContain('والنقر يفتح الصفوف');
  });

  it('says nothing about the connection once the switch is off', () => {
    const html = render({ click: 'off' }, true);
    expect(html).not.toContain('checked=""');
    expect(html).not.toContain('يفلتر «المدينة»');
    expect(html).not.toContain('يفتح الصفوف');
  });

  it('is not there for a type with no marks', () => {
    expect(render({}, false, [city], 'kpi')).toBe('');
  });
});
