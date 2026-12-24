import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { DashboardView, Widget } from '../../api/types';
import { t } from '../../i18n';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { CardList } from './CardList';
import * as row from './WidgetRow';

function card(id: number, position: number): Widget {
  return {
    id, position, dashboard_id: 3, title: `Card ${String(id)}`, chart_type: 'kpi', project_id: 1,
    tab_id: null, body: null, visual_config: { x: null, y: ['net_sales'], money: [], click: 'off' },
    width: 12, height: 1, col: null, row: null,
  };
}

function metric(id: number, position: number): Widget {
  return { ...card(id, position), project_id: null, shared_metric: true };
}

function render(widgets: Widget[], client = new QueryClient()) {
  const dashboard: DashboardView = {
    id: 3, title: 'Sales', folder_id: 1, description: '', widgets, tabs: [], filters: [],
    can_build: true, lock: null, delete_lock: null, filters_locked: false,
  };
  client.setQueryData(WORKSPACE_TREE_KEY, { projects: [], databases: [] });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CardList dashboard={dashboard} admin tab={null} onStatus={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function rows(widgets: Widget[]) {
  return render(widgets).match(/<li\b.*?<\/li>/gs) ?? [];
}

function disabled(row: string | undefined, direction: 'widgets.move_up' | 'widgets.move_down') {
  const button = row?.match(/<button\b[^>]*>/g)?.find((tag) => tag.includes(`aria-label="${t(direction)}"`));
  expect(button).toBeDefined();
  return button?.includes('disabled=""');
}

test('neighbours cannot move across a shared metric, but can still swap with each other', () => {
  const [first, second, , last] = rows([card(1, 0), card(2, 1), metric(3, 2), card(4, 3)]);
  expect(disabled(second, 'widgets.move_down')).toBe(true);
  expect(disabled(last, 'widgets.move_up')).toBe(true);
  expect(disabled(first, 'widgets.move_down')).toBe(false);
  expect(disabled(second, 'widgets.move_up')).toBe(false);
});

test('a distant metric also blocks a move if repeated positions would renumber it', () => {
  const [first, second] = rows([card(1, 0), card(2, 0), card(3, 0), metric(4, 0)]);
  expect(disabled(first, 'widgets.move_down')).toBe(true);
  expect(disabled(second, 'widgets.move_up')).toBe(true);
});

test('existing alert locks still block both neighbours', () => {
  const [first, , last] = rows([card(1, 0), { ...card(2, 1), locked: true }, card(3, 2)]);
  expect(disabled(first, 'widgets.move_down')).toBe(true);
  expect(disabled(last, 'widgets.move_up')).toBe(true);
});

test('a move that renumbers a metric cannot start even a partial save through the row callback', () => {
  const client = new QueryClient();
  const rendered = vi.spyOn(row, 'WidgetRow');
  const write = vi.spyOn(client.getMutationCache(), 'build').mockImplementation(() => {
    throw new Error('a blocked batch must not start a mutation');
  });
  try {
    render([card(1, 0), card(2, 0), metric(3, 0)], client);
    const [first] = rendered.mock.calls;
    if (!first) throw new Error('the first card was not rendered');
    first[0].onMove(1);
    expect(write).not.toHaveBeenCalled();
  } finally {
    rendered.mockRestore();
    write.mockRestore();
  }
});

test('the controls of a card leave its line together before they squeeze its name away', () => {
  const [row] = rows([card(1, 0)]);
  const [name, controls] = row?.split('<div class="flex min-w-0 flex-wrap items-center gap-2">') ?? [];
  expect(name).toMatch(/<span class="flex min-w-0 flex-\[1_1_15rem\][^>]*>.*Card 1/s);
  expect(name).not.toMatch(/<(button|select)\b/);
  for (const word of [t('widgets.width'), t('widgets.height'), t('widgets.move_up'), t('action.delete')]) expect(controls).toContain(word);
});

test('the move warning is limited to the list, leaving separate layout controls available', () => {
  const mixed = [card(1, 0), metric(2, 1)];
  const html = render(mixed);
  expect(html).toContain(t('editorLock.move'));
  expect(html).not.toContain('href="/cards/2/edit');
  expect(html).toContain('href="/cards/1/edit');
  const arranged = render(mixed.map((widget, index) => ({ ...widget, col: index * 12 + 1, row: 1 })));
  expect(arranged).toContain('href="/dashboards/3/arrange"');
  expect(arranged).not.toContain(t('editorLock.move'));
  expect(render([card(1, 0), card(2, 1)])).not.toContain(t('editorLock.move'));
});
