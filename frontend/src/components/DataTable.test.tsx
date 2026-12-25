import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';

import { t } from '../i18n';
import { DataTable } from './DataTable';
import { rowWindow, type Viewport } from './DataTableWindow';
import { measureView, watchSize } from './useRowsInView';

const noRows = { columns: ['id', 'note'], rows: [], truncated: false };

function headers(html: string): string[] {
  return [...html.matchAll(/<th [^>]*aria-sort="(\w+)"[^>]*>.*?<span class="truncate">(\w+)<\/span>/g)].map(
    ([, sort, name]) => `${String(name)}:${String(sort)}`,
  );
}

test('no rows with known columns keeps the sortable header above the message', () => {
  const html = renderToStaticMarkup(
    <DataTable result={noRows} sort={{ column: 'note', dir: 'desc' }} onSort={() => undefined} />,
  );
  expect(headers(html)).toEqual(['id:none', 'note:descending']);
  expect(html).toContain('<button type="button"');
  expect(html).toContain(t('result.empty'));
});

test('no rows and no columns shows the message alone', () => {
  const html = renderToStaticMarkup(<DataTable result={{ ...noRows, columns: [] }} emptyMessage="explorer.no_rows" />);
  expect(html).not.toContain('<table');
  expect(html).toContain(t('explorer.no_rows'));
});

test('the row count takes the Arabic plural form', () => {
  const rows = (count: number) => ({ columns: ['n'], rows: Array.from({ length: count }, (_, i) => [i]), truncated: false });
  expect(renderToStaticMarkup(<DataTable result={rows(2)} />)).toContain('صفان');
  expect(renderToStaticMarkup(<DataTable result={rows(11)} />)).toContain('11 صفاً');
});

test('a long value keeps its own direction, so a narrow cell cuts its end and not its start', () => {
  const result = { columns: ['created_at', 'total'], rows: [['2024-01-05 10:30:00', '1500.50']], truncated: false };
  const cells = [...renderToStaticMarkup(<DataTable result={result} />).matchAll(/<td class="([^"]*)"><span dir="auto" class="([^"]*)">/g)];
  expect(cells).toHaveLength(2);
  for (const [, , inner] of cells) {
    expect(inner?.split(' ')).toEqual(expect.arrayContaining(['inline-block', 'max-w-full', 'truncate']));
  }
  expect(cells[1]?.[1]).toContain('text-end rtl:text-start');
});

test('numbers are grouped, and an identifier column or a key column stays as stored', () => {
  const result = {
    columns: ['id', 'customer_id', 'code', 'total', 'note'],
    rows: [[1234567, 7654321, 1234567, '1234567.50', 'a 1234567']],
    truncated: false,
  };
  const html = renderToStaticMarkup(<DataTable result={result} keyColumns={new Set(['code'])} />);
  const figures = [...html.matchAll(/<span dir="ltr" class="font-figure text-figure font-medium">([^<]*)<\/span>/g)].map(([, text]) => text);
  expect(figures).toEqual(['1234567', '7654321', '1234567', '1,234,567.50']);
  expect(html).toContain('a 1234567');
});

describe('a number column puts its header at the right, over its digits; any other column at start', () => {
  const result = { columns: ['total', 'note'], rows: [['1500.50', 'Tabuk'], [null, 'Abha']], truncated: false };

  function heads(html: string) {
    return [...html.matchAll(/<th [^>]*class="([^"]*)"[^>]*>(.*?)<\/th>/g)].map(([, cls = '', inner = '']) => ({
      cls: cls.split(' '),
      button: /<button [^>]*class="([^"]*)"/.exec(inner)?.[1]?.split(' ') ?? null,
    }));
  }

  test('in a plain table', () => {
    const [total, note] = heads(renderToStaticMarkup(<DataTable result={result} />));
    expect(total?.cls).toEqual(expect.arrayContaining(['text-end', 'rtl:text-start']));
    expect(note?.cls).toContain('text-start');
  });

  test('in a sortable table, where the header is a button', () => {
    const [total, note] = heads(renderToStaticMarkup(<DataTable result={result} sort={null} onSort={() => undefined} />));
    expect(total?.button).toEqual(expect.arrayContaining(['justify-end', 'rtl:justify-start']));
    expect(note?.button).toContain('justify-start');
  });
});

test('a date-time cell shows a space where the server sends "T"', () => {
  const result = { columns: ['created_at', 'city'], rows: [['2026-12-06T17:58:12', 'Tabuk']], truncated: false };
  const html = renderToStaticMarkup(<DataTable result={result} />);
  expect(html).toContain('2026-12-06 17:58:12');
  expect(html).not.toContain('2026-12-06T17:58:12');
  expect(html).toContain('Tabuk');
});

test('a TINYINT(1) value reads as yes or no in Arabic, and NULL stays NULL', () => {
  const result = { columns: ['paid'], rows: [[true], [false], [null]], truncated: false };
  const cells = [...renderToStaticMarkup(<DataTable result={result} />).matchAll(/<td [^>]*><span dir="auto"[^>]*>(.*?)<\/span><\/td>/g)].map(
    ([, inner]) => inner?.replace(/<[^>]+>/g, ''),
  );
  expect(cells).toEqual(['نعم', 'لا', t('value.null')]);
});

test('date and date-time columns are as wide as their values, so each shows whole', () => {
  const result = {
    columns: ['id', 'ordered_at', 'day'],
    rows: [[1, '2024-01-03T10:07:00', '2024-01-03'], [2, null, '2024-01-04']],
    truncated: false,
  };
  const html = renderToStaticMarkup(<DataTable result={result} />);
  const widths = [...html.matchAll(/<th [^>]*class="h-field (w-\d+) /g)].map(([, width]) => width);
  expect(widths).toEqual(['w-48', 'w-48', 'w-48']);
  // Each is as wide as its own longest value: nineteen characters of date-time, ten of date.
  expect(html).toContain('var(--text-control) * 9.5 +');
  expect(html).toContain('var(--text-control) * 5 +');
  // The table still fills its card, and grows past it rather than cut a date.
  expect(html).toContain('max(100%, calc(var(--spacing) * 0 + 0px + max(80px, calc(');
  expect(html).toContain('select-all');
});

test('a column of dates has room for its name as well', () => {
  const head = (name: string) => renderToStaticMarkup(<DataTable result={{ columns: [name], rows: [['2024-01-03']], truncated: false }} />);
  expect(head('تاريخ التسجيل')).toContain('width:max(137px, calc(var(--text-control) * 5 +');
  // A sentence of a name is cut like any other.
  expect(head('x'.repeat(60))).toContain('width:max(200px, ');
});

test('an identifier column fits its longest value, up to twenty characters', () => {
  const width = (id: string) => renderToStaticMarkup(<DataTable result={{ columns: ['id', 'name'], rows: [[7, 'أحمد'], [id, 'سارة']], truncated: false }} />);
  expect(width('12345678')).toContain('width:max(80px, calc(var(--text-control) * 4.48 +');
  expect(width('3f2504e0-4f89-11d3-9a0c-0305e82c3301')).toContain('width:max(80px, calc(var(--text-control) * 11.2 +');
});

test('a table that starts at zero height draws its rows once it grows', () => {
  let resized: () => void = () => undefined;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {
        return undefined;
      }
      disconnect() {
        return undefined;
      }
    },
  );
  // A table in a hidden tab is laid out at zero: the view, its header, and the rows drawn on the first guess.
  const view = { scrollTop: 0, clientHeight: 0 };
  const head = { offsetHeight: 0 };
  let firstRow: { offsetHeight: number } | null = { offsetHeight: 0 };
  let viewport: Viewport | null = null;
  const stop = watchSize({} as Element, () => {
    viewport = measureView(view, head, firstRow);
  });
  const drawn = () => (viewport === null ? -1 : rowWindow(viewport, 12, 10).last);
  expect(drawn()).toBe(0);

  // The tab opens: the view takes its height, and no row is drawn yet to measure.
  view.clientHeight = 382;
  head.offsetHeight = 36;
  firstRow = null;
  resized();
  expect(drawn()).toBe(12);

  stop();
  vi.unstubAllGlobals();
});

describe('columnHeader draws the header content; the stored name stays on title, aria-sort and the sort call', () => {
  const result = { columns: ['total', 'note'], rows: [['1500.50', 'Tabuk']], truncated: false };
  const header = (name: string) => <em data-header={name}>{name} shown</em>;

  test('a plain header shows the drawn content under the stored name as its title', () => {
    const html = renderToStaticMarkup(<DataTable result={result} columnHeader={header} />);
    expect(html).toContain('<th scope="col" title="total"');
    expect(html).toContain('<em data-header="total">total shown</em>');
    expect(html).toContain('<em data-header="note">note shown</em>');
  });

  test('a sortable header keeps aria-sort on the stored name', () => {
    const html = renderToStaticMarkup(
      <DataTable result={result} sort={{ column: 'note', dir: 'asc' }} onSort={() => undefined} columnHeader={header} />,
    );
    expect(html).toMatch(/title="note" aria-sort="ascending"[^>]*>.*<em data-header="note">/);
    expect(html).toMatch(/title="total" aria-sort="none"[^>]*>.*<em data-header="total">/);
  });

  test('the header of a table with no rows is drawn too', () => {
    const html = renderToStaticMarkup(<DataTable result={noRows} columnHeader={header} />);
    expect(html).toContain('<em data-header="note">note shown</em>');
  });

  test('without the prop the header is the stored name', () => {
    const html = renderToStaticMarkup(<DataTable result={result} />);
    expect(html).not.toContain('<em');
    expect(html).toContain('>total</th>');
  });
});

test('table settings change text, order and widths while keeping the raw result', () => {
  const result = { columns: ['id', 'status', 'note'], rows: [[12345, 'active', 'internal']], truncated: false };
  const html = renderToStaticMarkup(<DataTable result={result} columns={[
    { name: 'status', hidden: false, label: 'State', values: { active: 'Enabled' }, width: 130 },
    { name: 'note', hidden: true },
  ]} />);
  expect(html).toContain('width:130px');
  expect(html.indexOf('State')).toBeLessThan(html.indexOf('title="id"'));
  expect(html).toContain('Enabled');
  expect(html).not.toContain('internal');
  expect(result.rows[0]?.[1]).toBe('active');
});

test('an identifier column stands at the start, as names do, and a number column at the right', () => {
  const result = { columns: ['رقم الطلب', 'total'], rows: [[1001, 25]], truncated: false };
  const cells = [...renderToStaticMarkup(<DataTable result={result} />).matchAll(/<td class="([^"]*)"/g)].map(([, cls = '']) => cls.split(' '));
  expect(cells[0]).toContain('text-start');
  expect(cells[1]).toEqual(expect.arrayContaining(['text-end', 'rtl:text-start']));
});

test('a reader’s card writes dates in words, and a builder’s table as stored', () => {
  const result = { columns: ['day'], rows: [['2026-12-20']], truncated: false };
  expect(renderToStaticMarkup(<DataTable result={result} variant="card" />)).toContain('20 ديسمبر 2026');
  expect(renderToStaticMarkup(<DataTable result={result} />)).toContain('2026-12-20');
});

test('a reader’s column of months is written without a day, with the stored date on it', () => {
  const result = { columns: ['month', 'day'], rows: [['2025-01-01', '2025-01-01'], [null, null], ['2025-02-01', '2025-02-03']], truncated: false };
  const html = renderToStaticMarkup(<DataTable result={result} variant="card" />);
  expect(html).toContain('<span title="2025-01-01">يناير 2025</span>');
  expect(html).toContain('>1 يناير 2025<');
  expect(html).toContain('>3 فبراير 2025<');
});

test('an amount is written to the halala, with the exact one on it, and any other number with every digit', () => {
  const result = { columns: ['average', 'rate'], rows: [['284.374718', '24.713552']], truncated: false };
  const html = renderToStaticMarkup(<DataTable result={result} money={['average']} />);
  expect(html).toMatch(/title="284\.374718"[^>]*>.*284\.37</);
  expect(html).toContain('>24.713552<');
  expect(renderToStaticMarkup(<DataTable result={{ ...result, rows: [['0.0375', '1']] }} money={['average']} />)).toContain('0.0375');
});

test('in an answer a column of short words takes less than an equal share, and one of names enough to read them', () => {
  const result = { columns: ['city', 'total', 'note'], rows: [['Riyadh', '1234567.50', 'a note much longer than its column']], truncated: false };
  const widths = (html: string) => [...html.matchAll(/<th [^>]*style="width:calc\(var\(--spacing\) \* (\d+)/g)].map(([, units]) => Number(units));
  const [city = 0, total = 0, note = 0] = widths(renderToStaticMarkup(<DataTable result={result} variant="card" money={['total']} />));
  expect(city).toBeLessThan(total);
  expect(total).toBeLessThanOrEqual(note);
  // Longer text is cut past three names' width.
  expect(note).toBe(48);
  expect(widths(renderToStaticMarkup(<DataTable result={result} />))).toEqual([40, 40, 40]);
});

test('a column shares what the view leaves in its own unit, because a fixed table ignores a width that mixes in percent', () => {
  const html = renderToStaticMarkup(<DataTable result={{ columns: ['city', 'total'], rows: [['Riyadh', 1]], truncated: false }} />);
  const widths = [...html.matchAll(/<th [^>]*style="width:([^"]*)"/g)].map(([, width]) => width);
  expect(widths).toHaveLength(2);
  for (const width of widths) {
    expect(width).toContain('100cqw');
    expect(width).not.toContain('%');
  }
  expect(html).toContain('@container');
});
