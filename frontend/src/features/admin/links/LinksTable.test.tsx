import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { PublicLink } from '../../../api/types';
import { t } from '../../../i18n';
import { LinksSkeleton, LinksTable } from './LinksTable';

const NOW = Date.UTC(2026, 11, 31, 12, 0, 0);

function link(id: number, patch: Partial<PublicLink>): PublicLink {
  return {
    id,
    dashboard_id: 3,
    dashboard_title: 'مبيعات الشهر',
    folder_name: 'التقارير',
    project_name: 'المتجر',
    filters: { city: ['الرياض'], from: ['2024-01-01'] },
    created_by_name: 'بدر العمري',
    created_at: '2026-12-29 10:00:00',
    last_opened_at: '2026-12-30 09:00:00',
    ...patch,
  };
}

function render(links: PublicLink[]): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <LinksTable links={links} now={NOW} onRevoked={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('a row names the dashboard, its path, who made the link and how it is fixed', () => {
  const html = render([link(1, {})]);
  expect(html).toContain('مبيعات الشهر');
  expect(html).toContain('المتجر › التقارير');
  expect(html).toContain('بدر العمري');
  expect(html).toContain('الرياض');
  expect(html).toContain('2024-01-01');
});

test('an account without a name is said to have none, in the row and on its button', () => {
  const html = render([link(1, { created_by_name: '' })]);
  expect(html.split(t('share.nameless')).length - 1).toBe(3);
});

test('a row has no copy and no open action, since the server keeps no address to give back', () => {
  const html = render([link(1, {})]);
  expect(html).not.toContain(t('share.copy'));
  expect(html).not.toContain('/p/');
  expect(html).not.toContain('target="_blank"');
  expect(html).toContain(t('share.revoke'));
});

test('a link not opened for 30 days says so beside an amber dot, and one opened yesterday does not', () => {
  const stale = render([link(1, { last_opened_at: '2026-10-01 00:00:00' })]);
  expect(stale).toContain(t('links.stale'));
  const fresh = render([link(1, {})]);
  expect(fresh).not.toContain(t('links.stale'));
});

test('never opened reads "not opened yet" under 30 days and "never opened" after', () => {
  expect(render([link(1, { last_opened_at: null })])).toContain(t('share.row_never'));
  const old = render([link(1, { last_opened_at: null, created_at: '2026-09-01 00:00:00' })]);
  expect(old).toContain(t('links.never_opened'));
  expect(old).toContain(t('links.stale'));
});

test('the loading state keeps the table shape and announces itself', () => {
  const html = renderToStaticMarkup(<LinksSkeleton />);
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain(t('links.col_dashboard'));
});
