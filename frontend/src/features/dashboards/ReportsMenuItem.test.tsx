import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { REPORT_LIST_KEY } from '../../api/reports';
import type { DashboardView, ReportSchedule } from '../../api/types';
import { t } from '../../i18n';
import { ReportsMenuItem } from './ReportsMenuItem';
import { ReportsMenuRows } from './ReportsMenuRows';

const DASHBOARD = {
  id: 11, filters: [{ name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] }],
} as unknown as DashboardView;

const report = (id: number, dashboard_id: number): ReportSchedule => ({
  id, dashboard_id, name: `تقرير ${String(id)}`, cadence: 'weekly', weekdays: [0], month_day: null, hour: 8, filters: {}, hidden_widgets: [],
  recipients: [{ user_id: 1, name: 'a', email: 'a@x', left: false }], paused: false, next_run_at: null, last_run: null,
});

function draw(reports: ReportSchedule[] | null) {
  const client = new QueryClient();
  if (reports !== null) {
    client.setQueryData(REPORT_LIST_KEY, reports);
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ReportsMenuItem dashboard={DASHBOARD} applied={{}} close={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('the menu item counts this dashboard\'s reports and no other\'s', () => {
  const html = draw([report(1, 11), report(2, 11), report(3, 12)]);
  expect(html).toContain(t('admin.reports'));
  expect(html).toContain('>2</span>');
  expect(html).toContain('aria-expanded="false"');
});

test('a dashboard with none has no count, and its item is the way to the first', () => {
  const html = draw([report(3, 12)]);
  expect(html).not.toContain('rounded-full');
  expect(html).not.toContain('aria-expanded');
  expect(html).not.toContain('disabled=""');
});

test('until the list arrives the item waits', () => {
  expect(draw(null)).toContain('disabled=""');
});

test('the rows name each report with its rhythm and result, then a new one with the filters in view', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <ReportsMenuRows dashboard={DASHBOARD} applied={{ city: ['الرياض'] }} reports={[report(1, 11)]} newTo="/settings/reports/new?dashboard=11" close={() => undefined} />
    </MemoryRouter>,
  );
  expect(html).toContain('أسبوعياً، الأحد، 8:00 ص، إلى شخص واحد');
  expect(html).toContain(t('report.delivery.new'));
  expect(html).toContain('href="/settings/reports/1"');
  expect(html).toContain('href="/settings/reports/new?dashboard=11"');
  expect(html).toContain('المدينة: الرياض');
});
