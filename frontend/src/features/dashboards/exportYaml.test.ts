import { expect, test } from 'vitest';

import type { DashboardView, Widget } from '../../api/types';
import { dashboardYaml } from './exportYaml';

const board: DashboardView = {
  id: 2, folder_id: 4, title: 'متابعة المبيعات', description: 'private description',
  filters: [], tabs: [], widgets: [], can_build: true, lock: null, delete_lock: null, filters_locked: false,
};

const widget: Widget = {
  id: 101, dashboard_id: 2, chart_type: 'kpi', title: 'private card', body: null,
  visual_config: { x: null, y: ['private field'], money: [] }, project_id: 42,
  sql_query: 'private query', rows_sql: 'private drill', question: { id: 7, open: true },
  tab_id: 10, position: 0, col: 1, row: 1, width: 2, height: 2,
};

test('writes only definition fields, keeping both placements of one saved question in stable order', () => {
  const dashboard: DashboardView = {
    ...board,
    filters: [{
      name: 'city', label: 'المدينة', kind: 'text', multiple: false,
      allowed_values: ['private value'], values_query: { project_id: 42, sql: 'private list' },
    }],
    tabs: [{ id: 20, name: 'التفاصيل', position: 1 }, { id: 10, name: 'نظرة عامة', position: 0 }],
    widgets: [{ ...widget, id: 102, tab_id: 20, col: 3, row: 2 }, widget],
  };
  const result = dashboardYaml(dashboard);
  expect(dashboardYaml(dashboard)).toBe(result);
  expect(dashboard.tabs[0]?.id).toBe(20);
  expect(dashboard.widgets[0]?.id).toBe(102);
  expect(result).toBe(`version: 1
dashboard:
  id: 2
  title: "متابعة المبيعات"
  filters:
    - name: "city"
      label: "المدينة"
      kind: "text"
      multiple: false
      range_to: null
  tabs:
    - id: 10
      name: "نظرة عامة"
      position: 0
    - id: 20
      name: "التفاصيل"
      position: 1
  widgets:
    - id: 101
      question_id: 7
      chart_type: "kpi"
      tab_id: 10
      position: 0
      col: 1
      row: 1
      width: 2
      height: 2
    - id: 102
      question_id: 7
      chart_type: "kpi"
      tab_id: 20
      position: 0
      col: 3
      row: 2
      width: 2
      height: 2
`);
});

test('escapes line separators, YAML keys and control characters, leaving empty collections explicit', () => {
  const result = dashboardYaml({ ...board, title: 'نعم: "\n---\nsecret: true\\\u0085\u2028\u2029\u0000' });
  expect(result).toContain('  title: "نعم: \\"\\n---\\nsecret: true\\\\\\u0085\\u2028\\u2029\\u0000"\n');
  expect(result).toContain('  filters: []\n  tabs: []\n  widgets: []\n');
});

test('keeps date pairs and flow positions but no unavailable reference, text body or extra field', () => {
  const hidden = { ...widget, question: { id: 999, open: false }, tab_id: null, col: null, row: null };
  const text = { ...hidden, id: 102, chart_type: 'text' as const, body: 'private note', question: null, project_id: null };
  const date = { name: 'start', label: 'من', multiple: false, kind: 'date' as const, allowed_values: [] };
  const source = {
    ...board, url: 'private link', widgets: [hidden, text],
    filters: [{ ...date, range_to: 'end' }, { ...date, name: 'end', label: 'إلى' }],
  };
  const result = dashboardYaml(source);
  expect(result).toContain('range_to: "end"');
  expect(result.match(/question_id: null/g)).toHaveLength(2);
  expect(result).toContain('col: null\n      row: null');
  expect(result).not.toMatch(/private|999|project_id|sql|body/);
});
