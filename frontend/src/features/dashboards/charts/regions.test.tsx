import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { Cell, DashboardFilter, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { CardContext, DrillContext } from '../drillContext';
import { RegionList } from './RegionList';
import { RegionChart } from './RegionChart';
import { computeRegions, excludedRegions, regionText } from './regions';

const visual: VisualConfig = { x: 'place', y: ['orders'], money: [] };

function source(rows: Cell[][]): QueryResult {
  return { columns: ['place', 'orders'], rows, truncated: false };
}

function regions(rows: Cell[][]) {
  const output = computeRegions(source(rows), visual);
  if (!output.ok) throw new Error(output.problem);
  return output.map;
}

test('holds the 13 compass positions and matches only full or short Arabic region names', () => {
  const names = [
    'تبوك', 'الجوف', 'الشمالية', 'منطقة المدينة المنورة', 'حـائل', 'القصيم',
    'مكة', 'مِنْطَقَة   الرياض', 'المنطقة الشرقية', 'الباحة', 'عسير', 'نجران', 'جازان',
  ];
  const map = regions(names.map((name, i) => [name, i]));
  expect(map.tiles.map((tile) => [tile.col, tile.row])).toEqual([
    [1, 1], [2, 1], [3, 1], [1, 2], [2, 2], [3, 2],
    [1, 3], [3, 3], [4, 3], [1, 4], [2, 4], [3, 4], [1, 5],
  ]);
  expect(map.ranked).toHaveLength(13);
  expect(map.tiles[7]?.name).toBe(t('regions.riyadh'));
  expect(map.tiles[7]?.value?.raw).toBe(names[7]);
  expect(map.tiles[0]?.value?.figure).toBe('0');
  expect(map.tiles[12]?.value?.level).toBe(5);
  expect(map.excluded).toBe(0);
});

test('keeps the first input, including zero and NULL, and never treats a gap as zero', () => {
  const map = regions([['المدينة', null], ['المدينة المنورة', 6], ['شرقـية', 0], ['المنطقة الشرقية', 5]]);
  expect(map.duplicate).toBe(true);
  expect(map.ranked).toHaveLength(1);
  expect(map.tiles[3]?.value).toBeNull();
  expect(map.tiles[8]?.value?.figure).toBe('0');
  expect(map.tiles[0]?.value).toBeNull();
});

test('keeps exact digits and assigns tied decimal values to the first shared quantile', () => {
  const map = regions([
    ['تبوك', '9007199254740993.00'], ['الباحة', '9007199254740992'], ['القصيم', '-1.30'],
    ['مكة', '0.0000'], ['عسير', -1.3],
  ]);
  expect(map.ranked.map((v) => v.level)).toEqual([5, 4, 3, 1, 1]);
  expect(map.ranked[0]?.figure).toBe('9,007,199,254,740,993.00');
  expect(map.ranked[1]?.name).toBe(t('regions.baha'));
  expect(map.ranked[2]?.figure).toBe('0.0000');
  expect(regionText('Orders', map)).toContain('9,007,199,254,740,993.00');
});

test('counts unknown labels and limits examples to three without guessing cities', () => {
  const map = regions([['منطقة الرياض', 7], ['جدة', 10], ['الخرج', 20], ['نيوم', 15], ['حفر الباطن', 8], [null, 1]]);
  expect(map.unknown).toEqual(['جدة', 'الخرج', 'نيوم']);
  expect(map.excluded).toBe(5);
  expect(map.ranked).toHaveLength(1);
  expect(excludedRegions(map, 6)).toContain('5 من 6');
  expect(excludedRegions(map, 6)).not.toContain('حفر الباطن');
});

test('binds the selected columns by their names and leaves input unchanged', () => {
  const input = { ...source([['unused', '12.40', 'حايل']]), columns: ['extra', 'orders', 'place'] };
  const before = structuredClone(input);
  const output = computeRegions(input, { ...visual, money: ['orders'] });
  expect(output.ok && output.map.money).toBe(true);
  expect(output.ok && output.map.ranked[0]?.figure).toBe('12.40');
  expect(input).toEqual(before);
});

test('refuses incomplete data, ambiguous column choices and missing measures', () => {
  const one = source([['الرياض', 1]]);
  expect(computeRegions({ ...one, truncated: true }, visual)).toEqual({ ok: false, problem: 'truncated' });
  expect(computeRegions({ ...one, columns: ['place', 'orders', 'orders'] }, visual)).toEqual({ ok: false, problem: 'invalid' });
  for (const config of [{ x: null }, { x: 'missing' }, { y: ['place'] }, { y: [] }]) {
    expect(computeRegions(one, { ...visual, ...config })).toEqual({ ok: false, problem: 'invalid' });
  }
});

test.each([true, '12%', NaN, Infinity])('invalid measure %s has no misleading scale', (value) => {
  expect(computeRegions(source([['تبوك', 1], ['الرياض', value]]), visual)).toEqual({ ok: false, problem: 'invalid' });
});

test('renders a localized problem for unmatched places, blank measures and empty data', () => {
  const markup = (rows: Cell[][]) => renderToStaticMarkup(<RegionChart title="orders" result={source(rows)} visual={visual} rows={2} />);
  expect(markup([['جدة', 500]])).toContain(t('regions.unknown'));
  expect(markup([['مكة', null]])).toContain(t('regions.no_values'));
  expect(markup([])).toContain(t('result.empty'));
});

function chart(off: boolean) {
  const filter: DashboardFilter = { name: 'place', label: 'region', kind: 'text', multiple: false, allowed_values: [] };
  const result = source([['جدة', 7], ['منطقة الرياض', '0.00'], ['الرياض', 123], ['مكة', null]]);
  return renderToStaticMarkup(
    <CardContext.Provider value={{ id: 12, title: 'orders', rows: true, off }}>
      <DrillContext.Provider value={{ filters: [filter], applied: { place: ['منطقة الرياض'] }, pick: () => undefined }}>
        <RegionChart result={result} title="orders" visual={{ ...visual, money: ['orders'] }} rows={2} />
      </DrillContext.Provider>
    </CardContext.Provider>,
  );
}

test('only a valued tile can drill, using the original label and a reachable tab stop', () => {
  const html = chart(false);
  expect(html.match(/<button /g)).toHaveLength(1);
  expect(html).toContain('data-value="منطقة الرياض"');
  expect(html).toContain('aria-current="true"');
  expect(html).toMatch(/tabindex="0"/i);
  expect(html).toContain('0.00');
  expect(html).toContain(t('money.riyal'));
  expect(html).toContain(t('regions.duplicate'));
  expect(html).toContain('جدة');
  expect(html).toContain('—');
  expect(chart(true)).not.toContain('<button ');
});

test('ranking orders signed values and positions negative bars before zero', () => {
  const map = regions([['عسير', '-2'], ['جازان', '8'], ['الشرقية', 0]]);
  const html = renderToStaticMarkup(<RegionList map={map} width={500} height={320} />);
  expect(html.indexOf('جازان')).toBeLessThan(html.indexOf('الشرقية'));
  expect(html.indexOf('الشرقية')).toBeLessThan(html.indexOf('عسير'));
  expect(html).toContain('margin-inline-start:0%;width:20%');
  expect(html).toContain('margin-inline-start:20%;width:80%');
  expect(html).toContain('margin-inline-start:20%;width:0%');
});

test('a constant series remains one color and visible in the mobile list', () => {
  const result = source([['مكة', '0.00'], ['القصيم', 0]]);
  const html = renderToStaticMarkup(<RegionChart result={result} visual={visual} rows={2} title="orders" />);
  expect(html).toContain('dir="ltr"');
  expect(html).toContain('grid-cols-4 grid-rows-5');
  expect(html).toContain('max-phone:block');
  expect(html).toContain(t('regions.ranking'));
  expect(html).toContain('0.00');
  expect(html).not.toContain('NaN');
  expect(regions(result.rows).ranked.map((v) => v.level)).toEqual([1, 1]);
});
