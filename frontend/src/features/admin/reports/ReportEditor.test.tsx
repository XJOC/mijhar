import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { DashboardView, FilterValues, Me } from '../../../api/types';
import { peekQueryKey } from '../../dashboards/useDashboard';
import { ReportEditor } from './ReportEditor';
import { blankDraft } from './reportDraft';

const VIEW = { id: 11, folder_id: 5, title: 'd', description: '', tabs: [], widgets: [], filters: [{ name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] }] } as unknown as DashboardView;

/** The editor as it opens on a saved report that holds `filters`. */
function open(filters: FilterValues): string {
  const client = new QueryClient();
  client.setQueryData(peekQueryKey(VIEW.id), VIEW);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ReportEditor editingId={1} initial={{ ...blankDraft(9, VIEW.id), filters }} fixedDashboard saved={null} places={[]} users={[]} offset="+03:00" me={{ id: 9, email: 'a@x' } as Me} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('a filter the dashboard lost is named, so that saving without it is a choice', () => {
  expect(open({ city: ['جدة'], country: ['SA'] })).toContain('«<bdi class="font-medium text-ink">country</bdi>»');
});

test('a report whose filters the dashboard all has says nothing of the kind', () => {
  expect(open({ city: ['جدة'] })).not.toContain('<bdi class="font-medium text-ink">');
});
