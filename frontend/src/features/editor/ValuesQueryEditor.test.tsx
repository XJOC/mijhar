import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Project, WorkspaceTree } from '../../api/types';
import { adminKeys } from '../admin/adminQueries';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { EMPTY_FILTER, type FilterDraft } from './filterInput';
import type { Preview } from './usePreview';
import { ValuesSourceGroup } from './ValuesSource';
import { ValuesQueryEditor } from './ValuesQueryEditor';

const SHOP: Project = {
  id: 3,
  name: 'المتجر',
  slug: 'shop',
  kind: 'mysql',
  env_url_key: 'SHOP_DB_URL',
  connection: null,
  db_name: 'shop',
  max_connections: 3,
  max_rows: 5000,
  max_bytes: 8388608,
  query_timeout_ms: 10000,
  is_active: true,
};

const IDLE: Preview = { run: () => undefined, runAsync: () => Promise.resolve(true), runSaved: () => undefined, reset: () => undefined, pending: false, error: null, result: null, files: null, lastGood: null, ranSql: null };

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const USED: WorkspaceTree = { projects: [], databases: [{ id: 3, name: 'المتجر', kind: 'mysql', is_active: true }] };

function renderEditor(draft: FilterDraft, error?: 'filters.values_sql_required', role: 'admin' | 'viewer' = 'admin'): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, email: 'a@x.com', name: '', role });
  client.setQueryData(adminKeys.projects, [SHOP, { ...SHOP, id: 4, name: 'التسويق' }]);
  client.setQueryData(WORKSPACE_TREE_KEY, USED);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <ValuesQueryEditor draft={draft} onChange={() => undefined} error={error} preview={IDLE} previewPrimary />
    </QueryClientProvider>,
  );
}

const QUERY_DRAFT: FilterDraft = { ...EMPTY_FILTER, name: 'city', source: 'query', queryProjectId: 3, querySql: 'SELECT id, name FROM cities' };

describe('the values query editor', () => {
  it('lists the projects, with the filter project chosen', () => {
    const html = renderEditor(QUERY_DRAFT);
    expect(text(html)).toContain('المتجر');
    expect(text(html)).toContain('التسويق');
    expect(html).toMatch(/<option value="3" selected/);
  });

  it('offers someone who is not the admin the databases their role uses, and no other', () => {
    const shown = text(renderEditor(QUERY_DRAFT, undefined, 'viewer'));
    expect(shown).toContain('المتجر');
    expect(shown).not.toContain('التسويق');
  });

  it('states the column rule and that dashboard filters are not allowed, beside the SQL block', () => {
    const shown = text(renderEditor(QUERY_DRAFT));
    expect(shown).toContain('الأول يُرسل إلى البطاقات والثاني يظهر للمشاهد');
    expect(shown).toContain('{{region}}');
  });

  it('offers the preview, and turns it off while there is no SQL', () => {
    expect(renderEditor(QUERY_DRAFT)).not.toMatch(/<button[^>]*\sdisabled=""/);
    const blank = renderEditor({ ...QUERY_DRAFT, querySql: ' ' });
    expect(blank).toMatch(/<button[^>]*\sdisabled=""/);
    expect(text(blank)).toContain('معاينة القيم');
  });

  it('replaces the hint with the failed check before saving', () => {
    const shown = text(renderEditor({ ...QUERY_DRAFT, querySql: '' }, 'filters.values_sql_required'));
    expect(shown).toContain('اكتب استعلام القيم قبل الحفظ');
    expect(shown).not.toContain('{{region}}');
  });
});

describe('the source group', () => {
  function renderGroup(draft: FilterDraft): string {
    return renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <ValuesSourceGroup draft={draft} error={undefined} defaultProjectId={3} onChange={() => undefined} preview={IDLE} previewPrimary={false} queryLocked={false} />
      </QueryClientProvider>,
    );
  }

  it('shows the three sources with the chosen one pressed', () => {
    const html = renderGroup({ ...EMPTY_FILTER, source: 'fixed' });
    for (const label of ['يكتبها المشاهد', 'قائمة ثابتة', 'من استعلام']) {
      expect(text(html)).toContain(label);
    }
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  });

  it('shows the typed list only for a fixed list, and no SQL box for the other sources', () => {
    expect(renderGroup({ ...EMPTY_FILTER, source: 'fixed' })).toContain('<textarea');
    expect(renderGroup({ ...EMPTY_FILTER, source: 'typed' })).not.toContain('<textarea');
    expect(renderGroup({ ...EMPTY_FILTER, source: 'typed' })).not.toContain('cm-editor');
  });
});
