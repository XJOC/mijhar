import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import { t } from '../../i18n';
import { emptyDef } from '../builder/defOps';
import { generateSql } from '../builder/generate';
import { contractDef } from '../builder/testDefs';
import { BuilderQueryPanel } from './BuilderQueryPanel';
import type { BuilderCard } from './useBuilderCard';
import type { Preview } from './usePreview';

const idle: Preview = {
  run: () => undefined,
  runAsync: () => Promise.resolve(true),
  runSaved: () => undefined,
  reset: () => undefined,
  pending: false,
  error: null,
  result: null,
  files: null,
  lastGood: null,
  ranSql: null,
};

/** The parts of a builder card the SQL panel reads; the rest is not drawn here. */
function card(change: Partial<BuilderCard> = {}): BuilderCard {
  const def = contractDef();
  return {
    active: true,
    def,
    lines: generateSql(def).lines,
    fresh: [],
    missing: [],
    verdict: { auto: true },
    runnable: true,
    broken: false,
    capped: false,
    warning: false,
    schema: { isPending: false },
    askDetach: () => undefined,
    stay: () => undefined,
    detach: () => undefined,
    startSql: () => undefined,
    ...change,
  } as unknown as BuilderCard;
}

function render(builder: BuilderCard, preview: Preview = idle): string {
  return renderToStaticMarkup(<BuilderQueryPanel builder={builder} preview={preview} onRun={() => undefined} runPrimary={false} />);
}

test('the block is titled as written by the builder, read only, with its edit button', () => {
  const html = render(card());
  expect(html).toContain(t('builder.sql_generated'));
  expect(html).toContain(t('builder.sql_by_builder'));
  expect(html).toContain(t('builder.edit_sql'));
  expect(html).toContain(t('builder.hover_hint'));
  expect(html).not.toContain(t('builder.detach_warning'));
});

test('editing the text opens the warning band with its two buttons, not a modal', () => {
  const html = render(card({ warning: true }));
  expect(html).toContain(t('builder.detach_warning'));
  expect(html).toContain(t('builder.detach_stay'));
  expect(html).toContain(t('builder.detach_go'));
  expect(html).not.toContain('aria-modal');
});

test('with no table the block offers writing SQL by hand and has no edit button', () => {
  const html = render(card({ def: emptyDef(), lines: [], verdict: null, runnable: false, broken: true }));
  expect(html).toContain(t('builder.write_sql'));
  expect(html).not.toContain(t('builder.edit_sql'));
});

test('a database error is one Arabic sentence with the next step, and no machine code', () => {
  const html = render(card(), { ...idle, error: new ApiError(504, 'query_timeout'), ranSql: 'x' });
  expect(html).toContain(t('errors.query_timeout'));
  expect(html).toContain(t('builder.error_next'));
  expect(html).toContain(t('builder.retry'));
  expect(html).not.toContain('query_timeout');
});

test('a big table says why the preview waits, and a view says its own reason', () => {
  expect(render(card({ verdict: { auto: false, reason: 'large' } }))).toContain(t('builder.wait_large'));
  expect(render(card({ verdict: { auto: false, reason: 'view' } }))).toContain(t('builder.wait_view'));
  expect(render(card())).not.toContain(t('builder.wait_large'));
});

test('while the tables are read the meta says so, and Run waits for a question that can run', () => {
  const html = render(card({ schema: { isPending: true } as BuilderCard['schema'], runnable: false }));
  expect(html).toContain(t('builder.loading_schema'));
  expect(html).toContain('disabled');
});

test('an automatic preview says it updated by itself, and a capped one says it shows the first rows', () => {
  const ran = { ...idle, lastGood: { at: Date.UTC(2026, 11, 9, 9, 14), result: { columns: ['a'], rows: Array.from({ length: 100 }, () => [1]), truncated: false } }, result: { columns: ['a'], rows: Array.from({ length: 100 }, () => [1]), truncated: false }, ranSql: 'x' };
  const html = render(card({ capped: true }), ran);
  expect(html).toContain(t('builder.updated_by_itself'));
  expect(html).toContain(t('builder.first_rows'));
});

test('generated SQL starts collapsed, and detaching always exposes the warning', () => {
  expect(render(card())).toMatch(/aria-expanded="false" aria-controls=/);
  expect(render(card({ warning: true }))).toMatch(/aria-expanded="true" aria-controls=/);
});

test('a visual-only grant leaves the builder usable without any SQL controls', () => {
  const ready = render(card({ limited: true }));
  const start = render(card({ limited: true, def: emptyDef() }));
  expect(start).toContain(t('build.no_sql'));
  expect(start).not.toContain(t('builder.write_sql'));
  expect(ready).not.toContain(t('builder.view_sql'));
  expect(ready).not.toContain(t('builder.edit_sql'));
  expect(ready).toContain(t('builder.fold'));
});
