import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { PeriodConfig, QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { filesOf } from '../results/resultFile';
import { PreviewArea } from './PreviewArea';
import type { CardDraft } from './useCardDraft';
import type { WidgetForm } from './widgetInput';

const period: PeriodConfig = {
  from: 'start', to: 'end', time_zone: 'UTC', comparison: 'previous', coverage_start: '2024-01-01', coverage_end: '2024-02-29',
};
const plain: QueryResult = { columns: ['day', 'cost'], rows: [['2024-02-01', 53]], truncated: false };
const compared: QueryResult = {
  ...plain,
  period: {
    comparison: 'previous', timeZone: 'UTC', start: '2024-02-01', endExclusive: '2024-02-02',
    coverage: { start: '2024-01-01', endExclusive: '2024-03-01' }, executedAt: '2024-02-03T09:00Z',
  },
};
const form: WidgetForm = {
  title: 'Cost', chart_type: 'kpi', sql_query: 'SELECT 1', visual_config: { x: null, y: [], money: [] },
  rows_sql: '', width: 6, height: 1, project_id: 3, builder: null,
};

function render(result: QueryResult, visual: Partial<WidgetForm['visual_config']> = {}) {
  const draft = {
    form: { ...form, visual_config: { ...form.visual_config, ...visual } }, name: form.title,
    preview: { result, files: filesOf('/widgets/9/run', { filters: {} }), pending: false, error: null, lastGood: null },
    builder: { active: false, def: null, schema: {} }, access: 'uses', values: {},
    filtered: false, sqlNewerThanRun: false, run: () => undefined,
  } as unknown as CardDraft;
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <PreviewArea draft={draft} runPrimary frame={{ render: (card) => card, leads: false }} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const tools = [t('result.copy'), t('result.download_menu')];

test('a pivot in levels is downloaded and not copied', () => {
  const html = render(plain, { pivot_levels: { children: ['city'], measures: [{ as: 'cost', fn: 'sum' }] } });
  expect(html).not.toContain(t('result.copy'));
  expect(html).toContain(t('result.download_menu'));
});

test('a comparison stays on its board: neither a period card nor a period result offers copy or download', () => {
  const ordinary = render(plain);
  for (const label of tools) expect(ordinary).toContain(label);
  for (const html of [render(plain, { period }), render(compared)]) {
    for (const label of tools) expect(html).not.toContain(label);
  }
});
