import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { TableEditing } from './ColumnResize';
import { SortedTable } from './SortedTable';

const result = { columns: ['city', 'total'], rows: [['ب', 1], ['أ', 2]], truncated: false };

test("a reader's headers are buttons, over the rows in the query's order", () => {
  const html = renderToStaticMarkup(<SortedTable result={result} variant="card" />);
  expect(html.match(/<th [^>]*aria-sort="none"[^>]*><button type="button"/g)).toHaveLength(2);
  expect(html.indexOf('ب')).toBeLessThan(html.indexOf('أ'));
});

test("in the editor a header is the editor's own, with no button around it", () => {
  const editing = { resize: () => undefined, header: (name: string) => <button type="button">{name}</button>, original: false };
  const html = renderToStaticMarkup(
    <TableEditing.Provider value={editing}>
      <SortedTable result={result} variant="card" />
    </TableEditing.Provider>,
  );
  expect(html).not.toContain('aria-sort');
  expect(html).not.toMatch(/<button[^>]*>(?:(?!<\/button>).)*<button/);
  expect(html.match(/<button/g)).toHaveLength(2);
});
