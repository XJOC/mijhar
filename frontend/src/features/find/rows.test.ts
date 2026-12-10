import { describe, expect, it } from 'vitest';

import type { SearchIndex } from '../../api/search';
import { prepareIndex } from './indexModel';
import { findMatches, type Here } from './matches';
import { listRows, ROW_LIMIT, type FindTab, type Row } from './rows';

// Two projects, a nested folder, a database with a view, and one that was not read.
const TEST_INDEX: SearchIndex = {
  folders: [
    { id: 1, parent_id: null, name: 'المتجر الإلكتروني' },
    { id: 2, parent_id: 1, name: 'المبيعات' },
    { id: 3, parent_id: 2, name: 'الرياض' },
    { id: 4, parent_id: null, name: 'متجر الجملة' },
    { id: 5, parent_id: 4, name: 'تقارير المرتجعات' },
  ],
  dashboards: [
    { id: 11, folder_id: 2, title: 'مبيعات الشهر' },
    { id: 12, folder_id: 3, title: 'المرتجعات' },
    { id: 41, folder_id: 5, title: 'مرتجعات الموردين' },
  ],
  cards: [
    { id: 111, dashboard_id: 11, title: 'الإيرادات', chart_type: 'kpi' },
    { id: 112, dashboard_id: 11, title: 'قيمة المرتجعات', chart_type: 'kpi' },
    { id: 121, dashboard_id: 12, title: 'المرتجعات حسب السبب', chart_type: 'bar' },
    { id: 122, dashboard_id: 12, title: 'المرتجعات اليومية', chart_type: 'line' },
    { id: 123, dashboard_id: 12, title: 'آخر طلبات المرتجعات', chart_type: 'table' },
    { id: 124, dashboard_id: 12, title: 'مرتجعات المدن', chart_type: 'table' },
    { id: 125, dashboard_id: 12, title: 'نسبة المرتجعات', chart_type: 'kpi' },
    { id: 126, dashboard_id: 12, title: 'تكلفة المرتجعات', chart_type: 'kpi' },
  ],
  databases: [
    {
      id: 7,
      name: 'قاعدة المتجر',
      tables: [
        { name: 'returns', approx_rows: 1920 },
        { name: 'order_items', approx_rows: 412000 },
        { name: 'returns_view', approx_rows: null },
      ],
      tables_unavailable: false,
    },
    { id: 8, name: 'المستودع', tables: null, tables_unavailable: true },
  ],
  questions: [],
  truncated: false,
};

const NOWHERE: Here = { dashboardId: null, folderId: null, databaseId: null };

function list(query: string, tab: FindTab = 'all', here: Here = NOWHERE, expanded: number[] = [], index: SearchIndex = TEST_INDEX) {
  return listRows(findMatches(prepareIndex(index), query, here), tab, new Set(expanded));
}

const words = (row: Row) => {
  if (row.kind === 'more') {
    return `+${String(row.count)}`;
  }
  const lead = row.kind === 'card' ? (row.last ? '└ ' : '├ ') : '';
  return `${lead}${row.name}${row.kind === 'dashboard' && row.context ? ' (context)' : ''}`;
};
const drawn = (query: string, tab: FindTab = 'all', here: Here = NOWHERE, expanded: number[] = []) =>
  list(query, tab, here, expanded).groups.map((group) => [group.name, group.rows.map(words)]);

describe('grouping', () => {
  it('puts a project’s dashboards with their cards, then its folders, and a database’s tables apart', () => {
    expect(drawn('مرتجع', 'all', NOWHERE, [12])).toEqual([
      [
        'المتجر الإلكتروني',
        [
          'المرتجعات',
          '├ مرتجعات المدن',
          '├ المرتجعات اليومية',
          '├ المرتجعات حسب السبب',
          '├ نسبة المرتجعات',
          '├ تكلفة المرتجعات',
          '└ آخر طلبات المرتجعات',
          'مبيعات الشهر (context)',
          '└ قيمة المرتجعات',
        ],
      ],
      ['متجر الجملة', ['مرتجعات الموردين', 'تقارير المرتجعات']],
      ['المستودع', ['المستودع']],
    ]);
  });

  it('puts the current project first, whatever its name', () => {
    expect(drawn('مرتجع', 'all', { ...NOWHERE, dashboardId: 41 })[0]?.[0]).toBe('متجر الجملة');
    expect(drawn('مرتجع', 'all', { ...NOWHERE, folderId: 5 })[0]?.[0]).toBe('متجر الجملة');
  });

  it('says where each dashboard and folder is, under its project', () => {
    const rows = list('ا').rows;
    expect(rows.find((row) => row.kind === 'dashboard' && row.id === 12)).toMatchObject({ location: 'المبيعات › الرياض' });
    expect(list('رياض', 'folder').rows).toEqual([
      { kind: 'folder', key: 'f3', id: 3, name: 'الرياض', location: 'المبيعات', project: false, dashboards: 1 },
    ]);
    expect(list('المتجر', 'folder').rows[0]).toMatchObject({ project: true, location: '', dashboards: 2 });
  });
});

describe('the type tabs', () => {
  it('counts what matched, not the dashboards drawn as context', () => {
    const { counts } = findMatches(prepareIndex(TEST_INDEX), 'مرتجع', NOWHERE);
    expect(counts).toEqual({ all: 10, dashboard: 2, question: 0, card: 7, folder: 1, table: 0 });
    expect(findMatches(prepareIndex(TEST_INDEX), 'return', NOWHERE).counts).toEqual({ all: 2, dashboard: 0, question: 0, card: 0, folder: 0, table: 2 });
  });

  it('lists saved questions with their folders, between the dashboards and the folders', () => {
    const index: SearchIndex = { ...TEST_INDEX, questions: [{ id: 7, folder_id: 3, title: 'المرتجعات حسب المدينة', chart_type: 'bar' }] };
    const found = list('مرتجع', 'question', NOWHERE, [], index);
    expect(found.rows).toEqual([{ kind: 'question', key: 'q7', id: 7, name: 'المرتجعات حسب المدينة', location: 'المبيعات › الرياض', chartType: 'bar' }]);
    expect(findMatches(prepareIndex(index), 'مرتجع', NOWHERE).counts).toMatchObject({ all: 11, question: 1 });
    const all = list('مرتجع', 'all', NOWHERE, [], index).rows.map((row) => row.kind);
    expect(all.indexOf('question')).toBeGreaterThan(all.indexOf('card'));
  });

  it('shows dashboards alone, and draws every dashboard of the cards tab as context', () => {
    expect(drawn('مرتجع', 'dashboard')).toEqual([
      ['المتجر الإلكتروني', ['المرتجعات']],
      ['متجر الجملة', ['مرتجعات الموردين']],
    ]);
    expect(drawn('قيمة', 'card')).toEqual([['المتجر الإلكتروني', ['مبيعات الشهر (context)', '└ قيمة المرتجعات']]]);
    expect(drawn('مبيعات الشهر', 'card')).toEqual([]);
  });

  it('shows 4 cards of a block until it is opened', () => {
    const closed = drawn('مرتجع', 'card')[0]?.[1];
    expect(closed?.slice(0, 6)).toEqual(['المرتجعات (context)', '├ مرتجعات المدن', '├ المرتجعات اليومية', '├ المرتجعات حسب السبب', '├ نسبة المرتجعات', '+2']);
    expect(drawn('مرتجع', 'card', NOWHERE, [12])[0]?.[1]).toContain('└ آخر طلبات المرتجعات');
  });

  it('names a database that could not be read under the tables', () => {
    // المستودع goes before قاعدة المتجر by name, but its row comes last: it was not read.
    expect(list('return', 'table').rows.map(words)).toEqual(['returns', 'returns_view', 'المستودع']);
    expect(list('return', 'folder').rows).toEqual([]);
  });
});

describe('ranking', () => {
  const index = (titles: string[]): SearchIndex => ({
    folders: [{ id: 1, parent_id: null, name: 'مشروع' }],
    dashboards: titles.map((title, at) => ({ id: at + 1, folder_id: 1, title })),
    cards: [],
    databases: [],
    questions: [],
    truncated: false,
  });
  const order = (titles: string[], query: string, here: Here = NOWHERE) =>
    list(query, 'dashboard', here, [], index(titles)).rows.map(words);

  it('goes by score, then the shorter name, then Arabic alphabetical order', () => {
    expect(order(['زيارات المتجر', 'المتجر', 'بيع المتجر', 'متجرنا'], 'متجر')).toEqual(['المتجر', 'متجرنا', 'بيع المتجر', 'زيارات المتجر']);
    expect(order(['طلب ياء', 'طلب باء'], 'طلب')).toEqual(['طلب باء', 'طلب ياء']);
  });

  it('gives a tie to the open dashboard', () => {
    expect(order(['طلب باء', 'طلب ياء'], 'طلب', { ...NOWHERE, dashboardId: 2 })).toEqual(['طلب ياء', 'طلب باء']);
  });

  it('ranks a block by its own score or its best card’s, whichever is higher', () => {
    const rows = list('إيرادات').rows.map(words);
    expect(rows.slice(0, 2)).toEqual(['مبيعات الشهر (context)', '└ الإيرادات']);
    const both = index(['تقرير الطلبات', 'لوحة']);
    both.cards = [{ id: 9, dashboard_id: 2, title: 'الطلبات', chart_type: 'kpi' }];
    expect(list('طلبات', 'all', NOWHERE, [], both).rows.map(words)).toEqual(['لوحة (context)', '└ الطلبات', 'تقرير الطلبات']);
  });
});

describe('the row limit', () => {
  const many: SearchIndex = {
    folders: [{ id: 1, parent_id: null, name: 'مشروع' }],
    dashboards: [{ id: 1, folder_id: 1, title: 'لوحة' }],
    cards: Array.from({ length: 150 }, (_, at) => ({ id: at, dashboard_id: 1, title: `طلب ${String(at)}`, chart_type: 'kpi' as const })),
    databases: [],
    questions: [],
    truncated: false,
  };
  for (let at = 2; at <= 150; at += 1) {
    many.dashboards.push({ id: at, folder_id: 1, title: `طلبات ${String(at)}` });
  }

  it('draws no more than the limit, and says so', () => {
    const listing = list('طلب', 'dashboard', NOWHERE, [], many);
    expect(listing.rows).toHaveLength(ROW_LIMIT);
    expect(listing.cut).toBe(true);
  });

  it('lifts the limit by what an opened dashboard revealed', () => {
    const closed = list('طلب', 'card', NOWHERE, [], many);
    expect(closed.rows.map((row) => row.kind)).toEqual(['dashboard', 'card', 'card', 'card', 'card', 'more']);
    const opened = list('طلب', 'card', NOWHERE, [1], many);
    // 1 dashboard row and 150 cards, held to the limit and the 100 an opened block may add.
    expect(opened.rows).toHaveLength(151);
    expect(opened.cut).toBe(false);
  });
});
