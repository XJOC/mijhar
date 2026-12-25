import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import type { SchemaTable, WrittenRole } from '../../api/types';
import { t } from '../../i18n';
import { DATABASES, INDEX } from '../admin/roles/testTree';
import { Fields } from './Fields';
import { schemaQueryKey } from '../explorer/schema';
import { AssistantPolicy, PolicyEditor } from './Policy';
import type { Mapping, Policy } from './api';

const table: SchemaTable = {
  name: 'sales',
  columns: ['private_total', 'sold_at', 'city', 'region', 'code'].map(name => ({ name, type: 'decimal', primary_key: false })),
  approx_rows: null, relations: [],
};
const total: Mapping = { column: 'private_total', operation: 'sum', label: 'Revenue' };
const saved: Policy = { project_id: 1, folder_id: 3, table: 'sales', fields: [total] };
const finance: WrittenRole = {
  id: 2, name: 'Finance', is_admin: false, users: 0,
  databases: [{ project_id: 1 }], folders: [{ folder_id: 3, can_build: true }],
};

function editor(role: WrittenRole, initial: Policy | null) {
  const client = new QueryClient();
  for (const db of DATABASES) client.setQueryData(schemaQueryKey(db.id), { tables: [table] });
  const data = { roles: [role], index: INDEX, databases: DATABASES, users: [] };
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <PolicyEditor data={data} role={role} initial={initial} close={vi.fn()} />
    </QueryClientProvider>,
  );
}

function form(fields: Mapping[]) {
  return renderToStaticMarkup(<Fields table={table} fields={fields} onChange={vi.fn()} />);
}

it('opens sharing from the chosen role without a second role selector or an initial policy request', () => {
  const role: WrittenRole = { id: 2, name: 'Finance', is_admin: false, users: 0, databases: [], folders: [] };
  const data = { roles: [role], index: INDEX, databases: DATABASES, users: [] };
  const html = renderToStaticMarkup(<AssistantPolicy data={data} role={role} />);
  expect(html).toContain(`>${t('assistant.set_policy')}</button>`);
  expect(html).toContain('aria-haspopup="dialog"');
  expect(html).not.toContain('<select');
});

it('prefills only sole eligible choices, without a field or consent', () => {
  const html = editor({ ...finance, databases: [{ project_id: 1 }, { project_id: 2, builder_only: true }] }, null);
  for (const name of ['Production', 'Marketing', 'sales']) expect(html).toContain(name);
  for (const token of ['<select', 'Archive', 'type="checkbox"', 'maxlength="48"']) expect(html).not.toContain(token);
  const multiple = editor({ ...finance, is_admin: true }, null);
  expect(multiple.match(/value="0" selected/g)).toHaveLength(2);
  expect(multiple).not.toContain('private_total');
});

it('distinguishes missing grants from saved choices lost while alternatives remain', () => {
  const none = editor({ ...finance, databases: [{ project_id: 1, builder_only: true }], folders: [] }, null);
  expect(none).toContain(t('assistant.no_sql'));
  expect(none).toContain(t('assistant.no_build'));
  const others = { databases: [{ project_id: 2 }], folders: [{ folder_id: 21, can_build: true }] };
  for (const [sql, build] of [[true, false], [false, true], [true, true]]) {
    const html = editor({ ...finance, databases: sql ? others.databases : finance.databases,
      folders: build ? others.folders : finance.folders }, saved);
    expect(html.includes(t('assistant.lost_sql'))).toBe(sql);
    expect(html.includes(t('assistant.lost_build'))).toBe(build);
    expect(html.match(/value="0" selected/g)).toHaveLength(Number(sql) + Number(build));
    expect(html).not.toContain('type="checkbox"');
    expect(html).toContain(t('assistant.disable'));
  }
});

it('keeps an unavailable table unselected until the replacement is chosen', () => {
  const html = editor(finance, { ...saved, table: 'retired' });
  expect(html).toContain(t('assistant.missing_table'));
  expect(html).not.toContain('value="Revenue"');
  expect(html).not.toContain('type="checkbox"');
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
