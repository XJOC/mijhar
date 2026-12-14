import type { UseQueryResult } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter, Schema } from '../../api/types';
import { t } from '../../i18n';
import { formula } from './ComputedPanel';
import { emptyDef } from './defOps';
import { buildLabelIndex } from './labels';
import { findMissing } from './missing';
import QuestionPanel from './QuestionPanel';
import { shopSchema } from './testSchema';
import { bareDef, contractDef } from './testDefs';

const filters: DashboardFilter[] = [{ name: 'city', label: 'المدينة', kind: 'text', multiple: true, allowed_values: [] }];

function query(state: 'ready' | 'loading' | 'failed', schema: Schema = shopSchema()): UseQueryResult<Schema> {
  // Only the fields the view reads; the rest of a query result is not needed to draw it.
  return {
    isPending: state === 'loading',
    isError: state === 'failed',
    data: state === 'ready' ? schema : undefined,
    error: state === 'failed' ? new ApiError(503, 'source_unreachable') : null,
    refetch: () => Promise.resolve({}),
  } as unknown as UseQueryResult<Schema>;
}

function render(def: BuilderDef, state: 'ready' | 'loading' | 'failed' = 'ready', labels = buildLabelIndex(undefined, shopSchema())): string {
  const schema = shopSchema();
  return renderToStaticMarkup(
    <MemoryRouter>
      <QuestionPanel
        def={def}
        onDef={() => undefined}
        projectId={1}
        filters={filters}
        schema={query(state)}
        labels={labels}
        missing={findMissing(def, schema, filters)}
        admin
      />
    </MemoryRouter>,
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('a new question searches real tables directly and offers ready questions before later steps', () => {
  const html = render(emptyDef());
  expect(html).toContain(t('builder.pick_table'));
  expect(html).toContain(t('builder.search_table'));
  expect(html).toContain(t('builder.starters'));
  expect(html).toContain('customers');
  expect(html).not.toContain(t('builder.step.summary'));
  expect(html).not.toContain(t('builder.step.conditions'));
  expect(html).not.toContain(t('builder.join_add'));
});

test('a question shows its four steps with a pill for each choice', () => {
  const html = render(contractDef());
  for (const title of ['builder.step.data', 'builder.step.conditions', 'builder.step.summary', 'builder.step.order'] as const) {
    expect(html).toContain(`aria-label="${t(title)}"`);
  }
  const words = text(html);
  expect(words).toContain('orders');
  expect(words).toContain('completed');
  expect(words).toContain(t('builder.preset.last_12_months'));
  expect(words).toContain(t('builder.fn.count'));
  expect(words).toContain(t('builder.by_bucket.month'));
  // Two or more conditions say they hold together.
  expect(words).toContain(t('builder.conditions_all'));
});

test('every pill opens a dialog and none has a remove mark of its own', () => {
  const html = render(contractDef());
  expect(html).toContain('aria-haspopup="dialog"');
  expect(html).not.toContain('aria-label="×"');
});

test('a table with no foreign keys says so and still offers the manual join', () => {
  const schema = shopSchema();
  schema.tables.push({ name: 'lonely', approx_rows: 20, columns: [{ name: 'id', type: 'int', primary_key: true }], relations: [] });
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <QuestionPanel def={bareDef('lonely')} onDef={() => undefined} projectId={1} filters={[]} schema={query('ready', schema)} labels={new Map()} missing={[]} admin />
    </MemoryRouter>,
  );
  expect(text(html)).toContain(t('builder.no_fk_before'));
  expect(html).toContain(t('builder.join_add'));
  // No count of suggestions beside "ربط جدول".
  expect(text(html)).not.toContain(t('builder.join_count').replace('{count}', '0'));
});

test('a column that left the table turns its pill coral, struck through, and the step explains it', () => {
  const def: BuilderDef = { ...bareDef(), conditions: [{ column: { table: 'orders', name: 'channel' }, op: 'is', values: ['web'] }] };
  const html = render(def);
  expect(html).toContain('border-down-line');
  expect(html).toContain('line-through');
  expect(text(html)).toContain(t('builder.gone'));
  expect(text(html)).toContain(t('builder.missing_column').split('{column}')[0] ?? '');
  expect(text(html)).toContain(t('builder.remedy.condition'));
});

test('a filter the dashboard lost is marked the same way', () => {
  const def: BuilderDef = { ...bareDef(), conditions: [{ column: { table: 'orders', name: 'status' }, op: 'filter', filter: 'region' }] };
  const html = render(def);
  expect(text(html)).toContain(t('builder.missing_filter').split('{filter}')[0] ?? '');
});

test('the admin names show beside the originals, and the original alone when there is none', () => {
  const schema = shopSchema();
  const labels = buildLabelIndex({ tables: [{ name: 'orders', label: 'الطلبات', columns: [{ name: 'status', label: 'الحالة' }] }] }, schema);
  const def: BuilderDef = { ...bareDef(), conditions: [{ column: { table: 'orders', name: 'status' }, op: 'is', values: ['paid'] }] };
  const words = text(render(def, 'ready', labels));
  expect(words).toContain('الطلبات orders');
  expect(words).toContain('الحالة status');
  const plain = text(render(def));
  expect(plain).not.toContain('الطلبات');
});

test('while the tables are read each step is a skeleton, and a failure has its message and a retry', () => {
  const loading = render(bareDef(), 'loading');
  expect(loading).toContain('aria-busy="true"');
  expect(loading).not.toContain(t('builder.join_add'));
  const failed = render(bareDef(), 'failed');
  expect(failed).toContain('role="alert"');
  expect(failed).toContain(t('action.retry'));
});

test('join keys, row checks and the step preview are reachable without opening SQL', () => {
  const html = render(contractDef());
  expect(html).toContain('customer_id');
  expect(html).toContain(t('builder.join_effect'));
  expect(html).toContain(t('builder.preview_step'));
  expect(html).toContain(t('builder.group_by'));
});

test('selected column count includes every joined table in the denominator', () => {
  const def = bareDef();
  def.joins = [{ from: 'orders', table: 'customers', column: 'customer_id', ref_column: 'id', kind: 'left' }];
  def.columns = [{ table: 'orders', name: 'id' }, { table: 'customers', name: 'city' }];
  expect(text(render(def))).toContain(t('builder.columns_some').replace('{count}', '2').replace('{all}', '10'));
});

test('advanced controls appear with the corresponding conditions and grouped totals', () => {
  const def = contractDef();
  const html = render({ ...def, any_of: 2, running: true });
  expect(html).toContain(t('builder.conditions_any'));
  expect(html).toContain(t('builder.filter_note'));
  expect(html).toContain(t('builder.cumulative'));
  expect(render({ ...def, conditions: [], breakdowns: [] })).not.toContain(t('builder.advanced_summary'));
});

test('quick calculations reject invalid operands and protect division', () => {
  expect(formula('amount', 'divide', '0', true)).toBe('');
  expect(formula('amount', 'plus', '1 + 10', true)).toBe('');
  expect(formula('amount', 'divide', 'units', false)).toBe('amount / NULLIF(units, 0)');
  expect(formula('amount', 'discount', '15', true)).toBe('amount * (1 - 15 / 100)');
});

test('the data step offers joins only while another table is available', () => {
  const schema = shopSchema();
  schema.tables = schema.tables.filter((item) => item.name === 'daily_sales');
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <QuestionPanel def={bareDef('daily_sales')} onDef={() => undefined} projectId={1} filters={[]}
        schema={query('ready', schema)} labels={new Map()} missing={[]} admin />
    </MemoryRouter>,
  );
  expect(html).not.toContain(t('builder.join_add'));
  expect(html).not.toContain(t('builder.no_fk_before'));
  expect(html).toContain(t('builder.columns_title'));
  expect(render(bareDef())).toContain(t('builder.join_add'));
});
