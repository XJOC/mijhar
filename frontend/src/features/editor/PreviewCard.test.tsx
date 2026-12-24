import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import { t } from '../../i18n';
import { PreviewBody } from './PreviewBody';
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
      <PreviewCard lead={false} form={form} preview={timedOut} layout="seamed" filtered={false} stale={false} onRun={() => undefined} />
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

// They did nothing here and pushed the title to two lines, so the preview leaves them out.
test('the preview draws no card tools', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <PreviewCard lead={false} form={form} preview={timedOut} layout="seamed" filtered={false} stale={false} onRun={() => undefined} />
    </MemoryRouter>,
  );
  expect(html).not.toContain('data-card-tools');
});

// The desk once said it in three places with three buttons, one of them pointing at a query that is not there.
test('a failed question says why on its stage, with one way to run again', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <PreviewBody form={form} preview={timedOut} filtered={false} onRun={() => undefined} builder="ready" stage />
    </MemoryRouter>,
  );
  expect(html).toContain(t('errors.query_timeout'));
  expect(html).not.toContain(t('editor.card_failed'));
  expect(html.match(/<button/g)).toHaveLength(1);
});

test('a failed builder card does not send the reader to a query it does not show', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <PreviewCard lead={false} form={form} preview={timedOut} layout="spaced" filtered={false} stale={false} onRun={() => undefined} builder="ready" />
    </MemoryRouter>,
  );
  expect(html).toContain(t('build.card_failed'));
  expect(html).not.toContain(t('editor.card_failed'));
});
