import { IsRestoringProvider, QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { Model } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { currentAccessKey } from '../../api/session';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { ModelEditor } from './ModelEditor';
import { ModelReview, ModelSample, rejectModelAccess } from './ModelReview';
import { createDraft, fieldErrors, meaningsFor, newField, prepareDraft, reviewFields, reviewModel } from './modelDraft';

const source = { questionId: 7, projectId: 2, folderId: 5 };
const columns = [{ name: 'city', type: 'varchar' }, { name: 'verified', type: 'int' }];
const model: Model = {
  id: 9, question_id: 7, project_id: 2, revision: 3, active: true,
  definition: {
    name: 'Shipments', description: 'Completed only', grain: 'One shipment', row_stamp: '',
    fields: [
      { key: 'a', label: 'Parcels', column: 'parcels', data_type: 'int', stamp: '',
        meaning: 'quantity', unit: 'parcel', description: 'Parcels per shipment' },
      { key: 'b', label: 'City', column: 'city', data_type: 'varchar', stamp: '',
        meaning: 'dimension', description: 'Destination' },
    ],
  },
};

test('a missing column never picks a same-type replacement, even in the same position', () => {
  for (const live of [columns, [...columns].reverse(), [...columns, { name: 'PARCELS', type: 'int' }]]) {
    const draft = createDraft(source, model, live);
    expect(draft.fields.map(field => field.column)).toEqual(['', 'city']);
    expect(prepareDraft(draft, model, live)).toBeNull();
  }
});

test('an explicit replacement preserves its key and unit without sending proof or UI state', () => {
  const draft = createDraft(source, model, columns);
  const field = draft.fields[0];
  if (!field) throw new Error('Missing field');
  field.column = 'verified';
  const ready = prepareDraft(draft, model, columns);
  expect(ready).toStrictEqual({
    question_id: 7, project_id: 2, folder_id: 5, revision: 3,
    name: 'Shipments', description: 'Completed only', grain: 'One shipment',
    fields: [
      { key: 'a', column: 'verified', label: 'Parcels', description: 'Parcels per shipment',
        meaning: 'quantity', unit: 'parcel' },
      { key: 'b', column: 'city', label: 'City', description: 'Destination', meaning: 'dimension' },
    ],
  });
  if (!ready) throw new Error('Missing review');
  expect(reviewFields(ready, model, columns).map(item => [item.previous?.column, item.next.column, item.rebound]))
    .toEqual([['parcels', 'verified', true]]);
  field.unit = 'crate';
  expect(prepareDraft(draft, model, columns)).toBeNull();
  expect(ready.fields[0]?.unit).toBe('parcel');
  expect(model.definition.fields[0]?.column).toBe('parcels');
});

test('new fields need real descriptions, distinct labels and a compatible meaning and unit', () => {
  const draft = createDraft(source, null, columns);
  Object.assign(draft, { name: ' Daily ', description: 'Today', grain: 'One shipment' });
  const [city, amount] = draft.fields;
  if (!city || !amount) throw new Error('Missing fields');
  Object.assign(city, { meaning: 'dimension', description: 'City' });
  Object.assign(amount, { meaning: 'quantity', description: '   ', unit: 'parcel' });
  expect(prepareDraft(draft, null, columns)).toBeNull();
  amount.description = '<b>per shipment</b>';
  expect(prepareDraft(draft, null, columns)).toStrictEqual({
    project_id: 2, question_id: 7, folder_id: 5, revision: 0,
    name: 'Daily', description: 'Today', grain: 'One shipment',
    fields: [
      { column: 'city', label: 'city', description: 'City', meaning: 'dimension' },
      { column: 'verified', label: 'verified', description: '<b>per shipment</b>', meaning: 'quantity', unit: 'parcel' },
    ],
  });
  amount.label = ' City ';
  expect(prepareDraft(draft, null, columns)).toBeNull();
  amount.label = 'Boxes';
  amount.column = 'city';
  expect(prepareDraft(draft, null, columns)).toBeNull();
});

test('a number used as an identifier needs explicit confirmation that it is not a sum', () => {
  const field = { ...newField('parcels'), description: 'Parcel code', meaning: 'identifier' as const };
  expect(fieldErrors(field, 'int').meaning).toBeDefined();
  expect(fieldErrors({ ...field, confirmedIdentifier: true }, 'int')).toEqual({});
  expect(fieldErrors({ ...field, confirmedIdentifier: true, unit: 'box' }, 'int').unit).toBeDefined();
});

test('money needs an exact type and a currency unit, quantities need a named unit', () => {
  const field = { ...newField('total'), description: 'Total' };
  expect(meaningsFor('double')).toEqual(['quantity']);
  expect(meaningsFor('year')).toEqual(['dimension']);
  expect(meaningsFor('datetime')).toEqual(['date']);
  expect(meaningsFor('varchar')).not.toContain('quantity');
  for (const unit of ['riyal', 'halala']) {
    expect(fieldErrors({ ...field, meaning: 'money', unit }, 'decimal')).toEqual({});
    expect(fieldErrors({ ...field, meaning: 'quantity', unit }, 'int').unit).toBeDefined();
  }
  for (const unit of ['', ' ', 'box']) {
    expect(fieldErrors({ ...field, meaning: 'money', unit }, 'int').unit).toBeDefined();
  }
});

test('a change on the same binding is reviewable, a type change needs explicit selection', () => {
  const live = [...columns, { name: 'parcels', type: 'int' }];
  const draft = createDraft(source, model, live);
  const [count, city] = draft.fields;
  if (!count || !city) throw new Error('Missing fields');
  count.unit = 'crate';
  city.description = 'Destination city';
  const ready = prepareDraft(draft, model, live);
  if (!ready) throw new Error('Missing review');
  expect(reviewFields(ready, model, live).map(item => [item.next.column, item.rebound]))
    .toEqual([['parcels', false], ['city', false]]);
  expect(createDraft(source, model, [{ name: 'parcels', type: 'double' }]).fields[0]?.column).toBe('');
});

test('the draft must fit this source, the field limit and the byte budget', () => {
  const live = [...columns, { name: 'parcels', type: 'int' }];
  const draft = createDraft(source, model, live);
  expect(prepareDraft({ ...draft, question_id: 1 }, model, live)).toBeNull();
  expect(prepareDraft({ ...draft, fields: [] }, model, live)).toBeNull();
  expect(prepareDraft({ ...draft, grain: '   ' }, model, live)).toBeNull();
  const many = Array.from({ length: 201 }, (_, i) => ({ name: String(i), type: 'int' }));
  const fields = many.map(({ name }) => ({ ...newField(name), meaning: 'quantity' as const,
    description: 'Boxes', unit: 'box' }));
  const large = { ...draft, revision: 0, fields };
  expect(prepareDraft(large, null, many)).toBeNull();
  large.fields = fields.slice(0, 50).map(field => ({ ...field, description: 'x'.repeat(1500) }));
  expect(prepareDraft(large, null, many)).toBeNull();
});

test('leaving a preview discards the receipt even when a late response ignores abort', async () => {
  const draft = sourceDraft();
  const previous = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return Response.json({ review_id: 'late', affected: [], sample: { columns: [], rows: [], truncated: false } });
  };
  try {
    const request = new AbortController();
    const response = reviewModel(draft, request.signal);
    request.abort();
    expect(await response).toBeUndefined();
    expect(calls).toEqual(['/api/v1/catalog/models/preview', '/api/v1/catalog/discard']);
  } finally {
    globalThis.fetch = previous;
  }
});

function sourceDraft() {
  const live = [...columns, { name: 'parcels', type: 'int' }];
  const draft = prepareDraft(createDraft(source, model, live), model, live);
  if (!draft) throw new Error('Missing draft');
  return draft;
}

test('approval is single use and sends only the reviewed snapshot, even on conflict', async () => {
  const draft = sourceDraft();
  const previous = globalThis.fetch;
  const calls: unknown[] = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, JSON.parse(String(options?.body))]);
    return calls.length === 1
      ? Response.json({ review_id: 'single', affected: ['Sum'], sample: { columns: ['parcels', 'city'], rows: [], truncated: false } })
      : Response.json({ code: 'conflict' }, { status: 409 });
  };
  try {
    const request = new AbortController();
    const review = await reviewModel(draft, request.signal);
    expect(review?.affected).toEqual(['Sum']);
    await expect(review?.approve()).rejects.toMatchObject({ status: 409 });
    expect(review?.approve()).toBeUndefined();
    request.abort();
    expect(calls).toEqual([
      ['/api/v1/catalog/models/preview', draft],
      ['/api/v1/catalog/models/apply', { review_id: 'single', draft }],
    ]);
  } finally {
    globalThis.fetch = previous;
  }
});

test('review shows the change, audience and affected titles as text, keeping the sample closed', () => {
  const draft = createDraft(source, model, columns);
  const field = draft.fields[0];
  if (!field) throw new Error('Missing field');
  field.column = 'verified';
  field.description = '<b>Checked</b>';
  const body = prepareDraft(draft, model, columns);
  if (!body) throw new Error('Missing draft');
  const review = createElement(ModelReview, {
    model, columns,
    proposal: {
      draft: body, affected: ['Sum <img>'], approve: () => undefined,
      sample: { columns: ['verified', 'city'], rows: [[3, 'SampleCity']], truncated: false },
    },
    back: () => undefined, approve: () => undefined,
  });
  const markup = renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, review));
  for (const part of ['parcels', 'verified', 'parcel', '&lt;b&gt;Checked&lt;/b&gt;', 'Sum &lt;img&gt;',
    t('modelsUi.sample'), t('modelsUi.audience'), t('modelsUi.impactEffect'), t('modelsUi.approveBinding')]) {
    expect(markup).toContain(part);
  }
  expect(markup).toMatch(/<button[^>]*disabled/);
  expect(markup.replace(/<[^>]*>/g, '')).toMatch(/parcels · int.*verified · int/);
  checkActions(markup);
  expect(markup).not.toMatch(/SampleCity|<img>|<b>Checked|Destination/);
});

function checkActions(markup: string) {
  const buttons = markup.match(/<button\b[^>]*>/g) ?? [];
  expect(buttons.length).toBeGreaterThan(0);
  for (const button of buttons) {
    expect(button).toContain('min-h-11');
    expect(button).toContain('min-w-11');
    expect(button).toContain('whitespace-normal');
    expect(button).toContain('max-phone:w-full');
  }
}

function editor(live?: typeof columns, status?: number, current: Model | null = model) {
  const client = new QueryClient();
  const key = ['catalog', 'model-source', current ? '2-5-7-9-3-true' : '2-5-7---'];
  if (live) client.setQueryData(key, { columns: live });
  if (status) client.getQueryCache().find({ queryKey: key })?.setState({
    status: 'error', error: new ApiError(status, null),
  });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client },
    createElement(IsRestoringProvider, { value: true },
      createElement(ModelEditor, { ...source, model: current, onCancel: () => undefined, onDone: () => undefined }))));
}

test('draft names stay distinct from types for long and mixed-direction columns', () => {
  const long = 'شحنات_' + 'district_'.repeat(6) + 'id';
  const markup = editor([{ name: 'shipment_id', type: 'bigint' }, { name: long, type: 'int' }], undefined, null);
  const text = markup.replace(/<[^>]*>/g, '');
  expect(text).toContain('shipment_id · bigint');
  expect(text).toContain(long + ' · int');
  checkActions(markup);
  checkActions(editor(columns, 503));
});

test('source states hide stale fields and a denial cannot offer a withdrawal or reveal a title', () => {
  expect(editor()).toContain('aria-busy="true"');
  expect(editor([])).toContain(t('modelsUi.noColumns'));
  const failed = editor(columns, 503);
  expect(failed).toContain(t('action.retry'));
  expect(failed).toContain(t('modelsUi.stop'));
  expect(failed).not.toContain('Parcels');
  for (const status of [401, 403, 404]) {
    const denied = editor(columns, status);
    expect(denied).toContain(t('state.not_found'));
    expect(denied).not.toMatch(/Parcels|verified|Shipments|button/);
  }
  const edit = editor(columns);
  expect(edit).toContain(t('modelsUi.selectReplacement'));
  expect(edit).toContain('verified');
  expect(edit).toContain(t('modelsUi.stop'));
  expect(edit).not.toContain('value="verified" selected');
});

test('the sample uses a single focusable scroll region with fluid columns and complete values', () => {
  const draft = sourceDraft();
  draft.fields.unshift({ label: 'Shipment', column: 'shipment_id', meaning: 'identifier', description: 'ID' });
  const sample = { columns: draft.fields.map(f => f.column), rows: [['1234567', '1234.50', 'جدة']], truncated: false };
  const markup = renderToStaticMarkup(createElement(ModelSample, {
    proposal: { draft, sample, affected: [], approve: () => undefined }, close: () => undefined,
  }));
  const region = markup.match(/<div[^>]*role="region"[^>]*>/g);
  expect(region).toHaveLength(1);
  expect(region?.[0]).toMatch(/tabindex="0"/i);
  expect(region?.[0]).toContain('overflow-x-auto');
  expect(markup).toContain('table-auto');
  expect(markup).not.toContain('table-fixed');
  expect(markup.match(/scope="col"/g)).toHaveLength(3);
  const values = Array.from(markup.matchAll(/<td\b[^>]*>(.*?)<\/td>/g), m => m[1]?.replace(/<[^>]*>/g, ''));
  expect(values).toEqual(['1234567', '1,234.50', 'جدة']);
  checkActions(markup);
});

test('cancel discards an open receipt once and prevents a delayed approval', async () => {
  const previous = globalThis.fetch;
  const calls: unknown[] = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, JSON.parse(String(options?.body))]);
    return calls.length === 1
      ? Response.json({ review_id: 'active', affected: [], sample: { columns: ['parcels', 'city'], rows: [], truncated: false } })
      : new Response(null, { status: 204 });
  };
  try {
    const request = new AbortController();
    const review = await reviewModel(sourceDraft(), request.signal);
    request.abort();
    request.abort();
    expect(review?.approve()).toBeUndefined();
    expect(calls.slice(1)).toEqual([['/api/v1/catalog/discard', { review_id: 'active' }]]);
  } finally {
    globalThis.fetch = previous;
  }
});

test('an unexpected sample is discarded before exposing any unrelated column or row', async () => {
  const previous = globalThis.fetch;
  const calls: string[] = [];
  try {
    for (const sample of [
      { columns: ['parcels', 'other'], rows: [[1, 'redacted']] },
      { columns: ['parcels', 'city'], rows: Array.from({ length: 11 }, () => [1, 'City']) },
      { columns: ['parcels', 'city'], rows: [[1, 'City', 'extra']] },
    ]) {
      globalThis.fetch = async url => {
        calls.push(String(url));
        return Response.json({ review_id: 'mismatch', affected: [], sample: { ...sample, truncated: false } });
      };
      await expect(reviewModel(sourceDraft(), new AbortController().signal)).rejects.toMatchObject({ status: 409 });
      expect(calls.pop()).toBe('/api/v1/catalog/discard');
    }
  } finally {
    globalThis.fetch = previous;
  }
});

test('a denied direct request hides the page heading but a late denial cannot close a new session', () => {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, role: 'admin', access_revision: 'next' });
  const identity = currentAccessKey(client);
  if (!identity) throw new Error('Missing session');
  const queryKey = ['catalog', 'home', identity, source];
  const content = { kind: 'edit', title: 'Shipments', model };
  client.setQueryData(queryKey, content);
  const subscription = new QueryObserver(client, {
    queryKey, queryFn: async () => content, staleTime: Infinity,
  }).subscribe(() => undefined);
  try {
    const missing = new ApiError(404, 'not_found');
    rejectModelAccess(client, 'earlier', missing);
    expect(client.getQueryData(queryKey)).toEqual(content);
    expect(rejectModelAccess(client, identity, new ApiError(409, null))).toBe(false);
    expect(client.getQueryData(queryKey)).toEqual(content);
    expect(rejectModelAccess(client, identity, missing)).toBe(true);
    expect(client.getQueryData(queryKey)).toBeNull();
  } finally {
    subscription();
  }
});
