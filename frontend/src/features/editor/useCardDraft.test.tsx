import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { emptyDef, withTable } from '../builder/defOps';
import { useCardDraft, type DraftHost } from './useCardDraft';
import type { SavedContent } from './widgetInput';

// The SQL an older generator, an import or a seed stored: the same question, written differently.
const SAVED: SavedContent = {
  title: 'Orders',
  chart_type: 'table',
  sql_query: 'select * from orders',
  visual_config: { x: null, y: [], money: [] },
  rows_sql: null,
  width: 12,
  height: 2,
  project_id: 1,
  builder: withTable(emptyDef(), 'orders'),
};

function Probe({ access }: { access: 'admin' | 'uses' }) {
  const host: DraftHost = { saved: SAVED, filters: [], backTo: '/', runPath: null, save: { run: () => undefined, pending: false, error: null } };
  const draft = useCardDraft(host, 1, { builder: false, table: null, needsDashboard: false }, access);
  return `${String(draft.dirty)} ${draft.status.note}`;
}

test('a saved question nobody touched opens as saved, whatever wrote its SQL', () => {
  for (const access of ['admin', 'uses'] as const) {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <Probe access={access} />
      </QueryClientProvider>,
    );
    expect(html.startsWith('false ')).toBe(true);
    expect(html).not.toContain('editor.note_dirty');
  }
});
