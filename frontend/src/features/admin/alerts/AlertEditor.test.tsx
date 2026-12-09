import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { DashboardView, FilterValues, Me, VisualConfig } from '../../../api/types';
import { blankDraft } from './alertDraft';
import { AlertEditor } from './AlertEditor';
import type { CardPlace } from './cardIndex';

const VIEW = { id: 11, folder_id: 5, title: 'd', description: '', tabs: [], widgets: [], filters: [{ name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] }] } as unknown as DashboardView;

const PLACE: CardPlace = {
  card: { id: 41, dashboard_id: 11, project_id: 1, title: 'c', chart_type: 'kpi', visual_config: {} as VisualConfig },
  view: VIEW,
  project: { id: 1, name: 'p', slug: 'p', can_browse_tables: true, folders: [] },
  folder: { id: 5, name: 'f', dashboards: [] },
  dashboard: { id: 11, title: 'd', card_count: 1, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] },
};

/** The editor as it opens on a saved alert that holds `filters`. */
function open(filters: FilterValues): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AlertEditor
          initial={{ ...blankDraft(9), name: 'a', limit: '5', filters }}
          initialCardId={PLACE.card.id}
          editingId={1}
          fixedCard
          dashboards={[PLACE]}
          index={new Map([[PLACE.card.id, PLACE]])}
          views={new Map([[VIEW.id, VIEW]])}
          users={[]}
          me={{ id: 9, email: 'a@x' } as Me}
          offset="+03:00"
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('a filter the dashboard lost is named, so that saving without it is a choice', () => {
  expect(open({ city: ['جدة'], country: ['SA'] })).toContain('«<bdi class="font-medium text-ink">country</bdi>»');
});

test('an alert whose filters the dashboard all has says nothing of the kind', () => {
  expect(open({ city: ['جدة'], country: [] })).not.toContain('<bdi class="font-medium text-ink">');
});
