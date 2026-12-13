import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { DashboardFilter, VisualConfig } from '../../api/types';
import { t } from '../../i18n';
import { ClickGroup } from './ClickGroup';
import type { CardAccess } from './useBuilderCard';

const city: DashboardFilter = { name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] };
const visual: VisualConfig = { x: 'city', y: ['n'], money: [] };

function render(extra: Partial<VisualConfig>, hasRows: boolean, filters: DashboardFilter[] = [city], type: 'bar' | 'kpi' = 'bar', access: CardAccess = 'admin') {
  return renderToStaticMarkup(
    <ClickGroup access={access} type={type} visual={{ ...visual, ...extra }} onVisual={() => undefined} result={null} filters={filters} hasRows={hasRows} />,
  );
}

describe('the click settings of a card', () => {
  it.each(['admin', 'uses'] as const)('lets %s change the switch and shows the filter a click sets', (access) => {
    const html = render({}, false, [city], 'bar', access);
    expect(html).toContain('السماح بالنقر على هذه البطاقة');
    expect(html).toContain('checked=""');
    expect(html).not.toContain('disabled=""');
    expect(html).toContain(t('editor.click_hint'));
    expect(html).toContain('النقر على «city» يفلتر «المدينة»');
    expect(html).not.toContain('يفتح الصفوف');
  });

  it('tells the admin to name the filter when none has the column name', () => {
    expect(render({}, false, [])).toContain('لا فلتر باسم «city»');
  });

  it('describes saved rows without instructions to change clicking or name a filter for looks', () => {
    const html = render({}, true, [], 'bar', 'looks');
    expect(html).toContain(t('editor.click_rows'));
    expect(html).toContain(t('build.other_database'));
    expect(html).not.toContain(t('editor.click_hint'));
    expect(html).not.toContain('لا فلتر باسم «city»');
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
