import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { Me, WorkspaceDatabase, WorkspaceFolder, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { newSources } from './newChoices';
import { focusNewMenu, NewButton } from './NewButton';

const DB: WorkspaceDatabase = { id: 1, name: 'Shop', kind: 'mysql', is_active: true };

const folder = (id: number, name: string, can_build: boolean): WorkspaceFolder => ({
  id,
  name,
  path_only: false,
  can_build,
  folders: [],
  dashboards: [],
});

function render(role: Me['role'], projects: WorkspaceFolder[], databases: WorkspaceDatabase[], path = '/'): string {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, email: 'a@example.com', name: '', role } satisfies Me);
  client.setQueryData(WORKSPACE_TREE_KEY, { projects, databases } satisfies WorkspaceTree);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <NewButton />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('NewButton field scopes', () => {
  const selected: WorkspaceDatabase = { ...DB, builder_only: true, field_scope: 'selected' };
  const full: WorkspaceDatabase = { ...DB, id: 7, builder_only: false, field_scope: 'all' };
  const projects = [folder(2, 'Store', true)];

  it('keeps folder creation but hides question actions for browse-only access', () => {
    const html = render('viewer', projects, [selected], '/data/1/orders');
    expect(html).toContain(t('browse.new_folder'));
    expect(html).not.toContain(t('question.new'));
    expect(html).not.toContain(t('new.sql'));
    expect(html).not.toContain(t('draft.title'));
  });

  it('keeps a general question without carrying the restricted table to another database', () => {
    const databases = [selected, full];
    const html = render('viewer', projects, databases, '/data/1/orders');
    expect(html).toContain(t('question.new'));
    expect(html).not.toContain(t('new.sql'));
    const sources = newSources(databases, 1, 'orders');
    expect(sources.source).toBeUndefined();
    expect(sources.sqlDatabases).toEqual([full]);
    expect(render('viewer', projects, databases)).toContain(t('new.sql'));
  });

  it('preserves the exact active source and table for an allowed question', () => {
    const databases = [selected, full];
    expect(newSources(databases, 7, 'orders').source).toEqual({ databaseId: 7, table: 'orders' });
    expect(render('viewer', projects, databases, '/data/7/orders')).toContain(t('new.sql'));
    expect(newSources(databases, 99, 'orders').source).toBeUndefined();
  });
});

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

describe('NewButton popover', () => {
  it('keeps long menus scrollable within the viewport without shrinking the targets', () => {
    const html = render('viewer', [folder(2, 'Store'.repeat(12), true)], [DB]);
    const panel = html.match(/<div[^>]*popover="auto"[^>]*>/)?.[0];
    expect(panel).toContain('max-h-[calc(100dvh-16px)]');
    expect(panel).toContain('overflow-y-auto');
    expect(panel).toContain('overscroll-contain');
    expect(html).toContain('wrap-anywhere');
    expect(html).toContain('max-phone:size-11');
    const rows = html.match(/<button[^>]*role="menuitem"[^>]*>/g) ?? [];
    expect(rows).toHaveLength(6);
    for (const row of rows) expect(row).toContain('max-phone:min-h-12');
  });

  it('returns to the first row before focusing it when reopened after scrolling', () => {
    const focusedAt: number[] = [];
    const panel = {
      scrollTop: 120,
      querySelector(selector: string) {
        expect(selector).toBe('[role="menuitem"]');
        return { focus: (options?: FocusOptions) => {
          expect(options?.preventScroll).toBe(true);
          focusedAt.push(panel.scrollTop);
        } };
      },
    };
    focusNewMenu(panel);
    expect(focusedAt).toEqual([0]);
  });
});
