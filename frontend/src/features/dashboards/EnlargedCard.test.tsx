import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { Layout } from '../../api/types';
import { t } from '../../i18n';
import { cardTools } from './cardTools';
import EnlargedCard from './EnlargedCard';

const tools = cardTools({
  editTo: '/cards/1/edit?dashboard=3',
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

function draw(layout: Layout, card: Partial<typeof widget> | { chart_type: 'hbar' } = {}) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <EnlargedCard widget={{ ...widget, ...card }} layout={layout} run={run as never} actions={{}} info={{ id: 1, title: 'Sales', rows: false, off: false }} tools={tools} period={null} receipt={null} onClose={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test.each<Layout>(['seamed', 'spaced'])('the %s stage draws the result it was handed and names the card’s actions, asking for nothing', (layout) => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const html = draw(layout);
  expect(html).toContain(`data-shape="${layout}"`);
  expect(html).toContain('data-figure=""');
  expect(html).toContain('964');
  for (const word of [t('export.no_filters'), t('question.open'), t('widget.refresh'), t('result.download'), t('action.close')]) {
    expect(html).toContain(word);
  }
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

test('across a phone the links to the editor and the question keep to one word each, and their names stay whole', () => {
  const html = draw('spaced');
  for (const [name, word] of [[t('widget.edit'), t('action.edit')], [t('question.open'), t('question.short_open')]] as const) {
    const link = new RegExp(`<a [^>]*aria-label="${name}".*?</a>`).exec(html)?.[0] ?? '';
    expect(link).toContain(`<span class="short-words:hidden">${name}</span>`);
    expect(link).toContain(`<span class="hidden short-words:inline">${word}</span>`);
  }
});

test('a chart is redrawn as its question’s page would, and one figure alone offers no such switch', () => {
  const words = (html: string) => [...html.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(?:<svg.*?<\/svg>)?([^<]*)<\/button>/g)].map(([, pressed, word]) => `${word ?? ''}${pressed === 'true' ? '*' : ''}`);
  expect(words(draw('seamed', { chart_type: 'hbar' }))).toEqual([`${t('widgets.type_hbar')}*`, t('widgets.type_table')]);
  expect(words(draw('seamed'))).toEqual([]);
});
