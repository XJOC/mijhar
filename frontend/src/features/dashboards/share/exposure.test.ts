import { expect, test } from 'vitest';

import type { Widget } from '../../../api/types';
import { exposure, exposureLines } from './exposure';

function card(id: number, chart: Widget['chart_type'], project: number, tab: number | null = null): Widget {
  return { id, dashboard_id: 3, tab_id: tab, title: `card ${String(id)}`, chart_type: chart, body: null, visual_config: { x: null, y: [], money: [] }, position: id, width: 1, height: 1, col: null, row: null, project_id: project };
}

const databases = [
  { id: 1, name: 'المتجر الإلكتروني' },
  { id: 2, name: 'المستودع' },
  { id: 3, name: 'الموارد' },
];
const tabs = [
  { id: 10, name: 'أ', position: 0 },
  { id: 11, name: 'ب', position: 1 },
];

test('counts the query cards, the tables among them, and the tabs that hold cards', () => {
  const found = exposure({ tabs, widgets: [card(1, 'kpi', 1, 10), card(2, 'table', 2, 10), card(3, 'table', 1, 11), card(4, 'text', 3, 11)] }, databases);
  expect(found).toMatchObject({ queries: 3, tables: 2, tabs: 2 });
});

test('names each data source once, in the order the cards use them, and leaves out a source only a text card names', () => {
  const found = exposure({ tabs: [], widgets: [card(1, 'bar', 2), card(2, 'kpi', 1), card(3, 'line', 2), card(4, 'heading', 3)] }, databases);
  expect(found.sources).toEqual(['المستودع', 'المتجر الإلكتروني']);
  expect(found.unnamed).toBe(0);
});

test('counts a source it has no name for instead of hiding it', () => {
  const found = exposure({ tabs: [], widgets: [card(1, 'bar', 1), card(2, 'bar', 9)] }, databases);
  expect(found.sources).toEqual(['المتجر الإلكتروني']);
  expect(found.unnamed).toBe(1);
});

test('the warning names the sources and says tables show real rows', () => {
  const found = exposure({ tabs, widgets: [card(1, 'kpi', 1, 10), card(2, 'table', 2, 10), card(3, 'table', 1, 11), card(4, 'bar', 2, 11)] }, databases);
  const lines = exposureLines(found);
  expect(lines.sees).toBe('بلا تسجيل دخول ولا فحص صلاحيات. يرى من يفتحه 4 بطاقات استعلام في تبويبين.');
  expect(lines.tables).toBe('منها جدولان يعرضان صفوفاً حقيقية.');
  expect(lines.sources).toBe('من مصدري بيانات: المتجر الإلكتروني والمستودع، حتى لو لم تكن لمن يفتحه صلاحية عليهما.');
});

test('one table, one source, and no table at all', () => {
  const one = exposureLines(exposure({ tabs: [], widgets: [card(1, 'table', 1)] }, databases));
  expect(one.tables).toBe('منها جدول واحد يعرض صفوفاً حقيقية.');
  expect(one.sources).toBe('من مصدر بيانات واحد: المتجر الإلكتروني، حتى لو لم تكن لمن يفتحه صلاحية عليه.');
  expect(exposureLines(exposure({ tabs: [], widgets: [card(1, 'kpi', 1)] }, databases)).tables).toBeNull();
});

test('a source with no known name is counted, so the sentence never shows fewer sources than there are', () => {
  const lines = exposureLines(exposure({ tabs: [], widgets: [card(1, 'bar', 1), card(2, 'bar', 9), card(3, 'bar', 8)] }, databases));
  expect(lines.sources).toBe('من 3 مصادر بيانات، حتى لو لم تكن لمن يفتحه صلاحية عليها.');
});
