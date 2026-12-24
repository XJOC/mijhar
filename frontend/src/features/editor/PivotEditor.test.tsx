import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import type { VisualConfig } from '../../api/types';
import { t } from '../../i18n';
import { emptyDef } from '../builder/defOps';
import { PivotEditor } from './PivotEditor';
import { flatPivot, pivotSettings } from './pivotSettings';
import { RareColumns } from './RareColumns';

const field = (name: string) => ({ table: 'orders', name });
const group = (name: string) => ({ column: field(name), as: name, bucket: null });
const builder: BuilderDef = {
  ...emptyDef(),
  table: 'orders',
  conditions: [{ column: field('region'), op: 'is', values: ['Central'] }],
  breakdowns: ['region', 'city', 'branch', 'channel'].map(group),
  measures: [
    { fn: 'sum', as: 'sales', column: field('amount') },
    { fn: 'count', as: 'orders' },
    { fn: 'avg', as: 'average', column: field('amount') },
    { fn: 'distinct', as: 'buyers', column: field('buyer_id') },
  ],
};
const flat: VisualConfig = {
  x: 'city', col_col: 'branch', y: ['buyers'], money: ['sales'], totals: { rows: false, cols: true },
};

function render(visual: VisualConfig, def: BuilderDef | null, type: 'pivot' | 'map' = 'pivot') {
  return renderToStaticMarkup(
    <RareColumns
      type={type}
      builder={def}
      visual={visual}
      result={{ columns: ['region', 'city', 'branch', 'channel', 'sales', 'orders', 'average', 'buyers'], rows: [], truncated: false }}
      label={(column) => column}
      onVisual={() => undefined}
    />,
  );
}

test('only a compatible builder pivot offers levels, without upgrading a flat pivot', () => {
  const html = render(flat, builder);
  expect(html).toContain('عرض الصفوف في مستويات');
  expect(html).toContain(t('rare.sum_note'));
  expect(html).toContain('value="city" selected=""');
  expect(render(flat, null)).not.toContain('عرض الصفوف في مستويات');
  expect(render(flat, { ...builder, limit: 20 })).toBe(render(flat, null));
  expect(render(flat, builder, 'map')).not.toContain('عرض الصفوف في مستويات');
});

const levels = {
  children: ['city', 'branch'],
  measures: [
    { as: 'sales', fn: 'sum' },
    { as: 'orders', fn: 'count' },
    { as: 'average', fn: 'avg' },
    { as: 'buyers', fn: 'distinct' },
  ],
} satisfies NonNullable<VisualConfig['pivot_levels']>;
const active: VisualConfig = { ...flat, x: 'region', col_col: 'channel', pivot_levels: levels, click: 'off' };

test('activation uses the exact aliases and functions, keeps the default and totals, and clears incompatible settings', () => {
  const original: VisualConfig = {
    ...flat,
    money: ['orders', 'sales', 'buyers', 'missing'],
    board_link: { dashboard_id: 9, column: 'city', target: 'place', filters: [] },
  };
  expect(render(original, builder)).toContain(t('pivotEditor.removeLink'));
  expect(pivotSettings(builder, original)?.next).toEqual(active);
  expect(original.board_link?.column).toBe('city');
  expect(pivotSettings(builder, active)?.matches).toBe(true);
  expect(flatPivot(active)).toEqual({ ...flat, x: 'region', col_col: 'channel', click: 'off' });
  expect(active.pivot_levels).toEqual(levels);
});

test('two row levels and a single measure need no saved axis or preview values', () => {
  const def: BuilderDef = {
    ...builder,
    breakdowns: [group('area'), { ...group('city'), as: 'town' }, group('route')],
    measures: [{ fn: 'count', as: 'visits' }],
  };
  const proposal = pivotSettings(def, { x: null, y: [], money: [], totals: flat.totals });
  expect(proposal?.next).toEqual({
    x: 'area', col_col: 'route', y: ['visits'], money: [], click: 'off', totals: flat.totals,
    pivot_levels: { children: ['town'], measures: [{ as: 'visits', fn: 'count' }] },
  });
  if (!proposal) throw new Error('Expected an eligible summary');
  const html = renderToStaticMarkup(<PivotEditor builder={def} visual={proposal.next} onVisual={() => undefined} />);
  expect(html).toMatch(/area.*town.*route.*visits/);
  expect(html).not.toContain('type="radio"');
  expect(html).not.toContain(t('pivotEditor.money'));
});

test('rejects non-direct, incomplete or ambiguous definitions and disallowed measures', () => {
  const changes: Partial<BuilderDef>[] = [
    { source: builder }, { running: true }, { bin_width: 2 }, { limit: 1 },
    { sort: [{ by: { result: 'sales' }, dir: 'desc' }] },
    { joins: [{ table: 'shops', from: 'orders', column: 'shop', ref_column: 'id', kind: 'inner' }] },
    { computed: [{ name: 'extra', expr: '1', type: 'number' }] },
    { breakdowns: builder.breakdowns.slice(0, 2) },
    { breakdowns: [...builder.breakdowns, group('another')] },
    { breakdowns: [group('region'), { ...group('date'), bucket: 'month' }, group('channel')] },
    { breakdowns: [group('region'), group('BUYER_ID'), group('channel')] },
    { measures: [] }, { measures: [...builder.measures, { fn: 'count', as: 'extra' }] },
    { measures: [{ fn: 'sum', column: field('buyer_id'), as: 'bad' }, ...builder.measures.slice(3)] },
    { measures: [{ fn: 'sum', column: { table: 'shops', name: 'amount' }, as: 'total' }] },
    ...['__ALL', '__level', 'City', ' has_space', 'line\nbreak', ''].map((as) => ({ measures: [{ fn: 'count' as const, as }] })),
  ];
  for (const change of changes) expect(pivotSettings({ ...builder, ...change }, flat)).toBeNull();
  for (const fn of ['min', 'max', 'stddev'] as const) {
    expect(pivotSettings({ ...builder, measures: [{ fn, column: field('amount'), as: 'v' }] }, flat)).toBeNull();
  }
});

test('changed levels, operations or measure order require an explicit update', () => {
  const reordered = { ...builder, breakdowns: ['region', 'branch', 'city', 'channel'].map(group) };
  expect(pivotSettings(reordered, active)?.matches).toBe(false);
  expect(pivotSettings(reordered, active)?.next.pivot_levels.children).toEqual(['branch', 'city']);
  expect(pivotSettings({ ...builder, measures: [...builder.measures].reverse() }, active)?.matches).toBe(false);
  const changed = { ...levels, measures: [{ as: 'sales', fn: 'avg' as const }, ...levels.measures.slice(1)] };
  expect(pivotSettings(builder, { ...active, pivot_levels: changed })?.matches).toBe(false);
  expect(pivotSettings(builder, { ...active, y: ['buyers', 'sales'] })?.matches).toBe(false);
  expect(pivotSettings(builder, { ...active, y: ['gone'] })?.next.y).toEqual(['sales']);
  const html = render(active, reordered);
  expect(html).toContain('تحديث المستويات');
  expect(html).not.toContain('type="radio"');
});

test('active levels show the ordered path, one default, amounts only for sums and averages, and independent totals', () => {
  const html = render(active, builder);
  expect(html).toMatch(/region.*city.*branch.*channel/);
  expect(html).toContain('المقياس الافتراضي');
  expect(html.match(/type="radio"/g)).toHaveLength(4);
  const selected = html.match(/<input type="radio"[^>]*checked=""[^>]*>/g);
  expect(selected).toHaveLength(1);
  expect(selected?.[0]).toContain('value="buyers"');
  expect(html.match(/type="checkbox"/g)).toHaveLength(5);
  const currency = html.split(t('pivotEditor.money'))[1]?.split('</fieldset>')[0];
  expect(currency).toMatch(/sales.*average/);
  expect(currency).not.toMatch(/orders|buyers/);
  expect(html).toMatch(/<input type="checkbox"(?![^>]*checked)[^>]*\/>إجمالي كل صف/);
  expect(html).toMatch(/<input type="checkbox"[^>]*checked=""[^>]*\/>إجمالي كل عمود/);
  expect(html).not.toMatch(/buyer_id|Central|<select/);
  expect(html).not.toContain(t('rare.sum_note'));
  expect(html).not.toContain(t('editor.value_column'));
});

test('an unavailable or ineligible builder never falls through to flat controls for a saved hierarchy', () => {
  const locked = render(active, null);
  expect(locked).not.toMatch(/<input|<select|region|city|buyers/);
  const incompatible = render(active, { ...builder, limit: 10 });
  expect(incompatible).not.toMatch(/<select|type="radio"/);
  expect(incompatible).toContain('عرض الصفوف في مستويات');
});
