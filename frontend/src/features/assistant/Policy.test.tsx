import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import type { SchemaTable, WrittenRole } from '../../api/types';
import { t } from '../../i18n';
import { DATABASES, INDEX } from '../admin/roles/testTree';
import { Fields } from './Fields';
import { AssistantPolicy } from './Policy';
import type { Mapping } from './api';

const table: SchemaTable = {
  name: 'sales',
  columns: ['private_total', 'sold_at', 'city', 'region', 'code'].map(name => ({ name, type: 'decimal', primary_key: false })),
  approx_rows: null, relations: [],
};
const total: Mapping = { column: 'private_total', operation: 'sum', label: 'Revenue' };

function form(fields: Mapping[]) {
  return renderToStaticMarkup(<Fields table={table} fields={fields} onChange={vi.fn()} />);
}

it('opens sharing from the chosen role without a second role selector or an initial policy request', () => {
  const role: WrittenRole = { id: 2, name: 'Finance', is_admin: false, users: 0, databases: [], folders: [] };
  const data = { roles: [role], index: INDEX, databases: DATABASES, users: [] };
  const html = renderToStaticMarkup(<AssistantPolicy data={data} role={role} />);
  expect(html).toContain(`${t('assistant.policy')} · Finance`);
  expect(html).toContain('aria-haspopup="dialog"');
  expect(html).not.toContain('<select');
});

it('starts with a searchable list and no selected operation or physical name as a shared label', () => {
  const html = form([]);
  expect(html).toContain(t('builder.search_column'));
  expect(html).toContain('private_total');
  expect(html).not.toContain('<select');
  expect(html).not.toContain('value="private_total"');
  const selected = form([total]);
  expect(selected).toContain('value="Revenue"');
  expect(selected).not.toContain('value="private_total"');
});

it('identifies a missing column, a repeated name and an absent metric at the point of choice', () => {
  expect(form([{ ...total, column: 'retired' }])).toContain(t('assistant.missing_column'));
  expect(form([total, { ...total, label: 'revenue' }])).toContain(t('assistant.duplicate'));
  expect(form([{ ...total, column: 'sold_at', operation: 'month' }])).toContain(t('assistant.metric_needed'));
  expect(form([total])).not.toContain(t('assistant.metric_needed'));
});

it('shows the full operation outside the native option and keeps the selected value editable', () => {
  const html = form([{ ...total, operation: 'count' }]);
  expect(html.split('<select')[0]).toContain(t('assistant.count'));
  expect(html).toContain(`${t('assistant.operation')} · private_total`);
  expect(html).toContain('value="count" selected=""');
});

it('removes the add action at the limit but keeps the selected names editable', () => {
  const html = form(Array.from({ length: 24 }, (_, i) => ({ ...total, label: 'Measure ' + String(i) })));
  expect(html).not.toContain(t('assistant.add'));
  expect(html.match(/<select/g)).toHaveLength(24);
  expect(html).toContain('value="Measure 23"');
});
