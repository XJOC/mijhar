import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { t } from '../../i18n';
import type { ColumnAction } from './columnActions';
import { ColumnPanel } from './ColumnPanel';
import { MeasureFnPanel } from './MeasurePanels';
import { bareDef } from './testDefs';
import { inBuilder } from './testShelf';

// The portal needs a browser: the title and the rows stand in place.
vi.mock('./Panel', async (original) => ({
  ...await original<typeof import('./Panel')>(),
  Panel: ({ title, children }: { title: ReactNode; children: ReactNode }) => <div><h3>{title}</h3>{children}</div>,
}));

const picker = (action: ColumnAction, def: BuilderDef = bareDef(), schema?: Schema) =>
  renderToStaticMarkup(inBuilder(def, <ColumnPanel anchor={null} action={action} onPick={() => undefined} onClose={() => undefined} />, {}, schema));
const rows = (html: string) => html.match(/data-option/g)?.length ?? 0;

test("the question's own columns are there to press, and the tables a key reaches are a closed line each", () => {
  const html = picker({ zone: 'breakdown' });
  expect(html).toContain(`<h3>${t('desk.row_breakdown')}…</h3>`);
  expect(rows(html)).toBe(7);
  expect(html).toContain('Order amount');
  expect(html).not.toContain('Home city');
  expect(html.match(/aria-expanded="false"/g)).toHaveLength(3);
  // The table is not named over its own columns, and its keys come after the tables they lead to.
  expect(html).not.toContain('Shop orders');
  expect(html.indexOf('>status<')).toBeLessThan(html.indexOf('Shop customers'));
  expect(html.indexOf('Shop customers')).toBeLessThan(html.indexOf('>customer_id<'));
});

test('with nothing to pick in the table itself, the first table that has something is open', () => {
  const schema: Schema = {
    tables: [
      { name: 'tags', approx_rows: 4, columns: [{ name: 'name', type: 'varchar', primary_key: false }], relations: [{ column: 'name', ref_table: 'prices', ref_column: 'tag' }] },
      { name: 'prices', approx_rows: 9, columns: [{ name: 'tag', type: 'varchar', primary_key: false }, { name: 'price', type: 'decimal', primary_key: false }], relations: [] },
    ],
  };
  const html = picker({ zone: 'measure', fn: 'sum' }, bareDef('tags'), schema);
  expect(html).toContain(`<h3>${t('builder.fn.sum')}…</h3>`);
  expect(html).toContain('aria-expanded="true"');
  expect(rows(html)).toBe(1);
});

test('what the question is split by already is marked', () => {
  const def: BuilderDef = { ...bareDef(), breakdowns: [{ column: { table: 'orders', name: 'status' }, bucket: null, as: 'status' }] };
  expect(picker({ zone: 'breakdown' }, def).split(t('shelf.used'))).toHaveLength(2);
  expect(picker({ zone: 'condition' }, def)).not.toContain(t('shelf.used'));
});

test('the calculations name what they count, and only those some column can take are offered', () => {
  const fns = (def: BuilderDef, schema?: Schema) =>
    renderToStaticMarkup(inBuilder(def, <MeasureFnPanel anchor={null} onPick={() => undefined} onClose={() => undefined} />, {}, schema));
  const html = fns(bareDef());
  expect(html).toContain(t('builder.count_of').replace('{table}', 'Shop orders'));
  expect(html).toContain(`${t('builder.fn.sum')}…`);
  expect(rows(html)).toBe(7);
  const words = { tables: [{ name: 'orders', approx_rows: 3, columns: [{ name: 'note', type: 'text', primary_key: false }], relations: [] }] };
  expect(rows(fns(bareDef(), words))).toBe(2);
});
