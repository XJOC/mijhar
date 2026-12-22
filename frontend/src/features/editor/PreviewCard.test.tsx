import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { ApiError } from '../../api/client';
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
