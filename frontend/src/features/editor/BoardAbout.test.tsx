import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import type { DashboardView } from '../../api/types';
import { t } from '../../i18n';
import { aboutUpdate, BoardAbout } from './BoardAbout';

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

test('the name and the description are read as on the board, with one pencil for both and the way back to it', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <BoardAbout dashboard={board} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(html).toMatch(/<h1[^>]*>Sales<\/h1>/);
  expect(html).toContain('أرقام الأسبوع');
  expect(html).toContain(`aria-label="${t('editor.about_edit')}"`);
  expect(html).toContain('href="/dashboards/3"');
  expect(html).not.toMatch(/<(input|textarea|form)\b/);
});

test('the save sends the folder and the filters as they are, with the trimmed words', () => {
  expect(aboutUpdate(board, { title: ' Orders ', description: '  شهري  ' })).toEqual({
    folder_id: 1,
    title: 'Orders',
    description: 'شهري',
    filters: board.filters,
  });
});
