import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { Layout } from '../../api/types';
import { t } from '../../i18n';
import { cardTools } from './cardTools';
import EnlargedCard from './EnlargedCard';

const tools = cardTools({
  editTo: undefined,
  questionTo: '/questions/7',
  onRefresh: () => undefined,
  refreshing: false,
  fetching: false,
  onExport: () => undefined,
  exporting: false,
  forbidden: false,
});

const widget = {
  id: 1,
  dashboard_id: 3,
  title: 'Sales',
  chart_type: 'kpi' as const,
  visual_config: { x: null, y: [], money: [] },
  width: 6,
  height: 1,
};

const run = {
  data: { columns: ['total'], rows: [[964]], truncated: false },
  isSuccess: true,
  isPending: false,
  isError: false,
  dataUpdatedAt: 0,
};

test.each<Layout>(['seamed', 'spaced'])('the %s stage draws the result it was handed and names the card’s actions, asking for nothing', (layout) => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <EnlargedCard widget={widget} layout={layout} run={run as never} actions={{}} info={{ id: 1, title: 'Sales', rows: false, off: false }} tools={tools} receipt={null} onClose={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(html).toContain(`data-shape="${layout}"`);
  expect(html).toContain('data-figure=""');
  expect(html).toContain('964');
  for (const word of [t('export.no_filters'), t('question.open'), t('widget.refresh'), t('result.download'), t('action.close'), t('question.tab_chart'), t('board.table')]) {
    expect(html).toContain(word);
  }
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});
