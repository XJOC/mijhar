import { afterEach, expect, test, vi } from 'vitest';

import {
  applyMetric,
  applyModel,
  discardReview,
  listDerived,
  listMetrics,
  listModels,
  modelSourceColumns,
  placeMetric,
  previewMetric,
  previewModel,
  runDerived,
  saveDerived,
  stopModel,
} from './catalog';
import type {
  MetricDraft,
  MetricReview,
  ModelDraft,
  ModelReview,
  NewDerived,
  NewPlacement,
} from './catalogTypes';

afterEach(() => vi.unstubAllGlobals());

function stubFetch(reply?: unknown, status = reply === undefined ? 204 : 200) {
  const spy = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(new Response(JSON.stringify(reply), { status })),
  );
  vi.stubGlobal('fetch', spy);
  return spy;
}

const signal = new AbortController().signal;
const sample = { columns: ['value'], rows: [['9007199254740993.50']], truncated: false };

test('lists keep the folder and distinguish a project, a source question and a published model', async () => {
  const spy = stubFetch([]);
  await listModels(4, 7, signal);
  await listDerived(9, 7, signal);
  await listMetrics(9, 7, signal);
  expect(spy.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/catalog/models?project_id=4&folder_id=7',
    '/api/v1/catalog/questions?model_id=9&folder_id=7',
    '/api/v1/catalog/metrics?model_id=9&folder_id=7',
  ]);
  for (const [, init] of spy.mock.calls) {
    expect(init.signal).toBe(signal);
    expect(init.credentials).toBe('same-origin');
  }

  const source = { columns: [{ name: 'total', type: 'decimal' }] };
  const columns = stubFetch(source);
  expect(await modelSourceColumns(8, 4, 7, signal)).toEqual(source);
  expect(columns).toHaveBeenCalledWith(
    '/api/v1/questions?model_source_id=8&project_id=4&folder_id=7',
    expect.objectContaining({ signal }),
  );
});

function post(body: unknown) {
  return expect.objectContaining({ method: 'POST', credentials: 'same-origin', body: JSON.stringify(body) });
}

test('model preview and approval send the same draft and only approval sends the review ID', async () => {
  const draft: ModelDraft = {
    question_id: 8, project_id: 4, folder_id: 7, revision: 0,
    name: 'Shipments', description: 'Shipped orders', grain: 'One shipment',
    fields: [{ column: 'total', label: 'Gross', description: 'Before returns', meaning: 'money', unit: 'riyal' }],
  };
  const review: ModelReview = { review_id: 'model-review', affected: [], sample };
  const preview = stubFetch(review);
  expect(await previewModel(draft, signal)).toEqual(review);
  expect(preview).toHaveBeenCalledWith('/api/v1/catalog/models/preview', post(draft));
  expect(preview.mock.calls[0]?.[1].signal).toBe(signal);

  const approval = { review_id: review.review_id, draft };
  const apply = stubFetch({ id: 9, revision: 1 });
  expect((await applyModel({ ...review, draft })).revision).toBe(1);
  expect(apply).toHaveBeenCalledWith('/api/v1/catalog/models/apply', post(approval));
});

test('derived questions save stable keys and run by ID without a request body', async () => {
  const body: NewDerived = {
    model_id: 9, folder_id: 7, revision: 2, name: 'Gross',
    step: { operation: 'sum', field: 'f1', filter_field: 'f2', filter_value: 'East' },
  };
  const save = stubFetch({ id: 42 });
  const saved = await saveDerived(body);
  expect(save).toHaveBeenCalledWith('/api/v1/catalog/questions', post(body));

  const run = stubFetch(sample);
  expect(await runDerived(saved.id, signal)).toEqual(sample);
  expect(run).toHaveBeenCalledWith('/api/v1/catalog/questions/42/run', post(undefined));
  expect(run.mock.calls[0]?.[1].signal).toBe(signal);
});

test('metric impact preserves exact amounts and missing values and is never sent back on apply', async () => {
  const draft: MetricDraft = {
    id: 14, revision: 3, model_id: 9, name: 'Net',
    formula: { unit: 'riyal', gross: 'f1', returns: 'f3', discounts: 'f4' },
  };
  const review: MetricReview = {
    review_id: 'metric-review',
    uses: [{ widget_id: 8, dashboard: 'Sales', scope: 'East', after: '9007199254740993.50' }],
  };
  const preview = stubFetch(review);
  expect(await previewMetric(draft, signal)).toEqual(review);
  expect(preview).toHaveBeenCalledWith('/api/v1/catalog/metrics/preview', post(draft));
  expect(preview.mock.calls[0]?.[1].signal).toBe(signal);

  const approval = { review_id: review.review_id, draft };
  const apply = stubFetch({ ...draft, revision: 4 });
  expect((await applyMetric({ ...review, draft })).revision).toBe(4);
  expect(apply).toHaveBeenCalledWith('/api/v1/catalog/metrics/apply', post(approval));
});

test('placement posts the reviewed revision and bindings to the private dashboard', async () => {
  const body: NewPlacement = {
    metric_id: 14, revision: 4, dashboard_id: 5, tab_id: 3, title: 'Net sales',
    bindings: { branch_field: 'f2', branch_value: 'East', date_field: 'f5', from: 'start', to: 'end' },
  };
  const spy = stubFetch({ widget_id: 91 });
  expect(await placeMetric(body)).toEqual({ widget_id: 91 });
  expect(spy).toHaveBeenCalledWith('/api/v1/catalog/place', post(body));
});

test('stopping a revision and discarding a review accept empty 204 responses', async () => {
  const spy = stubFetch();
  const stop = { id: 9, revision: 1 };
  const review = { review_id: 'unused' };
  expect(await stopModel(stop)).toBeUndefined();
  expect(await discardReview(review)).toBeUndefined();
  expect(spy).toHaveBeenNthCalledWith(1, '/api/v1/catalog/models/stop', post(stop));
  expect(spy).toHaveBeenNthCalledWith(2, '/api/v1/catalog/discard', post(review));
});

test('closing a preview never echoes sample rows, impact or model details', async () => {
  const spy = stubFetch();
  const review: ModelReview = { review_id: 'r', affected: ['Revenue'], sample };
  const model = { id: 9, revision: 3, question_id: 8, active: true };
  await discardReview(review);
  await stopModel(model);
  expect(spy).toHaveBeenNthCalledWith(1, '/api/v1/catalog/discard', post({ review_id: 'r' }));
  expect(spy).toHaveBeenNthCalledWith(2, '/api/v1/catalog/models/stop', post({ id: 9, revision: 3 }));
});

test('a revoked or stale derived question propagates the failure without a fallback run', async () => {
  const spy = stubFetch({ code: 'conflict' }, 409);
  await expect(runDerived(42)).rejects.toMatchObject({ status: 409, code: 'conflict' });
  expect(spy).toHaveBeenCalledTimes(1);
});
