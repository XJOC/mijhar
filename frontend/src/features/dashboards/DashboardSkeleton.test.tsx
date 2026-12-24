import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { DashboardSkeleton } from './DashboardSkeleton';
import { TextCard } from './TextCards';

test('the loading dashboard carries the tab strip, four names on a seam, above the board cells', () => {
  // The skeleton takes the organization's board shape from its settings.
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DashboardSkeleton />
    </QueryClientProvider>,
  );
  expect(html).toContain(`aria-label="${t('state.loading')}"`);
  expect(html.split('role="status"').length - 1).toBe(1);
  const strip = html.indexOf('border-b border-seam');
  expect(strip).toBeGreaterThan(-1);
  expect(html.slice(strip).split('w-14').length - 1).toBeGreaterThanOrEqual(1);
  expect(html.indexOf('grid-cols-24')).toBeGreaterThan(strip);
});

test('a text card takes the height of its text on phones, with no scroll of its own', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <TextCard widget={{ width: 2, height: 2, body: 'x', chart_type: 'text' }} layout="seamed" editTo={undefined} />
    </MemoryRouter>,
  );
  expect(html).toContain('max-phone:row-span-1');
  expect(html).toContain('max-phone:overflow-visible');
});
