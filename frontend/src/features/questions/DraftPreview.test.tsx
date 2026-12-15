import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import * as client from '../../api/client';
import type { WorkspaceDatabase, WorkspaceFolder } from '../../api/types';
import { t } from '../../i18n';
import { importDraft, previewDraft, type DraftBody } from './draftApi';
import { DraftDestinations } from './DraftDestinations';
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
const draftV2: DraftBody = {
  grid: 24, version: 2, dashboard: draft.dashboard,
  questions: [
    { ...question, ref: 'subtotal', source: 'Orders', engine: 'sqlite', title: 'Order subtotal', sql_query: 'SELECT 2' },
    { ...question, project_id: 7, ref: 'stock', source: 'Warehouse', engine: 'sqlite', title: 'Stock remaining', sql_query: 'SELECT 3' },
    { ...question, ref: 'total', source: 'Orders', engine: 'sqlite', title: 'Order count', sql_query: 'SELECT 1' },
  ],
  placements: [
    { ...place, question_ref: 'stock', tab: 'Inventory', position: 0, width: 24 },
    { ...place, question_ref: 'subtotal', tab: 'ملخص الطلبات', position: 7, width: 18 },
    { ...place, question_ref: 'total', tab: 'ملخص الطلبات', position: 0, width: 6 },
  ],
};
const previewV2 = {
  ...preview,
  sources: [{ source: 'Orders', project_name: 'قاعدة الطلبات' }, { source: 'Warehouse', project_name: 'قاعدة الطلبات' }],
};

describe('draft import', () => {
  it('offers file and paste input, requiring a draft and an explicit destination', () => {
    const html = render(<DraftPreview folders={[[folder]]} databases={[database]} onClose={vi.fn()} />);
    expect(html).toContain('type="file"');
    expect(html).toContain('<textarea');
    expect(html).not.toContain(database.name);
    expect(html).toContain(t('draft.input_hint'));
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
    expect(html).not.toContain(t('draft.approve'));
  });

  it('shows server destination, audience and SQL in placement order before allowing approval', () => {
    const html = render(<DraftReview preview={{ ...preview, draft }} onClose={vi.fn()} onBack={vi.fn()} />);
    expect(html).toContain(preview.folder_name);
    expect(html).toContain('<bdi>Sales</bdi> · <bdi dir="ltr">#6</bdi>');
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

  it.each([1, 2])('previews version %d without saving and imports the exact reviewed body and fingerprint', async (version) => {
    const body = version === 1 ? draft : draftV2;
    const response = version === 1 ? preview : previewV2;
    const saved = { dashboard_id: 8, question_ids: [19, 20] };
    const post = vi.spyOn(client, 'apiPost').mockResolvedValueOnce(response).mockResolvedValueOnce(saved);
    try {
      const reviewed = await previewDraft(body);
      expect(post).toHaveBeenCalledExactlyOnceWith('/admin/drafts/preview', body);
      expect(reviewed).toEqual({ ...response, draft: body });
      expect(await importDraft(reviewed)).toEqual(saved);
      expect(post).toHaveBeenNthCalledWith(2, '/admin/drafts/import/approval', body);
      expect(post.mock.calls[0]?.[1]).toBe(post.mock.calls[1]?.[1]);
    } finally {
      post.mockRestore();
    }
  });
});

describe('draft destinations and tabs', () => {
  it('leaves each choice explicit and only offers unassigned databases with the matching engine and SQL access', () => {
    const sources = [{ name: 'الطلبات', engine: 'sqlite' as const }, { name: 'Warehouse', engine: 'sqlite' as const }];
    const databases = [database, { ...database, id: 7 },
      { ...database, id: 8, name: 'Other engine', kind: 'mysql' as const },
      { ...database, id: 9, name: 'Disabled', is_active: false }, { ...database, id: 10, name: 'Requires builder', builder_only: true }];
    const html = render(<DraftDestinations folders={[[folder]]} databases={databases} sources={sources}
      folderId="" selected={new Map([['الطلبات', database.id]])} busy={false} onFolder={vi.fn()} onDatabase={vi.fn()} />);
    const selects = html.match(/<select[^>]*>.*?<\/select>/g) ?? [];
    expect(selects).toHaveLength(3);
    expect(selects[0]).toContain(folder.name);
    expect(selects[0]).toContain('<option value="" selected="">');
    expect(selects[1]).toContain('<option value="6" selected="">\u2068Sales\u2069 · \u2066#6\u2069</option>');
    expect(selects[1]).toContain('<option value="7">\u2068Sales\u2069 · \u2066#7\u2069</option>');
    expect(selects[2]).toContain('<option value="" selected="">');
    expect(selects[2]).toContain('<option value="7">\u2068Sales\u2069 · \u2066#7\u2069</option>');
    expect(selects[2]).not.toContain('#6');
    expect(html).not.toMatch(/Other engine|Disabled|Requires builder/);
  });

  it('reviews all questions in first-use tab order with positions and reviewed database names per tab', () => {
    const html = render(<DraftReview preview={{ ...previewV2, draft: draftV2 }} onClose={vi.fn()} onBack={vi.fn()} />);
    const tabs = html.match(/<section[^>]*>.*?<\/section>/gs) ?? [];
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toContain('<bdi>ملخص الطلبات</bdi>');
    expect(tabs[0]).toMatch(/Order count.*Order subtotal/s);
    expect(tabs[0]).toMatch(/col-span-6.*col-span-18/);
    expect(tabs[0]?.match(/<bdi>قاعدة الطلبات<\/bdi> · <bdi dir="ltr">#6<\/bdi>/g)).toHaveLength(2);
    expect(tabs[1]).toContain('<bdi>Inventory</bdi>');
    expect(tabs[1]).toContain('Stock remaining');
    expect(tabs[1]).toContain('<bdi>قاعدة الطلبات</bdi> · <bdi dir="ltr">#7</bdi>');
    expect(tabs[1]).toContain('col-span-24');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
  });
});
