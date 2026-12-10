import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { ApiError } from '../../api/client';
import { TRASH_KEY, type TrashItem, type TrashList } from '../../api/trash';
import type { WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { TrashPage } from './TrashPage';

const tree: WorkspaceTree = {
  projects: [{ id: 2, name: 'المبيعات', path_only: false, can_build: true, question_count: 0, folders: [], dashboards: [] }],
  databases: [],
};

function item(patch: Partial<TrashItem> = {}): TrashItem {
  return { kind: 'dashboard', id: 4, folder_id: 2, title: 'متابعة الطلبات', trashed_at: '2026-12-09 10:00:00', delete_lock: null, ...patch };
}

function render(state: TrashList | ApiError | null): string {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false, staleTime: Infinity } } });
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  if (state instanceof ApiError) {
    client.getQueryCache().build(client, { queryKey: TRASH_KEY }).setState({ status: 'error', error: state });
  } else if (state !== null) {
    client.setQueryData(TRASH_KEY, state);
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TrashPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? [];

describe('the trash page', () => {
  it('shows a skeleton while it loads', () => {
    expect(render(null)).toContain('aria-busy="true"');
  });

  it('says it is empty', () => {
    expect(render({ items: [], truncated: false })).toContain(t('trash.empty'));
  });

  it('gives the error with a retry', () => {
    const html = render(new ApiError(500, 'internal'));
    expect(html).toContain('role="alert"');
    expect(html).toContain(t('action.retry'));
  });

  it('names each item, its kind and folder, and never links its title', () => {
    const html = render({ items: [item(), item({ kind: 'question', title: 'مبيعات المدن' })], truncated: false });
    expect(html).toContain('متابعة الطلبات');
    expect(html).toContain(t('trash.kind_dashboard'));
    expect(html).toContain(t('trash.kind_question'));
    expect(html).toContain('المبيعات');
    expect(html).not.toContain('href="/dashboards');
    expect(html).not.toContain('href="/questions');
    expect(buttons(html).filter((button) => button.includes('disabled=""'))).toHaveLength(0);
    expect(html).not.toContain(t('trash.truncated'));
  });

  it('turns both actions off on a locked item and says why', () => {
    const html = render({ items: [item({ delete_lock: 'alerts' })], truncated: false });
    expect(buttons(html).filter((button) => button.includes('disabled=""'))).toHaveLength(2);
    expect(html).toContain(t('lock.delete.alerts'));
  });

  it('says when only the newest are shown', () => {
    expect(render({ items: [item()], truncated: true })).toContain(t('trash.truncated'));
  });
});
