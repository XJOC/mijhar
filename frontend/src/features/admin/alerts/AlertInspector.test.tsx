import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { alertKey } from '../../../api/alerts';
import type { AlertDetail } from '../../../api/types';
import { t } from '../../../i18n';
import { AlertInspector } from './AlertInspector';

const ALERT: AlertDetail = {
  id: 1, widget_id: 41, name: 'تنبيه الإلغاء', card_title: 'الطلبات الملغاة', dashboard_id: 100, filter_labels: {}, value: {}, op: 'gt', limit: '50', filters: {}, frequency: 'hourly', hour: null, repeat: 'once',
  recipients: [{ user_id: 1, name: 'a', email: 'a@x', left: false }],
  paused: false, state: 'met', state_since: null, last_value: '57', last_checked_at: '2026-12-06 17:00:00', last_error_code: null, next_check_at: null, events: [],
};

function draw(change: Partial<AlertDetail>): string {
  const client = new QueryClient();
  client.setQueryData(alertKey(1), { ...ALERT, ...change });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AlertInspector id={1} place={undefined} mailOn now={new Date('2026-12-06T17:20:00Z')} offset="+03:00" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const times = (html: string, text: string) => html.split(text).length - 1;

test('a checked alert shows its number and when it was checked, once', () => {
  const html = draw({});
  expect(html).toContain(`aria-label="${t('alert.number_panel')}"`);
  expect(times(html, 'فُحص قبل')).toBe(1);
});

test('a failed check says why and when in its block, and shows no box for a number nobody knows', () => {
  const html = draw({ state: 'failed', last_value: null, last_error_code: 'alert_value_empty' });
  expect(html).not.toContain(`aria-label="${t('alert.number_panel')}"`);
  expect(times(html, 'فُحص قبل')).toBe(1);
  expect(times(html, 'لم ترجع البطاقة رقماً يقرؤه التنبيه')).toBe(1);
});

test('a paused alert keeps the last number it had, whatever its last check said', () => {
  expect(draw({ state: 'failed', paused: true })).toContain(`aria-label="${t('alert.number_panel')}"`);
});
