import { describe, expect, it } from 'vitest';

import guide from '../../../public/llms.txt?raw';
import type { WorkspaceDatabase } from '../../api/types';
import { bindDraft, inspectDraft, MAX_DRAFT_BYTES } from './draftValidation';

const database: WorkspaceDatabase = { id: 2, name: 'Store', kind: 'sqlite', is_active: true };
const filter = { name: 'city', label: 'City', kind: 'text', multiple: false, allowed_values: ['A', 'B'] };
const question = {
  ref: 'total', title: 'Total', chart_type: 'kpi', sql_query: 'SELECT COUNT(*) FROM orders [[WHERE city = {{city}}]]',
  visual_config: { x: null, y: [], money: [] }, filters: [filter],
};
const dashboard = { ref: 'orders', title: 'Orders', description: '', filters: [filter] };
const place = { dashboard_ref: 'orders', question_ref: 'total', position: 2, width: 24, height: 2 };
const draft = { version: 1, grid: 24, engine: 'sqlite', questions: [question], dashboard, placements: [place] };

function checkRaw(raw: string) {
  const input = inspectDraft(raw);
  return 'error' in input ? input : bindDraft(input, 4, [database], new Map([[null, database.id]]));
}

const check = (value: unknown) => checkRaw(JSON.stringify(value));

it('imports the first JSON example in the assistant guide on the 24-unit grid', () => {
  const example = /```json\n([\s\S]*?)\n```/.exec(guide)?.[1] ?? '';
  const result = checkRaw(example);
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
    expect(inspectDraft('{')).toEqual({ error: 'draft.json' });
    const raw = JSON.stringify(draft).replace('"title":', '"tit\\u006ce":"other","title":');
    expect(inspectDraft(raw)).toEqual({ error: 'draft.json' });
    expect(inspectDraft('س'.repeat(MAX_DRAFT_BYTES / 2 + 1))).toEqual({ error: 'draft.large' });
    expect(check({ ...draft, dashboard: { ...dashboard, description: '{} "title": \\' } })).toHaveProperty('draft');
  });

  it('accepts 24 questions and non-consecutive positions and rejects more', () => {
    const questions = Array.from({ length: 25 }, (_, i) => ({ ...question, ref: String(i) }));
    const placements = questions.map(({ ref }, i) => ({ ...place, question_ref: ref, position: i * 2 }));
    expect(check({ ...draft, questions, placements })).toEqual({ error: 'draft.format' });
    expect(check({ ...draft, questions: questions.slice(1), placements: placements.slice(1) })).toHaveProperty('draft');
  });

  it.each([
    { grid: 12 }, { version: 3 }, { questions: [] }, { dashboard: null },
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

const stock: WorkspaceDatabase = { id: 7, name: 'Warehouse', kind: 'postgres', is_active: true };
const orders = { ...question, source: 'Orders', engine: 'sqlite' };
const inventory = { ...question, ref: 'stock', source: 'Stock', engine: 'postgres' };
const ordersPlace = { ...place, tab: 'Orders' };
const stockPlace = { ...place, tab: 'Stock', question_ref: 'stock' };
const draftV2 = {
  version: 2, grid: 24, dashboard, questions: [orders, inventory],
  placements: [ordersPlace, stockPlace],
};

const parseV2 = (overrides: Partial<typeof draftV2> = {}) => inspectDraft(JSON.stringify({ ...draftV2, ...overrides }));

describe('version 2 destinations', () => {
  it('uses the explicit database per source and one folder for every question', () => {
    const input = parseV2({ questions: [orders, inventory, { ...orders, ref: 'amount' }],
      placements: [...draftV2.placements, { ...place, tab: 'Stock', question_ref: 'amount', position: 0 }] });
    expect(input).toMatchObject({ sources: [{ name: 'Orders', engine: 'sqlite' }, { name: 'Stock', engine: 'postgres' }] });
    if ('error' in input) throw new Error(input.error);
    const selected = new Map([['Orders', database.id], ['Stock', stock.id]]);
    const result = bindDraft(input, 4, [database, stock], selected);
    expect(result).toMatchObject({ draft: {
      dashboard: { folder_id: 4 },
      questions: [{ project_id: 2, folder_id: 4 }, { project_id: 7, folder_id: 4 }, { project_id: 2, folder_id: 4 }],
    } });
    expect(input.value.dashboard).not.toHaveProperty('folder_id');
    expect(input.value.questions[0]).not.toHaveProperty('project_id');
    expect('draft' in result && result.draft).not.toHaveProperty('engine');
  });

  it('accepts a portable connector draft with a null tab ID, SQL-only questions and Arabic names', () => {
    const portable = {
      ...draftV2,
      dashboard: { ...dashboard, title: 'متجر الاختبار' },
      questions: [
        { ...orders, title: 'عدد الطلبات', builder: null, rows_sql: null },
        { ...inventory, engine: 'sqlite', builder: null, rows_sql: null },
      ],
      placements: [{ ...ordersPlace, tab: 'الملخّص', tab_id: null }, { ...stockPlace, tab_id: null }],
    };
    const input = inspectDraft(JSON.stringify(portable));
    if ('error' in input) throw new Error(input.error);
    const secondDatabase = { ...database, id: 7 };
    const result = bindDraft(input, 4, [database, secondDatabase], new Map([['Orders', database.id], ['Stock', secondDatabase.id]]));
    expect(result).toEqual({ draft: {
      ...portable,
      dashboard: { ...portable.dashboard, folder_id: 4 },
      questions: [
        { ...portable.questions[0], folder_id: 4, project_id: 2 },
        { ...portable.questions[1], folder_id: 4, project_id: 7 },
      ],
    } });
  });

  it('requires an eligible database for each source and forbids using one database twice', () => {
    const input = parseV2({ questions: [orders, { ...inventory, engine: 'sqlite' }] });
    if ('error' in input) throw new Error(input.error);
    const unused = { ...database, id: 5 };
    const selected = new Map([['Orders', database.id], ['Stock', unused.id]]);
    expect(bindDraft(input, 4, [database, unused], selected)).toHaveProperty('draft');
    for (const db of [{ ...unused, builder_only: true }, { ...unused, is_active: false }, { ...stock, id: unused.id }]) {
      expect(bindDraft(input, 4, [database, db], selected)).toEqual({ error: 'draft.source_database' });
    }
    expect(bindDraft(input, 4, [database, unused], new Map([['Orders', database.id]]))).toEqual({ error: 'draft.source_database' });
    expect(bindDraft(input, 4, [database, unused], new Map([['Orders', database.id], ['Stock', database.id]])))
      .toEqual({ error: 'draft.source_database' });
  });
});

describe('version 2 names and placements', () => {
  it.each(['', ' Orders', 'Orders\u00a0', 'Orders\u0080', 'س'.repeat(61)])('rejects invalid source names %j', (source) => {
    expect(parseV2({ questions: [{ ...orders, source }, inventory] })).toEqual({ error: 'draft.source_format' });
  });

  it('rejects root engines, unknown engines and conflicting engines for the same source', () => {
    expect(inspectDraft(JSON.stringify({ ...draftV2, engine: null }))).toEqual({ error: 'draft.source_format' });
    expect(parseV2({ questions: [{ ...orders, engine: 'other' }, inventory] })).toEqual({ error: 'draft.source_format' });
    expect(parseV2({ questions: [orders, { ...inventory, source: orders.source }] })).toEqual({ error: 'draft.source_format' });
  });

  it('rejects IDs carried by the draft including null placeholders', () => {
    for (const changes of [
      { folder_id: 4 }, { dashboard: { ...dashboard, folder_id: null } },
      { questions: [{ ...orders, project_id: 2 }, inventory] }, { placements: [{ ...ordersPlace, folder_id: null }, stockPlace] },
    ]) {
      expect(inspectDraft(JSON.stringify({ ...draftV2, ...changes }))).toEqual({ error: 'draft.ids_v2' });
    }
    expect(inspectDraft(JSON.stringify({ ...draftV2, placements: [{ ...ordersPlace, tab_id: 1 }, stockPlace] })))
      .toEqual({ error: 'draft.place_v2' });
  });

  it('allows duplicate positions across tabs and requires at least two tabs or no tabs', () => {
    expect(parseV2()).toHaveProperty('sources');
    const untabbed = { ...place, question_ref: stockPlace.question_ref, position: 0 };
    expect(inspectDraft(JSON.stringify({ ...draftV2, placements: [place, untabbed] }))).toHaveProperty('sources');
    for (const next of [{ ...stockPlace, tab: ordersPlace.tab }, { ...stockPlace, tab: ordersPlace.tab, position: 0 }, untabbed,
      { ...stockPlace, tab: ' ' }, { ...stockPlace, tab: 'Tab\u0000' }, { ...stockPlace, tab: 'ب'.repeat(61) }]) {
      expect(inspectDraft(JSON.stringify({ ...draftV2, placements: [ordersPlace, next] }))).toEqual({ error: 'draft.place_v2' });
    }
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
