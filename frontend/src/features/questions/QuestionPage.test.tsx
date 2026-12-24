import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import { ApiError } from '../../api/client';
import { questionKeys } from '../../api/questions';
import type { FilterValues, Layout, Me, QueryResult, Question, WorkspaceTree } from '../../api/types';
import { plural, t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { SETTINGS_KEY } from '../dashboards/useBoardLayout';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { QuestionPage } from './QuestionPage';
import { RemoveQuestion } from './RemoveQuestion';

const admin: Me = { id: 1, email: 'a@example.com', name: '', role: 'admin' };
const viewer: Me = { ...admin, id: 2, role: 'viewer' };

const question: Question = {
  id: 7,
  folder_id: 2,
  title: 'مبيعات المدن',
  // A table draws without reading the page's styles, which this renderer has not.
  chart_type: 'table',
  project_id: 1,
  visual_config: { x: null, y: [], money: [] },
  filters: [{ name: 'status', label: 'الحالة', kind: 'text', multiple: false, allowed_values: ['مكتمل'] }],
  can_build: true,
  lock: null,
  dashboards: [{ id: 3, folder_id: 2, title: 'متابعة المبيعات' }],
  hidden_dashboards: 2,
  trashed_dashboards: 0,
};

const rows: QueryResult = { columns: ['city', 'total'], rows: [['جدة', 5]], truncated: false };

const tree = (databases: WorkspaceTree['databases'], builds: boolean): WorkspaceTree => ({
  projects: [{ id: 2, name: 'المبيعات', path_only: false, can_build: builds, question_count: 1, folders: [], dashboards: [] }],
  databases,
});
const shop = [{ id: 1, name: 'Shop', kind: 'mysql' as const, is_active: true }];

interface Seed {
  me?: Me;
  question?: Question;
  result?: QueryResult;
  databases?: WorkspaceTree['databases'];
  /** The question's request failed with this. */
  failed?: ApiError;
  /** The rows arrived, and refreshing them failed with this. */
  refresh?: ApiError;
  waiting?: boolean;
  search?: string;
  shape?: Layout;
}

function render({ me = admin, question: asked = question, result = rows, databases = shop, failed, refresh, waiting = false, search = '', shape = 'seamed' }: Seed = {}): string {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false, staleTime: Infinity } } });
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(SETTINGS_KEY, { board_layout: shape });
  client.setQueryData(WORKSPACE_TREE_KEY, tree(databases, asked.can_build));
  if (failed !== undefined) {
    client.getQueryCache().build(client, { queryKey: questionKeys.one(asked.id) }).setState({ status: 'error', error: failed });
  } else if (!waiting) {
    client.setQueryData(questionKeys.one(asked.id), asked);
    const applied: FilterValues = asked.filters.length === 0 ? {} : { status: search.includes('status=') ? ['مكتمل'] : [] };
    const queryKey = questionKeys.run(asked.id, applied);
    client.setQueryData(queryKey, result);
    if (refresh !== undefined) client.getQueryCache().find({ queryKey })?.setState({ status: 'error', error: refresh });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/questions/${String(asked.id)}${search}`]}>
        <Routes>
          <Route path="/questions/:id" element={<QuestionPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('a question’s page', () => {
  it('shows a skeleton while it loads', () => {
    expect(render({ waiting: true })).toContain('aria-busy="true"');
  });

  it('says why it cannot be opened', () => {
    expect(render({ failed: new ApiError(403, 'forbidden') })).toContain(t('errors.forbidden'));
    expect(render({ failed: new ApiError(404, 'not_found') })).toContain(t('state.not_found'));
    expect(render({ failed: new ApiError(500, 'internal') })).toContain(t('action.retry'));
  });

  it('draws the result with its filters, folder, and the dashboards that show it', () => {
    const html = render();
    for (const part of ['مبيعات المدن', 'المبيعات', 'الحالة', 'جدة', 'متابعة المبيعات', plural('table.rows', 1, '1'), t('board.updated')]) {
      expect(html).toContain(part);
    }
    expect(text(html)).toContain(plural('question.hidden_boards', 2, '2'));
    expect(html).toContain('href="/dashboards/3"');
  });

  it('offers edit, add and delete to who builds, and refresh and the link to a viewer', () => {
    const built = render();
    expect(built).toContain('href="/questions/7/edit"');
    expect(built).toContain(t('question.add_to_board'));
    expect(built).toContain(t('browse.actions_of').replace('{name}', question.title));

    const seen = render({ me: viewer, question: { ...question, can_build: false }, databases: [] });
    expect(seen).not.toContain('/questions/7/edit');
    expect(seen).not.toContain(t('question.add_to_board'));
    expect(seen).not.toContain(t('browse.actions_of').replace('{name}', question.title));
    expect(text(seen)).toContain(t('widget.refresh'));
    expect(text(seen)).toContain(t('question.copy_link'));
  });

  it('does not offer to add it to a board to who does not use its database', () => {
    const html = render({ me: viewer, databases: [] });
    expect(html).toContain('href="/questions/7/edit"');
    expect(html).not.toContain(t('question.add_to_board'));
  });

  it('says what locks it, and closes the editor’s door', () => {
    const html = render({ me: viewer, question: { ...question, lock: 'alerts' } });
    expect(html).toContain(t('question.lock_alerts'));
    expect(html).not.toContain('href="/questions/7/edit"');
  });

  it('offers copying and the three files to whoever sees the result', () => {
    const html = render({ me: viewer, question: { ...question, can_build: false }, databases: [] });
    expect(text(html)).toContain(t('result.copy'));
    expect(html.match(/data-card-tool="(xlsx|csv|json)"/g)).toHaveLength(3);
  });

  it('says how much copying takes when the server cut the result', () => {
    const html = render({ result: { ...rows, truncated: true } });
    expect(text(html)).toContain(plural('result.copy_first', 1, '1'));
  });

  it('offers to clear the filters when they leave nothing', () => {
    const html = render({ result: { columns: ['city', 'total'], rows: [], truncated: false }, search: '?status=%D9%85%D9%83%D8%AA%D9%85%D9%84' });
    expect(html).toContain(t('widget.empty_filtered'));
    expect(html).toContain(t('filters.clear'));
  });

  it('says when no dashboard shows it, and when only unseen ones do', () => {
    expect(render({ question: { ...question, dashboards: [], hidden_dashboards: 0 } })).toContain(t('question.no_boards'));
    expect(render({ question: { ...question, dashboards: [], hidden_dashboards: 1 } })).toContain(plural('question.only_hidden', 1, '1'));
  });
});

const number: Question = { ...question, chart_type: 'kpi', filters: [] };
const figure: QueryResult = { columns: ['total'], rows: [['7744821.69']], truncated: false };
/** The words of the drawings on offer, and of the one shown. */
const offered = (html: string) => [...html.matchAll(/<button type="button" aria-pressed="[a-z]+"[^>]*>(?:<svg.*?<\/svg>)?([^<]*)<\/button>/g)].map((match) => match[1]);
const pressed = (html: string) => [...html.matchAll(/<button type="button" aria-pressed="true"[^>]*>(?:<svg.*?<\/svg>)?([^<]*)<\/button>/g)].map((match) => match[1]);
const stage = (html: string) => /<section[^>]*answer-stage[^>]*>|<section[^>]*class="answer-stage[^>]*>/.exec(html)?.[0] ?? '';

describe('the answer stage', () => {
  it('takes the organization’s card shape', () => {
    for (const shape of ['seamed', 'spaced'] as const) {
      expect(stage(render({ shape }))).toContain(`data-shape="${shape}"`);
    }
  });

  it('stands a number on the brand\'s colour, alone or over its series, and not a table or an empty result', () => {
    expect(stage(render({ question: number, result: figure }))).toContain('data-figure="true"');
    expect(stage(render({ question: { ...number, visual_config: { ...number.visual_config, kpi_mode: 'series' } }, result: figure }))).toContain('data-figure="true"');
    expect(stage(render())).not.toContain('data-figure=');
    expect(stage(render({ question: number, result: { ...figure, rows: [] } }))).not.toContain('data-figure=');
  });

  it('draws a month by month answer in the form the address asks for, and offers the others', () => {
    const chart: Question = { ...question, chart_type: 'bar', filters: [] };
    const months: QueryResult = { columns: ['month', 'total'], rows: [['2026-01-01', 4], ['2026-02-01', 7], ['2026-03-01', 5]], truncated: false };
    const rowsShown = render({ question: chart, result: months, search: '?view=table' });
    expect(rowsShown).toContain('<table');
    expect(pressed(rowsShown)).toEqual([t('widgets.type_table')]);
    expect(offered(rowsShown)).toEqual([t('widgets.type_bar'), t('widgets.type_area'), t('widgets.type_table')]);
  });

  it('switches a drawing to its rows from the address', () => {
    const chart: Question = { ...number, visual_config: { ...number.visual_config, kpi_mode: 'series' } };
    const drawn = render({ question: chart, result: figure });
    expect(offered(drawn)).toEqual([t('question.view_chart'), t('widgets.type_table')]);
    expect(pressed(drawn)).toEqual([t('question.view_chart')]);
    expect(drawn).not.toContain('<table');
    expect(render({ question: chart, result: figure, search: '?view=table' })).toContain('<table');
  });

  it('offers no switch to a table or a lone figure, and ignores the address there', () => {
    expect(offered(render())).toEqual([]);
    const alone = render({ question: number, result: figure, search: '?view=table' });
    expect(offered(alone)).toEqual([]);
    expect(alone).not.toContain('<table');
  });
});

describe('the actions on a phone', () => {
  it('write one word under each icon, and keep the whole name for who hears it', () => {
    const html = render();
    for (const [name, shown] of [['question.edit', 'question.short_edit'], ['question.add_to_board', 'question.short_add'], ['question.copy_link', 'question.short_link'], ['result.copy', 'question.short_copy']] as const) {
      expect(html).toContain(`aria-label="${t(name)}"`);
      expect(html).toContain(`>${t(shown)}</span>`);
    }
  });
});

it('offers a pivot in levels as a file only: its rows hold every total beside what it adds up', () => {
  const pivot_levels = { children: ['town'], measures: [{ as: 'total', fn: 'sum' as const }] };
  const visual_config = { x: 'city', col_col: 'channel', y: ['total'], money: [], click: 'off' as const, pivot_levels };
  const html = render({ question: { ...question, chart_type: 'pivot', visual_config } });
  expect(html).not.toContain(t('result.copy_hint'));
  expect(html.match(/data-card-tool="(xlsx|csv|json)"/g)).toHaveLength(3);
});

it('neither copies nor downloads rows that a failed refresh took off the screen', () => {
  // The copy button is found by its hint, the menu by its label.
  const held = (html: string) => [t('result.copy_hint'), t('result.download_menu')].map((label) =>
    html.match(/<button[^>]*>/g)?.find((tag) => tag.includes(`"${label}"`))?.includes('disabled=""'));
  expect(held(render())).toEqual([false, false]);
  for (const refresh of [new ApiError(404, 'not_found'), new ApiError(503, 'source_unavailable')]) {
    const html = render({ refresh });
    expect(html).not.toContain('جدة');
    expect(held(html)).toEqual([true, true]);
  }
});

describe('moving a question on a trashed dashboard', () => {
  it('is refused, and says the dashboard is in the trash', () => {
    const client = new QueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <RemoveQuestion question={{ ...question, dashboards: [], hidden_dashboards: 0, trashed_dashboards: 1 }} onDismiss={() => undefined} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(html).toContain(t('question.in_use').replace('{name}', question.title));
    expect(html).toContain(plural('question.trashed_boards', 1, '1'));
    expect(html).toContain(t('question.in_use_trash'));
    expect(html).not.toContain(t('question.in_use_next'));
    expect(html).not.toContain(t('action.move_to_trash'));
  });
});
