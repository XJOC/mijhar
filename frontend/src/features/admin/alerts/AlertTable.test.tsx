import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { Alert } from '../../../api/types';
import { t } from '../../../i18n';
import { AlertTable, AlertTableSkeleton } from './AlertTable';
import type { DashboardPlace } from './cardIndex';

const NOW = new Date('2026-12-06T17:20:00Z');

function alert(partial: Partial<Alert> & { id: number }): Alert {
  return {
    widget_id: 1, card_title: 'c', dashboard_id: 100, filter_labels: {}, name: `alert ${String(partial.id)}`, value: {}, op: 'gt', limit: '50', filters: {}, frequency: 'hourly', hour: null, repeat: 'once',
    recipients: [{ user_id: 1, name: 'a', email: 'a@x', left: false }], paused: false, state: 'met', state_since: '2026-12-06 16:00:00', last_value: '57',
    last_checked_at: '2026-12-06 17:00:00', last_error_code: null, next_check_at: null, ...partial,
  };
}

const draw = (alerts: Alert[], selectedId: number | null = null) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <AlertTable alerts={alerts} places={new Map()} selectedId={selectedId} now={NOW} offset="+03:00" />
    </MemoryRouter>,
  );

test('every row says its state in a word as well as a mark, and links to the alert in the list', () => {
  const html = draw([alert({ id: 1 }), alert({ id: 2, state: 'ok' })]);
  expect(html).toContain(t('alert.state.met'));
  expect(html).toContain(t('alert.state.ok'));
  expect(html).toContain('href="/settings/alerts/1"');
  expect(html).toContain('href="/settings/alerts/2"');
});

test('the row says the folder and dashboard of the dashboard the alert names', () => {
  const folder = (id: number, name: string) => ({ id, name, path_only: false, folders: [], dashboards: [] });
  const dashboard = { id: 100, title: 'الطلبات اليومية', card_count: 1, updated_at: '', favorite: false, outline: [] };
  const places = new Map<number, DashboardPlace>([[100, { dashboard, path: [folder(1, 'المتجر'), folder(10, 'المبيعات')] }]]);
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <AlertTable alerts={[alert({ id: 1 })]} places={places} selectedId={null} now={NOW} offset="+03:00" />
    </MemoryRouter>,
  );
  expect(html).toContain('المبيعات › الطلبات اليومية');
});

test('the selected row is marked for assistive technology', () => {
  const html = draw([alert({ id: 1 }), alert({ id: 2 })], 2);
  // Once in the table and once in the phone's list, which the stylesheet shows in turn.
  expect(html.match(/aria-current="true"/g)).toHaveLength(2);
  expect(html.match(/aria-selected="true"/g)).toHaveLength(2);
});

test('a failed alert shows a dash and its last known number instead of a track', () => {
  const html = draw([alert({ id: 1, state: 'failed', last_value: '2100' })]);
  expect(html).toContain(t('alert.state.failed'));
  expect(html).toContain('آخر رقم معروف 2,100');
  expect(html).not.toContain('role="img"');
});

test('a paused alert dims its track and says it is paused', () => {
  const html = draw([alert({ id: 1, paused: true })]);
  expect(html).toContain(t('alert.state.paused'));
  expect(html).toContain('opacity-60');
});

test('rows appear shows the count and "any row" as its limit', () => {
  const html = draw([alert({ id: 1, op: 'rows', limit: null, last_value: '5' })]);
  expect(html).toContain('5 صفوف');
  expect(html).toContain(t('alert.limit_none'));
});

test('the skeleton has the table\'s five rows and says it is loading', () => {
  const html = renderToStaticMarkup(<AlertTableSkeleton />);
  expect(html).toContain(`aria-label="${t('state.loading')}"`);
  expect(html.match(/border-b border-grid/g)).toHaveLength(5);
});
