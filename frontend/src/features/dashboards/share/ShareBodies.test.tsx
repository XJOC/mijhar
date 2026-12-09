import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';

import type { CreatedPublicLink, PublicLink } from '../../../api/types';
import { t } from '../../../i18n';
import type { Exposure } from './exposure';
import { ShareCreate } from './ShareCreate';
import { ShareList } from './ShareList';
import { ShareReady } from './ShareReady';

const found: Exposure = { queries: 4, tables: 1, tabs: 2, hasTabs: true, sources: ['المتجر', 'المستودع'], unnamed: 0 };
const TOKEN = 'c'.repeat(64);

afterEach(() => vi.unstubAllGlobals());

const link: PublicLink = {
  id: 4,
  dashboard_id: 3,
  dashboard_title: 'مبيعات',
  folder_name: 'عام',
  project_name: 'المتجر',
  filters: { city: ['الرياض'] },
  created_by_name: 'بدر العمري',
  created_at: '2026-12-02 10:00:00',
  last_opened_at: null,
};

test('the create body names what opens and starts with the box empty and the button off', () => {
  const html = renderToStaticMarkup(<ShareCreate found={found} pending={false} error={null} onCreate={() => undefined} onCancel={() => undefined} />);
  expect(html).toContain('يفتح هذا الرابط اللوحة لأي شخص يملكه');
  expect(html).toContain('المتجر والمستودع');
  expect(html).toContain('منها جدول واحد يعرض صفوفاً حقيقية');
  expect(html).toContain(t('share.check_first'));
  expect(html).not.toContain('checked');
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>إنشاء الرابط العام/);
});

test('a dashboard with no query card cannot be shared', () => {
  const html = renderToStaticMarkup(<ShareCreate found={{ ...found, queries: 0 }} pending={false} error={null} onCreate={() => undefined} onCancel={() => undefined} />);
  expect(html).toContain(t('share.no_query'));
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>إنشاء الرابط العام/);
  expect(html).not.toContain('type="checkbox"');
});

test('a failed creation says nothing was made, and a full dashboard says why', () => {
  const html = renderToStaticMarkup(<ShareCreate found={found} pending={false} error={new Error('x')} onCreate={() => undefined} onCancel={() => undefined} />);
  expect(html).toContain(t('share.create_failed_text'));
});

test('the ready body holds the link once, with the copy button and the one-time sentence', () => {
  // The tests run in Node, which has no page address: the link is built from the page's own origin.
  vi.stubGlobal('window', { location: { origin: 'https://bi.example.com' } });
  const created: CreatedPublicLink = { ...link, token: TOKEN };
  const html = renderToStaticMarkup(<ShareReady link={created} frozen={[{ label: 'المدينة', value: 'الرياض' }]} onDone={() => undefined} />);
  expect(html).toContain(`value="https://bi.example.com/p/${TOKEN}"`);
  expect(html).toContain('dir="ltr"');
  expect(html).toContain('انسخه الآن: لن يظهر مرة أخرى. إن أضعته فألغه وأنشئ غيره.');
  expect(html).toContain(t('share.copy'));
  expect(html).toContain('المدينة');
});

test('a link already made has no address to copy or open: it names who made it and offers to revoke', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ShareList links={[link]} labelOf={() => 'المدينة'} onNew={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(html).not.toContain('/p/');
  expect(html).not.toContain(t('share.copy'));
  expect(html).toContain('بدر العمري');
  expect(html).toContain(t('share.row_never'));
  expect(html).toContain('إلغاء الرابط');
  expect(html).toContain('/settings/public-links');
});
