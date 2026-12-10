import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { DashboardView } from '../../api/types';
import { t } from '../../i18n';
import { DescriptionSection, descriptionUpdate } from './DescriptionSection';

const board: DashboardView = {
  id: 3,
  folder_id: 1,
  title: 'Sales',
  description: 'أرقام الأسبوع',
  filters: [{ name: 'region', label: 'Region', kind: 'text', multiple: false, allowed_values: [] }],
  tabs: [],
  widgets: [],
  can_build: true,
  lock: null,
  delete_lock: null,
  filters_locked: false,
};

function render(view: DashboardView): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DescriptionSection dashboard={view} />
    </QueryClientProvider>,
  );
}

test('shows the saved description in a labelled field, with the save button off until it changes', () => {
  const html = render(board);
  expect(html).toContain(t('dashboards.description'));
  expect(html).toContain('<textarea');
  expect(html).toContain('أرقام الأسبوع');
  expect(html).toContain(t('editor.description_save'));
  expect(html).not.toContain(t('editor.note_dirty'));
});

test('an empty description still shows the field, with its hint', () => {
  const html = render({ ...board, description: '' });
  expect(html).toContain('<textarea');
  expect(html).toContain(t('editor.description_hint'));
});

test('the save sends the title, folder and filters as they are, with the trimmed description', () => {
  expect(descriptionUpdate(board, '  شهري  ')).toEqual({
    folder_id: 1,
    title: 'Sales',
    description: 'شهري',
    filters: board.filters,
  });
});
