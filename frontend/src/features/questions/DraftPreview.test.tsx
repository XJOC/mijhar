import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import * as client from '../../api/client';
import type { WorkspaceDatabase, WorkspaceFolder } from '../../api/types';
import { t } from '../../i18n';
import { importDraft, previewDraft, type DraftBody } from './draftApi';
import { DraftPreview } from './DraftPreview';
import { DraftReview } from './DraftReview';

function render(node: ReactNode) {
  return renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);
}

const database: WorkspaceDatabase = { id: 6, name: 'Sales', kind: 'sqlite', is_active: true };
const folder: WorkspaceFolder = { id: 4, name: 'Store', path_only: false, can_build: true, dashboards: [], folders: [] };
const question = {
  folder_id: 4, project_id: 6, chart_type: 'kpi' as const, builder: null, rows_sql: null, filters: [],
  visual_config: { x: null, y: [], money: [] },
};
const place = { dashboard_ref: 'orders', tab_id: null, height: 2 };
const draft: DraftBody = {
  engine: 'sqlite', grid: 24, version: 1,
  dashboard: { ref: 'orders', folder_id: 4, title: 'Order overview', description: 'Monthly orders', filters: [] },
  questions: [
    { ...question, ref: 'subtotal', title: 'Order subtotal', sql_query: 'SELECT 2 < 3' },
    { ...question, ref: 'total', title: 'Order count', sql_query: 'SELECT 1' },
  ],
  placements: [
    { ...place, question_ref: 'subtotal', position: 7, width: 18 },
    { ...place, question_ref: 'total', position: 0, width: 6 },
  ],
};
const preview = { fingerprint: 'approval', folder_name: 'Store', project_name: 'Sales' };

describe('draft import', () => {
  it('offers file and paste input, requiring a draft and an explicit destination', () => {
    const html = render(<DraftPreview folders={[[folder]]} databases={[database]} onClose={vi.fn()} />);
    expect(html).toContain('type="file"');
    expect(html).toContain('<textarea');
    expect(html).toContain(database.name);
    expect(html).toContain(folder.name);
    expect(html).toContain(t('draft.destination'));
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
    expect(html).not.toContain(t('draft.approve'));
  });

  it('shows server destination, audience and SQL in placement order before allowing approval', () => {
    const html = render(<DraftReview preview={{ ...preview, draft }} onClose={vi.fn()} onBack={vi.fn()} />);
    expect(html).toContain(preview.folder_name);
    expect(html).toContain(preview.project_name);
    expect(html).toContain(t('draft.visibility'));
    expect(html).toContain(t('draft.open_all'));
    expect(html.match(/<details/g)).toHaveLength(2);
    expect(html.indexOf('Order count')).toBeLessThan(html.indexOf('Order subtotal'));
    expect(html).toContain('SELECT 2 &lt; 3');
    expect(html).toContain(t('draft.chart'));
    expect(html).toContain('&quot;money&quot;: []');
    expect(html).toContain('col-span-18');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
    expect(html).toContain(t('draft.back'));
  });

  it('previews without saving and sends the exact reviewed body and fingerprint when approved', async () => {
    const saved = { dashboard_id: 8, question_ids: [19, 20] };
    const post = vi.spyOn(client, 'apiPost').mockResolvedValueOnce(preview).mockResolvedValueOnce(saved);
    try {
      const reviewed = await previewDraft(draft);
      expect(post).toHaveBeenCalledExactlyOnceWith('/admin/drafts/preview', draft);
      expect(await importDraft(reviewed)).toEqual(saved);
      expect(post).toHaveBeenNthCalledWith(2, '/admin/drafts/import/approval', draft);
      expect(post.mock.calls[0]?.[1]).toBe(post.mock.calls[1]?.[1]);
    } finally {
      post.mockRestore();
    }
  });
});
