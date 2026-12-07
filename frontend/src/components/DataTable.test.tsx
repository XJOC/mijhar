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
