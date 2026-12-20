import { expect, test } from 'vitest';

import type { Cell } from '../../../api/types';
import { computePivotLevels, type PivotLevelRow, type PivotMember } from './pivotLevels';

const shop = { id: 'shop', label: 'المتجر' };
const web = { id: 'web', label: 'الويب' };
const central = { id: 'central', label: 'الوسطى' };
const riyadh = { id: 'riyadh', label: 'الرياض' };

function row(path: PivotMember[], channel: PivotLevelRow['channel'], value: Cell): PivotLevelRow {
  return { level: path.length, path, channel, value };
}

function scope(path: PivotMember[], store: Cell, online: Cell, total: Cell) {
  return [row(path, shop, store), row(path, web, online), row(path, 'all', total)];
}

function tree(rows: PivotLevelRow[], metric = 'buyers') {
  const result = computePivotLevels({ metric, rows, truncated: false });
  if (!result.ok) throw new Error(`expected a tree, got ${result.problem}`);
  return result.tree;
}

const buyers = [
  ...scope([central, riyadh], 1, 2, 2),
  ...scope([central], 2, 2, 3),
  ...scope([], 3, 3, 4),
];

test('uses the distinct count for Riyadh even when the same buyer used both channels', () => {
  const result = tree(buyers);
  expect(result.hasTotals).toBe(true);
  expect(result.root.children[0]?.children[0]).toMatchObject({ cells: ['1', '2'], total: '2' });
  expect(result.root.children[0]?.total).toBe('3');
  expect(result.root).toMatchObject({ cells: ['3', '3'], total: '4' });
});

test('omits the whole combined column without replacing a missing total by a sum', () => {
  for (const rows of [buyers.filter(r => r.channel !== 'all'), buyers.slice(0, -1)]) {
    const { root, hasTotals } = tree(rows);
    expect(hasTotals).toBe(false);
    expect(root.cells).toEqual(['3', '3']);
    expect(root.total).toBeUndefined();
    expect(root.children[0]?.children[0]?.total).toBeUndefined();
  }
});

const west = { id: 'west', label: 'الغربية' };
const kharj = { id: 'kharj', label: 'الخرج' };
const nada = { id: 'nada', label: 'الندى' };
const malaz = { id: 'malaz', label: 'الملز' };
const market = { id: 'market', label: 'السوق' };
const jeddah = { id: 'jeddah', label: 'جدة' };
const safa = { id: 'safa', label: 'الصفا' };

type Metric = 'sum' | 'count' | 'avg' | 'buyers';
type Order = [path: PivotMember[], channel: PivotMember, amount: number | null, buyer: string | null];

const orders: Order[] = [
  [[central, riyadh, nada], shop, 10, 'A'],
  [[central, riyadh, nada], web, 15, 'A'],
  [[central, riyadh, nada], web, 25, 'B'],
  [[central, riyadh, malaz], web, 20, 'B'],
  [[central, kharj, market], shop, 35, 'C'],
  [[central, kharj, market], shop, -35, 'C'],
  [[central, kharj, market], web, null, null],
  [[west, jeddah, safa], shop, 0, 'A'],
  [[west, jeddah, safa], web, 90, 'D'],
  [[west, { id: 'makkah', label: 'مكة' }, { id: 'noor', label: 'النور' }], shop, 140, 'D'],
];

// Only the simulated source knows the order and buyer identities.
function measure(group: Order[], metric: Metric) {
  if (!group.length) return null;
  if (metric === 'count') return group.length;
  if (metric === 'buyers') return new Set(group.map(order => order[3]).filter(id => id !== null)).size;
  const amounts = group.map(order => order[2]).filter(value => value !== null);
  if (!amounts.length) return null;
  const sum = amounts.reduce((a, b) => a + b, 0);
  return metric === 'avg' ? Number((sum / amounts.length).toFixed(2)) : sum;
}

function source(metric: Metric, group = orders, path: PivotMember[] = []): PivotLevelRow[] {
  const channel = (member: PivotMember) => measure(group.filter(order => order[1] === member), metric);
  const rows = scope(path, channel(shop), channel(web), measure(group, metric));
  const members = new Set(group.map(order => order[0][path.length]));
  for (const member of members) {
    if (member) {
      const child = group.filter(order => order[0][path.length] === member);
      rows.push(...source(metric, child, [...path, member]));
    }
  }
  return rows;
}

test.each<[Metric, string, string, string, string, string, string]>([
  ['sum', '70', '70', '230', '150', '150', '300'],
  ['count', '4', '7', '3', '5', '5', '10'],
  ['avg', '17.5', '11.67', '76.67', '30', '37.5', '33.33'],
  ['buyers', '2', '3', '2', '3', '3', '4'],
])('matches all six source scopes for %s across the ten orders', (metric, city, middle, western, store, online, total) => {
  const result = tree(source(metric), metric);
  expect(result.metric).toBe(metric);
  expect(result.channels).toEqual([shop, web]);
  const [first, second] = result.root.children;
  expect(first?.children[0]).toMatchObject({ path: [central, riyadh], total: city });
  expect(first).toMatchObject({ path: [central], total: middle });
  expect(second).toMatchObject({ path: [west], total: western });
  expect(result.root).toMatchObject({ path: [], cells: [store, online], total });

  const restricted = tree(source(metric, orders.filter(order => order[0][0] === central)), metric);
  expect(restricted.root.children).toHaveLength(1);
  expect(restricted.root).toMatchObject({ cells: first?.cells, total: middle });
});

test.each<[Metric, string | null, string | null]>([
  ['sum', '0', null],
  ['count', '2', '1'],
  ['avg', '0', null],
  ['buyers', '1', '0'],
])('distinguishes returns, a missing amount and an empty shop for %s', (metric, store, online) => {
  const region = tree(source(metric), metric).root.children[0];
  const missing = region?.children[0]?.children[1];
  expect(missing?.path).toEqual([central, riyadh, malaz]);
  expect(missing?.cells[0]).toBeNull();
  const city = region?.children[1];
  expect(city?.cells).toEqual([store, online]);
  expect(city?.children[0]).toMatchObject({ path: [central, kharj, market], cells: [store, online] });
});

test('keeps equal city names and local IDs separate, with stable expansion keys across metrics', () => {
  const east = row([central, riyadh], web, 1);
  const other = row([west, riyadh], web, 2);
  const rows = [east, other, row([west], shop, 0), row([central], web, 1)];
  const before = structuredClone(rows);
  const { root, channels } = tree(rows);
  expect(rows).toEqual(before);
  expect(channels).toEqual([web, shop]);
  const [first, second] = root.children;
  const a = first?.children[0];
  const b = second?.children[0];
  expect(a).toMatchObject({ path: [central, riyadh], cells: ['1', null] });
  expect(b).toMatchObject({ path: [west, riyadh], cells: ['2', null] });
  expect(a?.key).not.toBe(b?.key);
  expect(second?.cells).toEqual([null, '0']);
  expect(root.cells).toEqual([null, null]);
  const changed = tree([row([west, riyadh], web, 90), row([central, riyadh], web, 60)], 'sum');
  expect(changed.root.children[1]?.children[0]?.key).toBe(a?.key);
  expect(changed.root.children[0]?.children[0]?.key).toBe(b?.key);
});

test('keys are full paths even when IDs contain separators or labels match', () => {
  const member = (id: string) => ({ id, label: 'same' });
  const { root } = tree([
    row([member('a/b'), member('c')], shop, 1),
    row([member('a'), member('b/c')], shop, 2),
    row([member('a'), member('__proto__')], shop, 3),
  ]);
  const cities = root.children.flatMap(region => region.children);
  expect(new Set(cities.map(city => city.key)).size).toBe(3);
  expect(cities.map(city => city.cells)).toEqual([['1'], ['2'], ['3']]);
});

test('separates missing dimensions from both all scopes and keeps explicit NULL totals', () => {
  const missing = { id: null, label: null };
  const literal = { id: 'all', label: 'all' };
  const { root, hasTotals, channels } = tree([
    row([missing], missing, 0),
    row([missing], 'all', null),
    row([], literal, 1),
    row([], missing, 2),
    row([], 'all', 2),
  ]);
  expect(hasTotals).toBe(true);
  expect(channels).toEqual([missing, literal]);
  expect(root).toMatchObject({ cells: ['2', '1'], total: '2' });
  expect(root.children[0]).toMatchObject({ path: [missing], cells: ['0', null], total: null });
});

test('keeps exact source decimals, leaving absent ancestor cells blank even for sums', () => {
  const { root, hasTotals } = tree([
    row([central, riyadh], shop, '18446744073709551615.01'),
    row([central, riyadh], 'all', '-35.00'),
    row([], 'all', 70),
  ], 'sum');
  expect(hasTotals).toBe(false);
  expect(root.children[0]?.children[0]?.cells).toEqual(['18446744073709551615.01']);
  expect(root.children[0]?.cells).toEqual([null]);
  expect(root.cells).toEqual([null]);
});

function failure(rows: PivotLevelRow[], problem: string) {
  expect(computePivotLevels({ rows, metric: 'buyers', truncated: false })).toEqual({ ok: false, problem });
}

test('rejects a repeated key even after NULL or zero, including footer and combined values', () => {
  for (const path of [[], [central], [central, riyadh, nada]]) {
    for (const channel of [shop, 'all'] as const) {
      for (const first of [0, null]) {
        const record = row(path, channel, first);
        failure([record, row([west], web, 1), { ...structuredClone(record), value: 2 }], 'duplicate');
      }
    }
  }
});

test('a truncated response never yields partial data and an empty response stays empty', () => {
  expect(computePivotLevels({ metric: 'buyers', rows: buyers, truncated: true }))
    .toEqual({ ok: false, problem: 'truncated' });
  failure([], 'empty');
});

test('requires explicit consistent levels and labels, rejecting a fourth level', () => {
  failure([{ ...row([central], shop, 1), level: 0 }], 'levels');
  failure([{ ...row([], shop, 1), level: 1 }], 'levels');
  failure([row([central, riyadh, nada, malaz], shop, 1)], 'levels');
  failure([...buyers, row([{ ...central, label: 'other' }], web, 1)], 'dimension');
  failure([...buyers, row([west], { ...web, label: 'other' }, 1)], 'dimension');
});

test('rejects invalid values even in a combined column that would be hidden', () => {
  for (const invalid of [true, NaN, Infinity, '1e-7', 'invalid', '3'.repeat(1025)]) {
    failure([row([central], shop, 1), row([], 'all', invalid)], 'value');
  }
});

test('fits 500 nodes across all levels and 24 channels plus their independent totals', () => {
  const member = (i: number) => ({ id: String(i), label: String(i) });
  const channels = Array.from({ length: 24 }, (_, i) => member(i));
  const branches = Array.from({ length: 498 }, (_, i) => [central, riyadh, member(i)]);
  const paths = [[], [central], [central, riyadh], ...branches];
  const rows = paths.flatMap(path => [
    ...channels.map(channel => row(path, channel, 1)),
    row(path, 'all', 1),
  ]);
  const result = tree(rows);
  expect(result.channels).toHaveLength(24);
  expect(result.hasTotals).toBe(true);
  expect(result.root.total).toBe('1');
  expect(result.root.children[0]?.children[0]?.children).toHaveLength(498);
  failure([...rows, row([west], member(0), 1)], 'rows');
  failure([...rows, row([], member(24), 1)], 'cols');

  // Prefixes count even when no parent has an explicit aggregate.
  failure([...branches, [central, riyadh, member(498)]].map(path => row(path, shop, 1)), 'rows');
});
