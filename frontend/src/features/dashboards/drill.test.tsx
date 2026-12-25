import { renderToStaticMarkup } from 'react-dom/server';
import { assert, describe, expect, it } from 'vitest';

import type { DashboardFilter, FilterValues, QueryResult } from '../../api/types';
import { boardLinkValues } from './boardLink';
import { BarList } from './charts/BarList';
import { toChartData } from './charts/chartData';
import { actionsOf, canSendRows, columnTargets, drillTarget, fill, isChosen, isLit, opensMenu, pointOf, seriesTarget, splitTargets, stepIndex, valuesAfterClick, type MarkTarget } from './drill';
import { CardContext, DrillContext, useMarks } from './drillContext';

function filter(name: string, extra: Partial<DashboardFilter> = {}): DashboardFilter {
  return { name, label: name, kind: 'text', multiple: false, allowed_values: [], ...extra };
}

const filters = [filter('city'), filter('tier', { allowed_values: ['gold'] })];

describe('which marks can filter', () => {
  it('takes the filter whose name is the column, and nothing else', () => {
    expect(drillTarget('city', 'الرياض', filters)?.filter?.name).toBe('city');
    expect(drillTarget('region', 'x', filters)).toBeNull();
    expect(drillTarget(null, 'x', filters)).toBeNull();
  });

  it('refuses NULL, blank and a value the filter does not accept', () => {
    expect(drillTarget('city', null, filters)).toBeNull();
    expect(drillTarget('city', '  ', filters)).toBeNull();
    expect(drillTarget('tier', 'silver', filters)).toBeNull();
    expect(drillTarget('tier', 'gold', filters)?.value).toBe('gold');
  });

  it('writes a number as text', () => {
    expect(drillTarget('city', 7, filters)?.value).toBe('7');
  });

  it('gives no targets when no filter has the name, and none for a folded slice', () => {
    const result: QueryResult = { columns: ['city', 'n'], rows: [['a', 1], ['b', 2], ['c', 3]], truncated: false };
    expect(columnTargets(result, 'n', filters)).toEqual([]);
    expect(columnTargets(result, 'city', filters).map((one) => one?.value)).toEqual(['a', 'b', 'c']);
    expect(columnTargets(result, 'city', filters, 2).map((one) => one?.value ?? null)).toEqual(['a', 'b', null]);
  });
});

describe('which marks can show rows', () => {
  it('opens rows from a column no filter is named after, when the card has a rows source', () => {
    expect(drillTarget('region', 'x', filters)).toBeNull();
    expect(drillTarget('region', 'x', filters, true)).toEqual({ column: 'region', value: 'x', filter: null, rows: true });
    expect(actionsOf(drillTarget('region', 'x', filters, true) as MarkTarget)).toEqual(['rows']);
  });

  it('offers the filter first and rows second when a mark can do both', () => {
    const both = drillTarget('city', 'جدة', filters, true);
    expect(actionsOf(both as MarkTarget)).toEqual(['filter', 'rows']);
  });

  it('keeps rows for a value the filter does not accept, and gives none for NULL or blank', () => {
    const silver = drillTarget('tier', 'silver', filters, true);
    expect(silver?.filter).toBeNull();
    expect(actionsOf(silver as MarkTarget)).toEqual(['rows']);
    expect(drillTarget('city', null, filters, true)).toBeNull();
    expect(drillTarget('city', '   ', filters, true)).toBeNull();
  });

  it('refuses a value or a column name the rows route would refuse', () => {
    expect(canSendRows('city', 'x'.repeat(1000))).toBe(true);
    expect(canSendRows('city', 'x'.repeat(1001))).toBe(false);
    expect(canSendRows('c'.repeat(64), 'x')).toBe(true);
    expect(canSendRows('c'.repeat(65), 'x')).toBe(false);
    expect(canSendRows('', 'x')).toBe(false);
    expect(canSendRows('ci\nty', 'x')).toBe(false);
    expect(canSendRows('المدينة', 'الرياض')).toBe(true);
  });

  it('gives targets for rows alone, and still none when the card can do nothing', () => {
    const result: QueryResult = { columns: ['region', 'n'], rows: [['a', 1], ['b', 2]], truncated: false };
    expect(columnTargets(result, 'region', filters)).toEqual([]);
    expect(columnTargets(result, 'region', filters, undefined, true).map((one) => one?.value)).toEqual(['a', 'b']);
  });

  it('never filters or lights a rows-only mark', () => {
    const rowsOnly = drillTarget('region', 'a', filters, true) as MarkTarget;
    expect(isLit(rowsOnly, { region: ['a'] })).toBe(false);
    expect(isChosen(rowsOnly, { region: ['a'] })).toBe(false);
    expect(valuesAfterClick(rowsOnly, { city: ['x'] })).toEqual({ city: ['x'] });
  });
});

describe('what a click writes', () => {
  const target: MarkTarget = { column: 'city', filter: filters[0] as DashboardFilter, value: 'جدة', rows: false };

  it('replaces the filter value, and a second click on the same value clears it', () => {
    const before: FilterValues = { city: ['الرياض'], tier: [] };
    expect(valuesAfterClick(target, before)).toEqual({ city: ['جدة'], tier: [] });
    const after = valuesAfterClick(target, { city: ['جدة'] });
    expect(after).toEqual({ city: [] });
    expect(isChosen(target, { city: ['جدة'] })).toBe(true);
  });

  it('sets one value on a multiple filter, which stays lit beside others', () => {
    expect(valuesAfterClick(target, { city: ['جدة', 'مكة'] })).toEqual({ city: ['جدة'] });
    expect(isLit(target, { city: ['جدة', 'مكة'] })).toBe(true);
    expect(isChosen(target, { city: ['جدة', 'مكة'] })).toBe(false);
  });
});

describe('a mark shared by local filtering and a board link', () => {
  const link = { column: 'city', target: 'delivery_city', filters: [] };
  const destination = [filter('delivery_city')];

  it('always passes the raw city while a second local click clears only the local selection', () => {
    const mark = drillTarget('city', 'جدة', filters);
    assert.isNotNull(mark);
    const before = { city: [], tier: ['gold'] };
    const local = valuesAfterClick(mark, before);
    const sent = { delivery_city: ['جدة'] };
    expect(boardLinkValues(link, mark, before, filters, destination)).toEqual(sent);
    expect(boardLinkValues(link, mark, local, filters, destination)).toEqual(sent);
    expect(local).toEqual({ city: ['جدة'], tier: ['gold'] });
    expect(valuesAfterClick(mark, local)).toEqual(before);
    expect(actionsOf(mark)).toEqual(['filter']);
  });

  it('needs no local filter and refuses a folded slice', () => {
    const mark = drillTarget('city', 'جدة', [], true);
    expect(boardLinkValues(link, mark, {}, [], destination)).toEqual({ delivery_city: ['جدة'] });
    const folded = columnTargets(result, 'city', filters, 1);
    expect(boardLinkValues(link, folded[1] ?? null, {}, filters, destination)).toBeNull();
  });
});

describe('the click', () => {
  it('reads a touch from the pointer type and a keyboard click from the missing position', () => {
    const tap = Object.assign(new Event('click'), { clientX: 10, clientY: 20, detail: 1, pointerType: 'touch' });
    expect(pointOf(tap, null)).toEqual({ x: 10, y: 20, touch: true });
    const mouse = Object.assign(new Event('click'), { clientX: 3, clientY: 4, detail: 1, pointerType: 'mouse' });
    expect(pointOf(mouse, null).touch).toBe(false);
    expect(pointOf(new Event('keydown'), null).touch).toBe(false);
  });

  it('moves along a row by arrows and jumps with Home and End', () => {
    expect(stepIndex('ArrowRight', 0, 3, 'x')).toBe(1);
    expect(stepIndex('ArrowRight', 2, 3, 'x')).toBe(2);
    expect(stepIndex('ArrowUp', 1, 3, 'y')).toBe(0);
    expect(stepIndex('End', 0, 3, 'y')).toBe(2);
    expect(stepIndex('a', 0, 3, 'y')).toBeNull();
  });

  it('fills placeholders without reading the value as a pattern', () => {
    expect(fill('x {a} y', { a: '$&' })).toBe('x $& y');
  });
});

const result: QueryResult = { columns: ['city', 'n'], rows: [['الرياض', 5], ['جدة', 3]], truncated: false };

function List({ applied }: { applied: FilterValues }) {
  const marks = useMarks(result, 'city');
  const chart = toChartData(result, { x: 'city', y: ['n'], money: [] }, 'bar');
  return chart.ok ? (
    <DrillContext value={{ filters, applied, pick: () => undefined }}>
      <BarList result={result} data={chart.data} marks={marks} />
    </DrillContext>
  ) : null;
}

function Wrapped({ applied, provide }: { applied: FilterValues; provide: boolean }) {
  return provide ? (
    <DrillContext value={{ filters, applied, pick: () => undefined }}>
      <List applied={applied} />
    </DrillContext>
  ) : (
    <List applied={applied} />
  );
}

describe('a bar list with a connected column', () => {
  it('has no button without a filter of the column name', () => {
    expect(renderToStaticMarkup(<Wrapped applied={{}} provide={false} />)).not.toContain('data-mark');
  });

  it('puts a button on every row, one tab stop, and lights the chosen row beside the dimmed rest', () => {
    const html = renderToStaticMarkup(<Wrapped applied={{ city: ['جدة'] }} provide />);
    expect(html.match(/data-mark/g)).toHaveLength(2);
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html).toContain('opacity-55');
  });

  it('dims nothing while the filter is empty', () => {
    expect(renderToStaticMarkup(<Wrapped applied={{ city: [] }} provide />)).not.toContain('opacity-55');
  });
});

function Card({ rows, off, applied = {} }: { rows: boolean; off: boolean; applied?: FilterValues }) {
  return (
    <CardContext value={{ id: 5, title: 'الطلبات', rows, off }}>
      <DrillContext value={{ filters: [], applied, pick: () => undefined }}>
        <Plain />
      </DrillContext>
    </CardContext>
  );
}

function Plain() {
  const marks = useMarks(result, 'city');
  const chart = toChartData(result, { x: 'city', y: ['n'], money: [] }, 'bar');
  return chart.ok ? <BarList result={result} data={chart.data} marks={marks} /> : null;
}

describe('a card with a rows source and no filter of its column name', () => {
  it('has a button on every row that opens rows, one tab stop, never lit', () => {
    const html = renderToStaticMarkup(<Card rows off={false} />);
    expect(html.match(/data-mark/g)).toHaveLength(2);
    expect(html).toContain('انقر لعرض الصفوف');
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html).not.toContain('aria-current');
  });

  it('has no button without a rows source, and none when the card turned clicking off', () => {
    expect(renderToStaticMarkup(<Card rows={false} off={false} />)).not.toContain('data-mark');
    expect(renderToStaticMarkup(<Card rows off />)).not.toContain('data-mark');
  });
});

describe('a card that can filter and show rows', () => {
  it('says it offers options and opens a menu', () => {
    const html = renderToStaticMarkup(
      <CardContext value={{ id: 5, title: 'x', rows: true, off: false }}>
        <Wrapped applied={{}} provide />
      </CardContext>,
    );
    expect(html).toContain('انقر لعرض الخيارات');
    expect(html).toContain('aria-haspopup="menu"');
  });

  it('with click off, the filter is off as well', () => {
    const html = renderToStaticMarkup(
      <CardContext value={{ id: 5, title: 'x', rows: true, off: true }}>
        <Wrapped applied={{}} provide />
      </CardContext>,
    );
    expect(html).not.toContain('data-mark');
  });
});

describe('a chart split by a second column', () => {
  const pay: DashboardFilter = { name: 'pay', label: 'الدفع', kind: 'text', multiple: false, allowed_values: [] };
  // The last cell is the folded rest, which stands for no one value.
  const series = { column: 'pay', cells: ['نقدي', 'بطاقة', null] };
  const rows: QueryResult = { columns: ['city', 'n'], rows: [['جدة', 1], [null, 2]], truncated: false };

  it('has one mark per label and series, and none where the label has no value', () => {
    const marks = splitTargets(rows, 'city', series, [], true);
    expect(marks.map((one) => one && [one.value, one.split?.value])).toEqual([['جدة', 'نقدي'], ['جدة', 'بطاقة'], null, null, null, null]);
  });

  it('opens no rows for the folded rest, which would be more rows than its figure counts', () => {
    const marks = splitTargets(rows, 'city', series, filters, true);
    expect(actionsOf(marks[0] as MarkTarget)).toEqual(['filter', 'rows']);
    expect(actionsOf(marks[2] as MarkTarget)).toEqual(['filter']);
  });

  it('filters by the series too, and says so in a menu even when it is the only action', () => {
    const only = splitTargets(rows, 'city', series, [pay], false)[1] as MarkTarget;
    expect(actionsOf(only)).toEqual(['split']);
    expect(opensMenu(only)).toBe(true);
    expect(valuesAfterClick(seriesTarget(only) as MarkTarget, {})).toEqual({ pay: ['بطاقة'] });
  });

  it('does no work for a card whose marks can do nothing', () => {
    expect(splitTargets(rows, 'city', series, [], false)).toEqual([]);
  });
});
