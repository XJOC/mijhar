import { useState, type ReactNode } from 'react';
import { expect, test, vi } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter, QueryResult, Schema, VisualConfig } from '../../api/types';
import { emptyDef } from '../builder/defOps';
import { mount } from '../dashboards/linkedFixtures';
import { ColumnsGroup } from './ColumnsGroup';
import { PreviewDrill } from './PreviewDrill';
import { TableDisplay } from './TableDisplay';
import type { CardDraft } from './useCardDraft';

const column = (name: string) => ({ table: 'orders', name });
const group = (name: string) => ({ column: column(name), as: name, bucket: null });
const result: QueryResult = { columns: ['day', 'total'], rows: [['2024-02-01', 800]], truncated: false };

/** A preview that a setting or a retry takes away and gives back, around whatever `content` draws. */
function Vanishing({ content }: { content: (result: QueryResult | null) => ReactNode }) {
  const [shown, setShown] = useState(true);
  // The fixture's nodes lack what React reads off a select or a disclosure as it mounts one.
  useState(() => {
    const make = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) =>
      Object.assign(make(tag), { getAttributeNames: () => [] }, tag === 'select' ? { options: [] } : {}));
  });
  return (
    <>
      <button onClick={() => setShown(!shown)}>Swap</button>
      {content(shown ? result : null)}
    </>
  );
}

/** A focused control keeps the focus only while it stays the same element. */
async function keeps(type: 'checkbox' | 'text', content: (result: QueryResult | null) => ReactNode) {
  const page = await mount('', {}, () => <Vanishing content={content} />);
  const find = () => page.host.find((node) => node.tagName === 'INPUT' && node.type === type)[0];
  const first = find();
  expect(first, page.host.textContent).toBeDefined();
  await page.press('Swap');
  expect(find(), page.host.textContent).toBe(first);
  await page.press('Swap');
  expect(find(), page.host.textContent).toBe(first);
}

const kpi: BuilderDef = {
  ...emptyDef(), table: 'orders',
  breakdowns: [{ ...group('day'), bucket: 'day' }], measures: [{ fn: 'sum', as: 'total', column: column('cost') }],
};
const schema: Schema = {
  tables: [{ name: 'orders', approx_rows: null, relations: [], columns: [
    { name: 'day', type: 'date', primary_key: false }, { name: 'cost', type: 'decimal', primary_key: false },
  ] }],
};
const filters: DashboardFilter[] = [
  { kind: 'date', name: 'start', label: 'Start', multiple: false, allowed_values: [], range_to: 'end' },
  { kind: 'date', name: 'end', label: 'End', multiple: false, allowed_values: [] },
];
const series: VisualConfig = { x: 'day', y: ['total'], kpi_mode: 'series', money: [] };

test('the period checkbox survives the preview it hides', async () => {
  await keeps('checkbox', (shown) => (
    <ColumnsGroup type="kpi" visual={series} result={shown} onVisual={() => undefined}
      periodSource={{ builder: kpi, schema, filters, values: {} }} />
  ));
});

test('the row levels checkbox survives the preview it hides', async () => {
  const pivot: BuilderDef = {
    ...emptyDef(), table: 'orders',
    breakdowns: ['region', 'city', 'channel'].map(group), measures: [{ fn: 'count', as: 'orders' }],
  };
  await keeps('checkbox', (shown) => (
    <ColumnsGroup type="pivot" visual={{ x: 'region', col_col: 'city', y: ['orders'], money: [] }} builder={pivot}
      result={shown} onVisual={() => undefined} />
  ));
});

const draft = (shown: QueryResult | null, chart: 'kpi' | 'line') => ({
  preview: { result: shown, pending: false }, builder: { active: true, def: kpi, schema: { data: schema }, runnable: true },
  form: { chart_type: chart, visual_config: series, builder: kpi }, filters: [], values: {}, sqlNewerThanRun: false,
}) as unknown as CardDraft;
const standing = ({ form, preview }: CardDraft) => ({ form, preview, old: false });

test('the preview is not mounted again when its result arrives or goes, so a retry keeps its place', async () => {
  await keeps('text', (shown) => <TableDisplay draft={draft(shown, 'kpi')} answer={standing(draft(shown, 'kpi'))}>{() => <input type="text" />}</TableDisplay>);
});

test('a preview with marks to open is not mounted again either', async () => {
  await keeps('text', (shown) => <PreviewDrill draft={draft(shown, 'line')} answer={standing(draft(shown, 'line'))}>{() => <input type="text" />}</PreviewDrill>);
});
