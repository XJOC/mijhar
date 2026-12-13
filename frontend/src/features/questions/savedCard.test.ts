// What leaves the browser for a card that places a saved question, in every action a board offers on it.

import { afterEach, describe, expect, it, vi } from 'vitest';

import { placeQuestion, saveCardAsQuestion } from '../../api/questions';
import type { DashboardView, Widget } from '../../api/types';
import { sentCard } from '../editor/widgetInput';
import { moveToTab, moveWidget, toWidgetUpdate } from '../editor/widgetList';
import { questionPath } from './path';
import { placing } from './placing';

function card(id: number, extra: Partial<Widget> = {}): Widget {
  return {
    id,
    dashboard_id: 3,
    tab_id: null,
    title: `card ${String(id)}`,
    chart_type: 'bar',
    sql_query: 'SELECT city, total FROM orders',
    body: null,
    visual_config: { x: null, y: [], money: [] },
    position: id,
    width: 2,
    height: 2,
    col: null,
    row: null,
    project_id: 1,
    question: null,
    ...extra,
  };
}

const saved = card(1, { position: 0, question: { id: 7, open: true }, builder: null, rows_sql: null });
const own = card(2, { position: 1 });

/** The request's method, path and body, without a server. */
function stubFetch(reply: unknown = {}) {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() => Promise.resolve(new Response(JSON.stringify(reply), { status: 201 })));
  vi.stubGlobal('fetch', fetch);
  return () => fetch.mock.calls.map(([url, init]) => [init.method, url, JSON.parse(init.body as string) as unknown]);
}

afterEach(() => vi.unstubAllGlobals());

describe('a saved question’s card sends its place and nothing else', () => {
  const place = { question_id: 7, tab_id: null, position: 0, width: 2, height: 2 };

  it('when it is sized', () => {
    expect(toWidgetUpdate(saved, { width: 4 })).toEqual({ ...place, width: 4 });
    expect(toWidgetUpdate(saved, { height: 3 })).toEqual({ ...place, height: 3 });
  });

  it('when it is moved up or down, beside a card that sends itself whole', () => {
    const [first, second] = moveWidget([saved, own], 0, 1);
    expect(first).toEqual({ id: 2, body: expect.objectContaining({ position: 0, sql_query: own.sql_query }) });
    expect(second).toEqual({ id: 1, body: { ...place, position: 1 } });
  });

  it('when it moves to another tab', () => {
    expect(moveToTab(saved, { id: 5, name: 'b', position: 1 }, [own])).toEqual({ id: 1, body: { ...place, tab_id: 5, position: 2 } });
  });

  it('even for a builder who does not use its database, whose own card is blanked instead', () => {
    const body = toWidgetUpdate(saved, {});
    expect('builder' in body).toBe(false);
    expect('sql_query' in body).toBe(false);
    expect(sentCard({ sql_query: 'SELECT 1', rows_sql: 'SELECT 2', builder: null }, 'looks')).toEqual({ sql_query: '', rows_sql: null, builder: null });
  });
});

describe('putting a question on a board', () => {
  const view: DashboardView = {
    id: 3,
    folder_id: 1,
    title: 'Sales',
    description: '',
    filters: [],
    tabs: [{ id: 5, name: 'a', position: 0 }, { id: 6, name: 'b', position: 1 }],
    widgets: [card(1, { tab_id: 5, position: 4 }), card(2, { tab_id: 6, position: 9 })],
    can_build: true,
    lock: null,
    delete_lock: null,
    filters_locked: false,
  };

  it('places it after the last card of the chosen tab, at a new card’s size', async () => {
    const sent = stubFetch();
    await placeQuestion(placing(view, { id: 7, chart_type: 'line' }, 5));
    await placeQuestion(placing(view, { id: 8, chart_type: 'kpi' }, 6));
    expect(sent()).toEqual([
      ['POST', '/api/v1/admin/widgets', { dashboard_id: 3, question_id: 7, tab_id: 5, position: 5, width: 12, height: 2 }],
      ['POST', '/api/v1/admin/widgets', { dashboard_id: 3, question_id: 8, tab_id: 6, position: 10, width: 6, height: 1 }],
    ]);
  });

  it('saves a card as a question by naming its folder alone', async () => {
    const sent = stubFetch();
    await saveCardAsQuestion(2, 4);
    expect(sent()).toEqual([['POST', '/api/v1/admin/widgets/2/question', { folder_id: 4 }]]);
  });

  it('opens a question with the filter values the board holds', () => {
    expect(questionPath(7)).toBe('/questions/7');
    expect(questionPath(7, { city: ['جدة', 'أبها'], from: [] })).toBe(`/questions/7?${new URLSearchParams([['city', 'جدة'], ['city', 'أبها']]).toString()}`);
  });
});
