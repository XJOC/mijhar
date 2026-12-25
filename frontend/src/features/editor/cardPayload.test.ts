import { describe, expect, test } from 'vitest';

import type { DashboardFilter, Widget } from '../../api/types';
import { contractDef } from '../builder/testDefs';
import type { QueryWidget } from '../dashboards/cardKind';
import { cardAccess } from './cardAccess';
import { holdDrafts, toDrafts, toFilters } from './filterInput';
import { questionToPreview } from './useBuilderCard';
import { sentCard, toWidgetBody, widgetToForm } from './widgetInput';
import { moveToTab } from './widgetList';

// What goes back to the server is what it keeps: it reads a missing rows source as "delete it" and a blank query as
// "as saved" only from someone who does not use the card's database (PROJECT_PLAN 2.32).

const written: Widget & QueryWidget = {
  id: 10,
  dashboard_id: 3,
  tab_id: null,
  title: 'By hand',
  chart_type: 'table',
  sql_query: 'SELECT city FROM orders',
  rows_sql: 'SELECT * FROM orders',
  builder: null,
  body: null,
  visual_config: { x: null, y: [], money: [] },
  position: 0,
  width: 2,
  height: 2,
  col: null,
  row: null,
  project_id: 1,
};
const question: Widget & QueryWidget = { ...written, id: 9, title: 'Orders', builder: contractDef() };
// What someone who does not use the database is sent: no SQL of either kind.
const unread: Widget & QueryWidget = { ...written, project_id: 2 };
delete unread.sql_query;
delete unread.rows_sql;

const edited = (card: Widget & QueryWidget) => toWidgetBody(card, { ...widgetToForm(card), title: 'New title' });
const used = [{ id: 1 }];

describe('who may write what of a card', () => {
  test('follows whether they use its database, whatever kind the card is', () => {
    expect(cardAccess(true, null, [])).toBe('admin');
    expect(cardAccess(false, null, used)).toBe('uses');
    expect(cardAccess(false, question, used)).toBe('uses');
    expect(cardAccess(false, written, used)).toBe('uses');
    expect(cardAccess(false, unread, used)).toBe('looks');
    expect(cardAccess(false, { project_id: 2 }, used)).toBe('looks');
  });
});

describe('what is sent of a card', () => {
  test('whoever uses its database sends a SQL card and its rows source as they came', () => {
    expect(sentCard(edited(written), 'uses')).toMatchObject({ sql_query: 'SELECT city FROM orders', rows_sql: 'SELECT * FROM orders', builder: null });
  });

  test('a question goes without its SQL, which the server writes, and with its rows source', () => {
    expect(sentCard(edited(question), 'uses')).toMatchObject({ sql_query: '', rows_sql: 'SELECT * FROM orders', builder: contractDef() });
  });

  test('of a card on any other database nothing a database would run is sent', () => {
    expect(sentCard(edited(unread), 'looks')).toMatchObject({ sql_query: '', rows_sql: null, builder: null, project_id: 2 });
  });

  test('the admin sends all of it', () => {
    expect(sentCard(edited(question), 'admin')).toEqual(edited(question));
  });

  test('a card moved to another tab keeps the same rules', () => {
    const moved = (card: Widget) => {
      const { body } = moveToTab(card, { id: 5, name: 'b', position: 1 }, []);
      return 'builder' in body ? sentCard(body, 'uses') : body;
    };
    expect(moved(written)).toMatchObject({ tab_id: 5, sql_query: 'SELECT city FROM orders', rows_sql: 'SELECT * FROM orders' });
    expect(moved(question)).toMatchObject({ tab_id: 5, sql_query: '', rows_sql: 'SELECT * FROM orders' });
    expect(moved(unread)).toMatchObject({ tab_id: 5, sql_query: '', rows_sql: null });
  });
});

describe('a preview of a question', () => {
  test('names no saved card, which the server refuses', () => {
    expect(Object.keys(questionToPreview(contractDef()))).toEqual(['builder']);
  });
});

describe('a filter whose values come from a query', () => {
  const read: DashboardFilter = { name: 'city', label: 'City', kind: 'text', multiple: true, allowed_values: [], values_query: { project_id: 1, sql: 'SELECT city FROM cities' } };
  const unsent: DashboardFilter = { ...read, name: 'region', values_query: { project_id: 2 } };

  test('is theirs to change on a database they use, and held on any other', () => {
    const drafts = holdDrafts(toDrafts([read, unsent]), [read, unsent], false);
    expect(drafts.map((draft) => draft.kept !== undefined)).toEqual([false, true]);
    expect(toFilters(drafts)[0]?.values_query).toEqual(read.values_query);
  });

  test('is held with the rest while the server locks the saved filters', () => {
    const drafts = holdDrafts(toDrafts([read]), [read], true);
    expect(toFilters(drafts)).toEqual([read]);
  });
});

test('a visual-only role can edit a structured question and only restyle a withheld query', () => {
  const grants = [{ id: 1, builder_only: true }];
  expect(cardAccess(false, question, grants)).toBe('uses');
  expect(cardAccess(false, written, grants)).toBe('looks');
  expect(cardAccess(false, { project_id: 1, builder: null }, grants)).toBe('looks');
});
