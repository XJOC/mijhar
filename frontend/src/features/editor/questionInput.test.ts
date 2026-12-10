import { describe, expect, it } from 'vitest';

import type { DashboardFilter, Question } from '../../api/types';
import { contractDef } from '../builder/testDefs';
import { namedFilters, questionContent, toQuestionBody } from './questionInput';
import { widgetToForm } from './widgetInput';

const question: Question = {
  id: 7,
  folder_id: 2,
  title: 'Orders',
  chart_type: 'table',
  project_id: 1,
  sql_query: 'SELECT 1',
  rows_sql: 'SELECT 2',
  builder: null,
  visual_config: { x: null, y: [], money: [], click: 'off' },
  filters: [],
  can_build: true,
  lock: null,
  dashboards: [],
  hidden_dashboards: 0,
  trashed_dashboards: 0,
};

const listed: DashboardFilter = { name: 'city', label: 'City', kind: 'text', multiple: false, allowed_values: [], values_query: { project_id: 2 } };

const form = (extra: Partial<Question> = {}) => widgetToForm(questionContent({ ...question, ...extra }));

describe('the body of a saved question', () => {
  it('goes from an admin as written, with its folder and filters', () => {
    expect(toQuestionBody(form(), 3, [], 'admin')).toEqual({
      folder_id: 3,
      title: 'Orders',
      chart_type: 'table',
      project_id: 1,
      sql_query: 'SELECT 1',
      rows_sql: 'SELECT 2',
      builder: null,
      visual_config: { x: null, y: [], money: [], click: 'off' },
      filters: [],
    });
  });

  it('leaves a builder question’s SQL to the server for whoever is not the admin', () => {
    const body = toQuestionBody(form({ builder: contractDef() }), 2, [], 'uses');
    expect(body.sql_query).toBe('');
    expect(body.builder).toEqual(contractDef());
    expect(body.rows_sql).toBe('SELECT 2');
  });

  it('sends nothing a database would run for a database they do not use, and keeps the rest as read', () => {
    const read = form({ sql_query: undefined, rows_sql: undefined, builder: contractDef() });
    const body = toQuestionBody(read, 2, [listed], 'looks');
    expect(body.sql_query).toBe('');
    expect(body.rows_sql).toBeNull();
    expect(body.builder).toEqual(contractDef());
    expect(body.project_id).toBe(1);
    // A values query that was not sent to them is left out, so the server keeps its own.
    expect(body.filters).toEqual([{ ...listed, values_query: null }]);
  });

  it('previews with the filters that are named, each once', () => {
    const filter = (name: string): DashboardFilter => ({ name, label: name, kind: 'text', multiple: false, allowed_values: [] });
    expect(namedFilters([filter('city'), filter(''), filter('city'), filter('status')]).map((item) => item.name)).toEqual(['city', 'status']);
  });
});
