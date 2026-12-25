import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { DataTable } from '../../components/DataTable';
import { t } from '../../i18n';
import type { CardDraft } from './useCardDraft';
import { availableColumns, TableDisplay, valueOptions } from './TableDisplay';
import { visualFor } from './typeConfig';

const result = { columns: ['id', 'status'], rows: [[10000, 'active'], [10001, null]], truncated: false };
const status = { name: 'status', label: 'State', hidden: false, values: { pending: 'Pending' } };

test('a value not in the current sample stays editable and columns keep their order', () => {
  expect(availableColumns(result, [status])).toEqual([status, { name: 'id', hidden: false }]);
  expect(valueOptions(result, status)).toEqual(['pending', 'active']);
  expect(visualFor('table', { x: null, y: [], money: [], table_columns: [status] }).table_columns).toEqual([status]);
});

test('a new projection cannot leave every column hidden', () => {
  const columns = availableColumns({ ...result, columns: ['status'] }, [{ ...status, hidden: true }]);
  expect(columns[0]?.hidden).toBe(false);
});

test('the labelled header opens column editing separately from the resize handle even for id', () => {
  const draft = {
    preview: { result }, builder: { schema: {} }, form: { visual_config: { table_columns: [status] } },
  } as unknown as CardDraft;
  const html = renderToStaticMarkup(
    <TableDisplay draft={draft} answer={{ form: draft.form, preview: draft.preview, old: false }}>{() => <DataTable result={result} columns={[status]} />}</TableDisplay>,
  );
  const buttons = html.match(/<button[^>]*aria-expanded="false".*?<\/button>/g) ?? [];
  expect(buttons).toHaveLength(2);
  expect(buttons[0]).toContain('State');
  expect(buttons[1]).toContain('>id</bdi>');
  for (const header of buttons) {
    expect(header).toContain(t('builder.column_edit'));
    expect(header).toContain('<svg');
    expect(header).not.toContain('role="separator"');
  }
  expect(html.match(/role="separator"/g)).toHaveLength(2);
});
