import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import type { DashboardFilter, PublicWidget, QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { CardContext, DrillContext } from '../dashboards/drillContext';
import { MarkTable } from '../dashboards/MarkTable';
import { PublicCard } from './PublicCard';
import { publicErrorMessage } from './publicErrors';
import { publicRunKey } from './usePublicRun';

const TOKEN = 'a'.repeat(64);
const city: DashboardFilter = { name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] };
const result: QueryResult = { columns: ['city', 'orders'], rows: [['الرياض', 12], ['جدة', 7]], truncated: false };

type QueryCard = PublicWidget & { chart_type: 'table' | 'kpi' };

function card(type: QueryCard['chart_type']): QueryCard {
  return { id: 5, tab_id: null, title: 'الطلبات', chart_type: type, body: null, visual_config: { x: null, y: ['orders'], money: [] }, position: 0, width: 2, height: 2, col: null, row: null };
}

function render(widget: QueryCard, settle: (client: QueryClient) => void = (client) => client.setQueryData(publicRunKey(TOKEN, widget.id), result)): string {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  settle(client);
  // A dashboard that filters by city and opens rows is around the card, as on the signed-in board.
  const drill = { filters: [city], applied: {}, pick: () => undefined };
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DrillContext value={drill}>
          <PublicCard token={TOKEN} widget={widget} layout="seamed" lead={false} />
        </DrillContext>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('a table in the public mode draws its rows with no clickable mark', () => {
  const html = render(card('table'));
  expect(html).toContain('الرياض');
  expect(html).not.toContain('data-mark');
  // Its headers order the rows already on the page; nothing under them can be pressed.
  expect(html.slice(html.indexOf('<tbody>'))).not.toContain('<button');
});

test('the same table on the signed-in board does draw marks, so the test above proves something', () => {
  const html = renderToStaticMarkup(
    <DrillContext value={{ filters: [city], applied: {}, pick: () => undefined }}>
      <CardContext value={{ id: 5, title: 'الطلبات', rows: false, off: false }}>
        <MarkTable result={result} money={[]} category={null} />
      </CardContext>
    </DrillContext>,
  );
  expect(html).toContain('data-mark');
});

test('a public card has no tools: no edit, refresh, download or menu', () => {
  const html = render(card('table'));
  for (const name of [t('widget.actions'), t('widget.refresh'), t('download.menu'), t('widget.edit'), t('widget.download_csv'), t('widget.download_pdf')]) {
    expect(html).not.toContain(name);
  }
  expect(html).not.toContain('aria-haspopup');
});

test('a card that is still running shows its own skeleton', () => {
  expect(render(card('kpi'), () => undefined)).toContain(t('state.loading'));
});

test('a failed public card names no cause: a visitor gets one sentence, or the limit that applies to them', () => {
  expect(publicErrorMessage(new ApiError(500, 'internal'))).toBe(t('public.card_failed'));
  expect(publicErrorMessage(new ApiError(422, 'blocked'))).toBe(t('public.card_failed'));
  expect(publicErrorMessage(new ApiError(504, 'query_timeout'))).toBe(t('public.card_failed'));
  expect(publicErrorMessage(new TypeError('network'))).toBe(t('public.card_failed'));
  expect(publicErrorMessage(new ApiError(429, 'rate_limited'))).toBe(t('errors.rate_limited'));
  expect(publicErrorMessage(new ApiError(503, 'server_busy'))).toBe(t('errors.server_busy'));
});
