import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../i18n';
import { DataTable } from './DataTable';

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
  expect(cells[1]?.[1]).toContain('text-end');
});
