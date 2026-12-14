import { describe, expect, it } from 'vitest';

import guide from '../../../public/llms.txt?raw';
import type { WorkspaceDatabase } from '../../api/types';
import { MAX_DRAFT_BYTES, parseDraft } from './draftValidation';

const database: WorkspaceDatabase = { id: 2, name: 'Store', kind: 'sqlite', is_active: true };
const filter = { name: 'city', label: 'City', kind: 'text', multiple: false, allowed_values: ['A', 'B'] };
const question = {
  ref: 'total', title: 'Total', chart_type: 'kpi', sql_query: 'SELECT COUNT(*) FROM orders [[WHERE city = {{city}}]]',
  visual_config: { x: null, y: [], money: [] }, filters: [filter],
};
const dashboard = { ref: 'orders', title: 'Orders', description: '', filters: [filter] };
const place = { dashboard_ref: 'orders', question_ref: 'total', position: 2, width: 24, height: 2 };
const draft = { version: 1, grid: 24, engine: 'sqlite', questions: [question], dashboard, placements: [place] };

const check = (value: unknown) => parseDraft(JSON.stringify(value), 4, database);

it('imports the first JSON example in the assistant guide on the 24-unit grid', () => {
  const example = /```json\n([\s\S]*?)\n```/.exec(guide)?.[1] ?? '';
  const result = parseDraft(example, 4, database);
  expect(result).toMatchObject({
    draft: {
      dashboard: { folder_id: 4 },
      questions: [{ project_id: 2, folder_id: 4 }, { project_id: 2, folder_id: 4 }],
      placements: [{ position: 0, width: 6, height: 2 }, { position: 1, width: 18, height: 2 }],
    },
  });
});

describe('dashboard draft', () => {
  it('uses one explicit destination, with or without source IDs, and preserves SQL exactly', () => {
    for (const ids of [{}, { folder_id: 9, project_id: 17 }, { folder_id: null, project_id: null }]) {
      expect(check({ ...draft, questions: [{ ...question, ...ids }] })).toEqual({
        draft: {
          ...draft, dashboard: { ...dashboard, folder_id: 4 },
          questions: [{ ...question, folder_id: 4, project_id: 2, builder: null, rows_sql: null }],
          placements: [{ ...place, tab_id: null }],
        },
      });
    }
  });

  it('rejects malformed input, duplicate escaped keys and excess UTF-8 bytes', () => {
    expect(parseDraft('{', 4, database)).toEqual({ error: 'draft.json' });
    const raw = JSON.stringify(draft).replace('"title":', '"tit\\u006ce":"other","title":');
    expect(parseDraft(raw, 4, database)).toEqual({ error: 'draft.json' });
    expect(parseDraft('س'.repeat(MAX_DRAFT_BYTES / 2 + 1), 4, database)).toEqual({ error: 'draft.large' });
    expect(check({ ...draft, dashboard: { ...dashboard, description: '{} "title": \\' } })).toHaveProperty('draft');
  });

  it('accepts 24 questions and non-consecutive positions and rejects more', () => {
    const questions = Array.from({ length: 25 }, (_, i) => ({ ...question, ref: String(i) }));
    const placements = questions.map(({ ref }, i) => ({ ...place, question_ref: ref, position: i * 2 }));
    expect(check({ ...draft, questions, placements })).toEqual({ error: 'draft.format' });
    expect(check({ ...draft, questions: questions.slice(1), placements: placements.slice(1) })).toHaveProperty('draft');
  });

  it.each([
    { grid: 12 }, { version: 2 }, { questions: [] }, { dashboard: null },
  ])('checks the envelope %j', (changes) => {
    expect(check({ ...draft, ...changes })).toEqual({ error: 'draft.format' });
  });

  it('rejects mixed destination IDs and mismatched engines', () => {
    expect(check({ ...draft, engine: 'mysql' })).toEqual({ error: 'draft.engine' });
    expect(check({ ...draft, dashboard: { ...dashboard, folder_id: 5 }, questions: [{ ...question, folder_id: 7 }] })).toEqual({ error: 'draft.ids' });
    const questions = [{ ...question, project_id: 4 }, { ...question, ref: 'subtotal', project_id: 9 }];
    expect(check({ ...draft, questions })).toEqual({ error: 'draft.ids' });
  });
});

describe('draft questions and placements', () => {
  it.each([
    { chart_type: 'text' }, { builder: {} }, { rows_sql: 'SELECT 1' }, { ref: ' ' }, { title: '' }, { sql_query: null },
  ])('rejects invalid questions %j', (changes) => {
    expect(check({ ...draft, questions: [{ ...question, ...changes }] })).toEqual({ error: 'draft.question' });
  });

  it('requires unique references across both the dashboard and its questions', () => {
    expect(check({ ...draft, questions: [question, question] })).toEqual({ error: 'draft.reference' });
    const questions = [{ ...question, ref: dashboard.ref }];
    const placements = [{ ...place, question_ref: dashboard.ref }];
    expect(check({ ...draft, questions, placements })).toEqual({ error: 'draft.reference' });
  });

  it('rejects filter differences including value order', () => {
    for (const changes of [{ label: 'Town' }, { allowed_values: ['B', 'A'] }, { values_query: {} }, { multiple: true }]) {
      expect(check({ ...draft, questions: [{ ...question, filters: [{ ...filter, ...changes }] }] })).toEqual({ error: 'draft.filter' });
    }
    expect(check({ ...draft, dashboard: { ...dashboard, filters: [filter, filter] } })).toEqual({ error: 'draft.filter' });
  });

  it.each([
    { width: 25 }, { width: 0 }, { height: 4 }, { height: 1.5 }, { position: -1 }, { tab_id: 1 }, { dashboard_ref: 'other' }, { question_ref: 'missing' },
  ])('rejects invalid placement %j', (changes) => {
    expect(check({ ...draft, placements: [{ ...place, ...changes }] })).toEqual({ error: 'draft.place' });
  });

  it('requires one placement per question and unique positions', () => {
    const questions = [question, { ...question, ref: 'second' }];
    for (const placements of [[place], [place, { ...place, position: 9 }], [place, { ...place, question_ref: 'second' }]]) {
      expect(check({ ...draft, questions, placements })).toEqual({ error: 'draft.place' });
    }
  });
});
