import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

import type { Schema } from '../../api/types';
import { t } from '../../i18n';
import { BuilderEnvProvider } from './BuilderContext';
import { JoinAddPanel } from './JoinPanels';
import { buildLabelIndex } from './labels';
import { bareDef } from './testDefs';
import { shopSchema } from './testSchema';

// The portal needs a browser. Keep the real controls and choices under an inline host.
vi.mock('./Panel', async (original) => ({
  ...await original<typeof import('./Panel')>(),
  Panel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

function choices(table: string, schema: Schema) {
  const labels = buildLabelIndex({ tables: [{ name: 'customers', label: 'العملاء', columns: [] }] }, schema);
  const env = { def: bareDef(table), labels, schema, projectId: 1, filters: [], admin: true };
  return renderToStaticMarkup(
    <BuilderEnvProvider value={env}>
      <JoinAddPanel anchor={null} onAdd={() => undefined} onClose={() => undefined} />
    </BuilderEnvProvider>,
  );
}

test('three suggestions share their source heading and expose keys without opening an unrelated manual form', () => {
  const html = choices('orders', shopSchema());
  expect(html.match(/>orders</g)).toHaveLength(1);
  expect(html).toContain('العملاء');
  expect(html).toContain('customers');
  expect(html).toContain('customer_id');
  expect(html).toContain('coupon_id');
  expect(html).toContain('order_id');
  expect(html.match(/>id</g)).toHaveLength(3);
  expect(html.match(/<button /g)).toHaveLength(4);
  expect(html.split(t('builder.join_repeat'))).toHaveLength(2);
  expect(html).toContain(t('builder.join_manual_title'));
  expect(html).not.toContain('daily_sales');
  expect(html).not.toContain('<select');
});

test('an unrelated table still has search and a path to manual joins', () => {
  const html = choices('daily_sales', shopSchema());
  expect(html).toContain(t('builder.join_none_before'));
  expect(html).toContain(t('builder.join_search'));
  expect(html).toContain(t('builder.join_manual_title'));
  expect(html).not.toContain(t('builder.join_repeat'));
});

test('a schema with no other table has no dead-end actions', () => {
  const schema = shopSchema();
  schema.tables = schema.tables.filter((table) => table.name === 'daily_sales');
  const html = choices('daily_sales', schema);
  expect(html).toContain(t('builder.join_no_tables'));
  expect(html).not.toContain('<button');
  expect(html).not.toContain('<input');
});
