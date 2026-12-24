import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { togglePivotRow, visiblePivotRows } from './pivotLevelGrid';
import { computePivotLevels, type PivotLevelRow, type PivotMember } from './pivotLevels';
import { PivotLevelsGrid } from './PivotLevelsGrid';

const store = { id: 'shop', label: 'المتجر' };
const web = { id: 'web', label: 'الويب' };
const central = { id: 'central', label: 'الوسطى' };
const riyadh = { id: 'riyadh', label: 'الرياض' };

function row(path: PivotMember[], channel: PivotLevelRow['channel'], value: PivotLevelRow['value']): PivotLevelRow {
  return { level: path.length, path, channel, value };
}

const buyers = [
  row([central], store, 2), row([central], web, 2), row([central], 'all', 3),
  row([central, riyadh], store, 1), row([central, riyadh], web, 2), row([central, riyadh], 'all', 2),
  row([], store, 3), row([], web, 3), row([], 'all', 4),
];

function accepted(rows: PivotLevelRow[], metric = 'buyers') {
  const result = computePivotLevels({ metric, rows, truncated: false });
  if (!result.ok) throw new Error(result.problem);
  return result.tree;
}

function values(markup: string) {
  return Array.from(markup.matchAll(/<td\b[^>]*>(.*?)<\/td>/g), cell => cell[1]?.replace(/<[^>]+>/g, ''));
}

test('displays independent source counts for a folded region and the full scope', () => {
  const html = renderToStaticMarkup(<PivotLevelsGrid tree={accepted(buyers)} />);
  expect(html).toContain('aria-expanded="false"');
  expect(html).not.toContain(riyadh.label);
  expect(values(html)).toEqual(['2', '2', '3', '3', '3', '4']);
  expect(html).toContain('<tfoot');
  expect(html).toContain(t('pivotGrid.fullScope'));
});

test('the column names and the row names stay in view while the figures scroll', () => {
  const html = renderToStaticMarkup(<PivotLevelsGrid tree={accepted(buyers)} />);
  expect(html).toMatch(/<thead class="sticky top-0 /);
  const names = html.match(/<th scope="(row|col)" class="[^"]*sticky[^"]*start-0[^"]*bg-panel/g);
  expect(names).toHaveLength(3);
});

test('one missing combined count hides the whole column, including the footer', () => {
  const partial = buyers.filter(r => r.level !== 2 || r.channel !== 'all');
  const html = renderToStaticMarkup(<PivotLevelsGrid tree={accepted(partial)} />);
  expect(values(html)).toEqual(['2', '2', '3', '3']);
  const header = html.match(/<thead[^>]*>(.*?)<\/thead>/)?.[1];
  expect(header?.match(/scope="col"/g)).toHaveLength(3);
  expect(header).not.toContain(t('pivotGrid.total'));
  expect(html).toContain(t('pivotGrid.noTotals'));
});

test('opening a region keeps the city distinct count and the two outer totals unchanged', () => {
  const { root } = accepted(buyers);
  const region = root.children[0];
  if (!region) throw new Error('Missing region');
  const open = togglePivotRow(root, new Set(), region.key);
  const rows = visiblePivotRows(root, open);
  expect(rows[1]).toMatchObject({ path: [central, riyadh], cells: ['1', '2'], total: '2' });
  expect(rows[0]?.total).toBe('3');
  expect(root.total).toBe('4');
});

test('folding and changing metrics preserve nested choices by full path, even with identical city names', () => {
  const west = { id: 'west', label: 'الغربية' };
  const market = { id: 'market', label: 'السوق' };
  const branch = { id: 'shop', label: 'الفرع' };
  const first = row([central, riyadh, market], web, 1);
  const second = row([west, riyadh, branch], web, 2);
  const { root } = accepted([first, second]);
  const [a, b] = root.children;
  const city = a?.children[0];
  if (!a || !b || !city) throw new Error('Missing path');
  const both = togglePivotRow(root, togglePivotRow(root, new Set(), a.key), b.key);
  const open = togglePivotRow(root, both, city.key);
  const closed = togglePivotRow(root, open, a.key);
  expect(visiblePivotRows(root, closed).map(n => n.path)).toEqual([[central], [west], [west, riyadh]]);
  const next = accepted([second, { ...first, value: '17.50' }], 'average').root;
  const reopened = togglePivotRow(next, closed, a.key);
  expect(visiblePivotRows(next, reopened).map(n => n.path)).toEqual([
    [west], [west, riyadh], [central], [central, riyadh], [central, riyadh, market],
  ]);
  expect(visiblePivotRows(next, reopened).at(-1)?.cells).toEqual(['17.50']);
  expect(visiblePivotRows(next, new Set()).map(n => n.path)).toEqual([[west], [central]]);
});

test('a missing member, a literal all channel, explicit nulls and zero are different from the totals', () => {
  const missing = { id: null, label: null };
  const literal = { id: 'all', label: 'all' };
  const tree = accepted([
    row([missing], missing, 0), row([missing], 'all', null),
    row([], missing, 1), row([], literal, 2), row([], 'all', 3),
  ]);
  const html = renderToStaticMarkup(<PivotLevelsGrid tree={tree} />);
  expect(values(html)).toEqual(['0', '—', '—', '1', '2', '3']);
  expect(html.split(t('pivotGrid.missing'))).toHaveLength(3);
  expect(html).toContain('>all<');
  expect(html.split('aria-label="' + t('pivot.none') + '"')).toHaveLength(3);
  expect(html).toContain(t('pivotGrid.total'));
  expect(html).not.toContain(t('pivotGrid.noTotals'));
});

test('respects both independent total settings without claiming intentionally hidden totals are missing', () => {
  for (const rows of [true, false]) {
    for (const cols of [true, false]) {
      const html = renderToStaticMarkup(<PivotLevelsGrid tree={accepted(buyers)} totals={{ rows, cols }} />);
      expect(html.includes('<tfoot')).toBe(cols);
      expect(html.includes(t('pivotGrid.total'))).toBe(rows);
      expect(values(html)).toHaveLength((2 + Number(rows)) * (1 + Number(cols)));
    }
  }
  const tree = accepted(buyers.slice(0, -1));
  const html = renderToStaticMarkup(<PivotLevelsGrid tree={tree} totals={{ rows: false, cols: true }} />);
  expect(html).not.toContain(t('pivotGrid.noTotals'));
});

test('rounds for display only, without losing large digits or replacing absent scopes with child values', () => {
  const tree = accepted([
    row([central, riyadh], store, '17.500'), row([central], web, '11.666666'),
    row([], store, '18446744073709551615.995'), row([], web, '-1.005'),
  ], 'avg');
  const before = structuredClone(tree);
  const html = renderToStaticMarkup(<PivotLevelsGrid tree={tree} money />);
  expect(values(html)).toEqual(['—', '11.67', '18,446,744,073,709,551,616.00', '−1.01']);
  expect(html).toContain(t('money.riyal'));
  expect(tree).toEqual(before);
});

test('uses a named scroll region, native disclosure buttons and row and column headers', () => {
  const html = renderToStaticMarkup(
    <PivotLevelsGrid tree={accepted(buyers)} title="Sales" levels={['Region', 'City']} />,
  );
  expect(html).toContain('role="region"');
  expect(html).toContain('tabindex="0"');
  expect(html).toContain('Sales');
  expect(html).toContain('Region');
  expect(html).toContain('City');
  expect(html).toContain('aria-label="' + central.label + '"');
  expect(html).toContain('<button type="button"');
  expect(html.split('scope="col"')).toHaveLength(5);
  expect(html.split('scope="row"')).toHaveLength(3);
  expect(html).not.toContain(t('money.riyal'));
});

test('the last of 500 paths reaches the 24th channel after opening both ancestors', () => {
  const channels = Array.from({ length: 24 }, (_, i) => ({ id: String(i), label: 'Channel ' + String(i) }));
  const last = channels.at(-1);
  if (!last) throw new Error('Missing channel');
  const rows = channels.map(channel => row([], channel, 1));
  for (let i = 1; i <= 498; i++) {
    const branch = { id: String(i), label: 'Branch ' + String(i) };
    rows.push(row([central, riyadh, branch], last, i));
  }
  const tree = accepted(rows);
  const region = tree.root.children[0];
  const city = region?.children[0];
  if (!region || !city) throw new Error('Missing path');
  const open = togglePivotRow(tree.root, new Set(), region.key);
  const visible = visiblePivotRows(tree.root, togglePivotRow(tree.root, open, city.key));
  expect(visible).toHaveLength(500);
  expect(visible.at(-1)?.path.at(-1)?.label).toBe('Branch 498');
  expect(visible.at(-1)?.cells[23]).toBe('498');
  const folded = renderToStaticMarkup(<PivotLevelsGrid tree={tree} />);
  expect(folded).toContain(last.label);
  expect(folded).not.toContain('Branch 498');
  expect(folded).toContain(t('pivotGrid.gap'));
  expect(values(folded).slice(0, 24)).toEqual(Array<string>(24).fill('—'));
});

test('shows a zero after returns, an absent amount and a scoped footer without synthesizing values', () => {
  const kharj = { id: 'kharj', label: 'الخرج' };
  const tree = accepted([
    row([kharj], store, '0.000'), row([kharj], web, null), row([kharj], 'all', '0.00'),
    row([], store, 0), row([], 'all', 0),
  ], 'sales');
  const html = renderToStaticMarkup(<PivotLevelsGrid tree={tree} />);
  expect(values(html)).toEqual(['0', '—', '0', '0', '—', '0']);
  expect(html).toContain(t('pivotGrid.gap'));
  expect(html).not.toContain('<button');
});

test('labels a blank dimension separately from a missing one and never prints its lookup key', () => {
  const tree = accepted([row([{ id: 'internal-key', label: ' ' }], web, 0)]);
  const html = renderToStaticMarkup(<PivotLevelsGrid tree={tree} />);
  expect(html).toContain(t('pivotGrid.unnamed'));
  expect(html).not.toContain(t('pivotGrid.missing'));
  expect(html).not.toContain('internal-key');
});
