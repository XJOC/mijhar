import { describe, expect, it } from 'vitest';

import { destination } from './destination';
import type { Row } from './rows';

const card: Row = { kind: 'card', key: 'c31', id: 31, dashboardId: 9, dashboardName: 'مبيعات الشهر', name: 'الإيرادات', chartType: 'kpi', last: true };
const dashboard: Row = { kind: 'dashboard', key: 'd9', id: 9, name: 'مبيعات الشهر', location: '', context: false };
const away = { pathname: '/data/2', search: '' };
const open = { pathname: '/dashboards/9', search: '?city=%D8%AC%D8%AF%D8%A9&tab=3' };

describe('destination', () => {
  it('opens a card on its dashboard, named in the address', () => {
    expect(destination(card, away)).toBe('/dashboards/9?card=31');
  });

  it('keeps the filters and the tab of the dashboard that is open', () => {
    expect(destination(card, open)).toBe('/dashboards/9?city=%D8%AC%D8%AF%D8%A9&tab=3&card=31');
    expect(destination(dashboard, open)).toBe('/dashboards/9?city=%D8%AC%D8%AF%D8%A9&tab=3');
    expect(destination(dashboard, { pathname: '/dashboards/91', search: '?tab=3' })).toBe('/dashboards/9');
  });

  it('opens a folder’s page, and a table by its database', () => {
    expect(destination({ kind: 'folder', key: 'f4', id: 4, name: 'المبيعات', location: '', project: false, dashboards: 1 }, away)).toBe('/folders/4');
    expect(destination({ kind: 'table', key: 't2:طلبات %', databaseId: 2, name: 'طلبات %' }, away)).toBe('/data/2/%D8%B7%D9%84%D8%A8%D8%A7%D8%AA%20%25');
  });

  it('opens a saved question’s own page', () => {
    expect(destination({ kind: 'question', key: 'q7', id: 7, name: 'مبيعات المدن', location: '', chartType: 'bar' }, open)).toBe('/questions/7');
  });

  it('leads nowhere from a row that acts in place', () => {
    expect(destination({ kind: 'more', key: 'm9', dashboardId: 9, count: 2 }, away)).toBeNull();
    expect(destination({ kind: 'unavailable', key: 'u8', name: 'المستودع' }, away)).toBeNull();
  });
});
