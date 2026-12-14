import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { Me, WorkspaceDatabase, WorkspaceFolder, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { NewButton } from './NewButton';

const DB: WorkspaceDatabase = { id: 1, name: 'Shop', kind: 'mysql', is_active: true };

const folder = (id: number, name: string, can_build: boolean): WorkspaceFolder => ({
  id,
  name,
  path_only: false,
  can_build,
  folders: [],
  dashboards: [],
});

function render(role: Me['role'], projects: WorkspaceFolder[], databases: WorkspaceDatabase[]): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, email: 'a@example.com', name: '', role } satisfies Me);
  client.setQueryData(WORKSPACE_TREE_KEY, { projects, databases } satisfies WorkspaceTree);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/']}>
        <NewButton />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('NewButton', () => {
  it('shows "استعلام SQL" beside "سؤال" for an admin and for a builder who uses a database', () => {
    for (const html of [render('admin', [folder(2, 'المبيعات', false)], [DB]), render('viewer', [folder(2, 'المبيعات', true)], [DB])]) {
      expect(html).toContain(t('question.new'));
      expect(html).toContain(t('new.sql'));
      expect(html).toContain(t('draft.title'));
      expect(html).toContain(t('browse.new_folder'));
      expect(html).toContain(t('new.in_project').replace('{name}', 'المبيعات'));
    }
  });

  it('hides both "سؤال" and "استعلام SQL" when the person uses no database', () => {
    const builderNoDb = render('viewer', [folder(2, 'المبيعات', true)], []);
    expect(builderNoDb).toContain(t('browse.new_dashboard'));
    expect(builderNoDb).not.toContain(t('question.new'));
    expect(builderNoDb).not.toContain(t('new.sql'));
    expect(builderNoDb).not.toContain(t('draft.title'));

    const adminNoDb = render('admin', [folder(2, 'المبيعات', true)], []);
    expect(adminNoDb).not.toContain(t('question.new'));
    expect(adminNoDb).not.toContain(t('new.sql'));
    expect(adminNoDb).not.toContain(t('draft.title'));
  });

  it('shows nothing to a viewer who builds nowhere even when they use a database', () => {
    expect(render('viewer', [folder(2, 'المبيعات', false)], [DB])).toBe('');
  });

  it('offers the first project by the same name as the dialog', () => {
    const html = render('admin', [], []);
    expect(html).toContain(t('browse.new_project'));
    expect(html).not.toContain(t('browse.new_folder'));
  });

  it('hides draft import when no database is active', () => {
    const html = render('admin', [folder(2, 'Store', true)], [{ ...DB, is_active: false }]);
    expect(html).not.toContain(t('draft.title'));
  });

  it('disables "استعلام SQL" when an admin has no project yet', () => {
    const html = render('admin', [], [DB]);
    const item = html.match(new RegExp(`<button[^>]*>${'.*?'}${t('new.sql')}`))?.[0];
    expect(item).toContain('aria-disabled="true"');
  });
});
