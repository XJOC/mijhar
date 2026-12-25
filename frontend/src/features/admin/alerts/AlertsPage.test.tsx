import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { alertKey, alertsKey, MAIL_KEY } from '../../../api/alerts';
import type { AlertDetail, WorkspaceTree } from '../../../api/types';
import { t } from '../../../i18n';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { AlertsPage } from './AlertsPage';

const SHOWN = { card_count: 1, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] };

const SALES = { id: 10, name: 'المبيعات', path_only: false, folders: [], dashboards: [{ id: 100, title: 'الطلبات اليومية', ...SHOWN }] };

const TREE: WorkspaceTree = {
  projects: [{ id: 1, name: 'المتجر', path_only: false, dashboards: [], folders: [SALES] }],
  databases: [],
};

// A failed alert leads the list, so the inspector opens on the one that offers the most actions.
const ALERT: AlertDetail = {
  id: 1, widget_id: 41, name: 'تنبيه الإلغاء', card_title: 'الطلبات الملغاة', dashboard_id: 100, filter_labels: { day: 'اليوم' }, value: {}, op: 'gt', limit: '50',
  filters: { day: ['@day:1'] }, frequency: 'hourly', hour: null, repeat: 'once', recipients: [{ user_id: 1, name: 'a', email: 'a@x', left: false }], paused: false,
  state: 'failed', state_since: null, last_value: null, last_checked_at: null, last_error_code: 'unavailable', next_check_at: null, events: [],
};

/** The list as it opens on a wide screen, and every query the screen asked for while drawing. */
function open() {
  const client = new QueryClient();
  client.setQueryData(alertsKey(null), [ALERT]);
  client.setQueryData(alertKey(ALERT.id), ALERT);
  client.setQueryData(MAIL_KEY, { configured: true, from: 'reports@x', utc_offset: '+03:00' });
  client.setQueryData(WORKSPACE_TREE_KEY, TREE);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AlertsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { html, asked: client.getQueryCache().getAll().map((query) => query.queryKey) };
}

test('opening the list asks for no dashboard', () => {
  const { asked } = open();
  expect(asked).toContainEqual(WORKSPACE_TREE_KEY);
  expect(asked.filter((key) => key[0] === 'dashboards')).toEqual([]);
});

test('each tab says its name and how many alerts it holds', () => {
  const group = open().html.match(/<div role="group"[^>]*>(.*?)<\/div>/)?.[1] ?? '';
  const tabs = [...group.matchAll(/<button[^>]*>([^<]*)<span[^>]*>([^<]*)<\/span>/g)].map((tab) => [tab[1], tab[2]]);
  expect(tabs).toEqual([[t('alert.filter_all'), '1'], [t('alert.filter_met'), '0'], [t('alert.filter_failed'), '1'], [t('alert.filter_paused'), '0']]);
});

test('the row and the inspector say where the card is and which filters are set, from the alert and the tree', () => {
  const { html } = open();
  expect(html).toContain('المبيعات › الطلبات اليومية');
  expect(html).toContain('المتجر › المبيعات › الطلبات اليومية');
  expect(html).toContain('href="/dashboards/100"');
  expect(html).toContain('«<bdi>الطلبات الملغاة</bdi>»');
  expect(html).toContain(`اليوم ${t('rel.yesterday')}`);
});

test('the sign of the server offset is isolated, so it stays in front inside the Arabic line', () => {
  expect(open().html).toContain('<bdi dir="ltr" class="whitespace-nowrap">+03:00</bdi>');
});

test('the project of a failed alert can be tested without the dashboard having been read', () => {
  expect(open().html).toContain(t('alert.test_connection'));
});

test('a failed alert offers another check once, with its own actions', () => {
  expect(open().html.split(`>${t('alert.check_now')}</button>`)).toHaveLength(2);
});
