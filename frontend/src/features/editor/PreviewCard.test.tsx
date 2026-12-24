import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import type { QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { PreviewCard } from './PreviewCard';
import { QueryPanel } from './QueryPanel';
import type { Preview } from './usePreview';
import type { WidgetForm } from './widgetInput';

const form: WidgetForm = {
  title: 'Sales',
  chart_type: 'line',
  sql_query: 'SELECT 1',
  visual_config: { x: null, y: [], money: [] },
  rows_sql: '',
  width: 2,
  height: 2,
  project_id: 1,
  builder: null,
};

const timedOut: Preview = {
  run: () => undefined,
  runAsync: () => Promise.resolve(true),
  runSaved: () => undefined,
  reset: () => undefined,
  pending: false,
  error: new ApiError(504, 'query_timeout'),
  result: null,
  files: null,
  lastGood: null,
  ranSql: 'SELECT 1',
};

test('the preview card and the run bar give the Arabic cause without the machine code', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <PreviewCard form={form} preview={timedOut} layout="seamed" filtered={false} stale={false} onRun={() => undefined} />
      <QueryPanel
        sql={form.sql_query}
        onSql={() => undefined}
        filterNames={[]}
        schema={undefined}
        preview={timedOut}
        onRun={() => undefined}
        runPrimary
        sqlNewerThanRun={false}
      />
    </MemoryRouter>,
  );
  expect(html).toContain(t('editor.card_failed'));
  expect(html).toContain(t('errors.query_timeout'));
  expect(html).not.toContain('query_timeout');
});

test('the preview draws edit card dimmed, like the tools beside it that do nothing here', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <PreviewCard form={form} preview={timedOut} layout="seamed" filtered={false} stale={false} onRun={() => undefined} />
    </MemoryRouter>,
  );
  expect(html).toMatch(new RegExp(`<a[^>]*aria-label="${t('widget.edit')}"[^>]*class="[^"]*opacity-60`));
});

const series: WidgetForm = {
  ...form, chart_type: 'kpi',
  visual_config: {
    x: 'day', y: ['cost'], money: [], click: 'off', kpi_mode: 'series',
    period: { from: 'start', to: 'end', time_zone: 'UTC', comparison: 'previous', coverage_start: '2024-01-01', coverage_end: '2024-02-29' },
  },
};
const verified: QueryResult = {
  columns: ['day', 'cost'], rows: [['2024-02-01', 12345], ['2024-01-31', 98765]], truncated: false,
  period: {
    start: '2024-02-01', endExclusive: '2024-02-02', executedAt: '2024-02-03T09:00Z', timeZone: 'UTC', comparison: 'previous',
    coverage: { start: '2024-01-01', endExclusive: '2024-03-01' },
  },
};

async function previewCard(result: QueryResult | null, stale = false, draft = series, extra: Partial<Preview> = {}) {
  const preview: Preview = { ...timedOut, result, lastGood: { result: verified, at: 100 }, error: null, ...extra };
  const stream = await renderToReadableStream(
    <MemoryRouter>
      <PreviewCard form={draft} preview={preview} layout="seamed" filtered={false} stale={stale} onRun={() => undefined} />
    </MemoryRouter>,
  );
  await stream.allReady;
  return new Response(stream).text();
}

test('only a current and verified period preview gets a timestamp and numbers or its own empty state', async () => {
  const good = await previewCard(verified);
  expect(good).toContain('12,345');
  expect(good).toContain('<summary');
  expect(good).not.toContain(t('download.menu'));
  expect(await previewCard(null)).toContain(t('cardSafety.periodPreview'));
  expect(await previewCard({ ...verified, rows: [] })).toContain(t('timeCard.missingCurrent'));
  for (const html of [
    await previewCard(verified, true), await previewCard(null),
    await previewCard({ ...verified, period: undefined, truncated: true }), await previewCard(verified, false, form),
  ]) {
    expect(html).not.toMatch(/12,345|98,765|<summary|<time /);
    expect(html).not.toContain(t('widget.truncated'));
    expect(html).not.toContain(t('download.menu'));
  }
});

test('loading and errors outrank a previous period preview', async () => {
  const pending = await previewCard(verified, false, series, { pending: true });
  const failed = await previewCard(verified, false, series, { error: timedOut.error });
  expect(pending).toContain('aria-busy="true"');
  expect(failed).toContain(t('editor.rerun'));
  expect(failed).toMatch(/<button[^>]*min-h-11! min-w-11/);
  for (const html of [pending, failed]) expect(html).not.toMatch(/12,345|98,765|<summary|<time /);
});
