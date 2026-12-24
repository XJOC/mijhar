import { IsRestoringProvider, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';

import type { Impact, Metric, MetricDraft, Model, ModelField } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { watchBoardLink } from '../dashboards/boardJumpAccess';
import { MetricEditor, MetricForm, MetricImpact } from './MetricEditor';
import { MetricList, Metrics } from './Metrics';
import { changeField, forgetMetricResults, formulaIssue, moneyFields, readImpact } from './metricDraft';

const metric: Metric = {
  id: 12, model_id: 4, revision: 1, name: 'Net',
  formula: { gross: 'a', returns: 'b', unit: 'riyal' },
};
const draft = { ...metric, formula: { ...metric.formula, discounts: 'c' } };

function field(key: string, unit = 'riyal', meaning: ModelField['meaning'] = 'money'): ModelField {
  return { key, unit, meaning, label: key.toUpperCase(), column: 'source_' + key, description: '', data_type: 'decimal', stamp: 'hidden' };
}

const fields = [field('a'), field('b'), field('c'), field('d', 'halala')];

test('riyal gross cannot subtract halala returns or discounts', () => {
  expect(formulaIssue({ ...metric.formula, returns: 'd' }, fields)).toBe('unitMismatch');
  expect(formulaIssue({ ...metric.formula, discounts: 'd' }, fields)).toBe('unitMismatch');
  expect(formulaIssue(draft.formula, fields)).toBeNull();
});

test('only unique, approved money keys can contribute and no amount is subtracted twice', () => {
  expect(moneyFields([...fields, field('x', 'kg', 'quantity'), field('y', 'unknown')])).toEqual(fields);
  expect(formulaIssue(metric.formula, [field('a'), field('B')])).toBe('missingField');
  expect(formulaIssue(metric.formula, [...fields, field('b')])).toBe('missingField');
  expect(formulaIssue({ ...metric.formula, discounts: 'a' }, fields)).toBe('repeatedField');
  expect(formulaIssue({ ...metric.formula, returns: 'a' }, fields)).toBe('repeatedField');
});

test('gross determines the unit and an omitted discount does not send an empty key', () => {
  const next = changeField(draft.formula, 'discounts', '', fields);
  expect(next).toStrictEqual(metric.formula);
  expect(changeField(next, 'gross', 'd', fields).unit).toBe('halala');
  expect(draft.formula.discounts).toBe('c');
});

const uses: Impact[] = [
  { widget_id: 7, dashboard: 'Sales', scope: 'Dec', before: '19000', after: '18000', delta: '-1000' },
  { widget_id: 8, dashboard: 'Branches', scope: 'Riyadh', before: '11200', after: '10600', delta: '-600' },
];

afterEach(() => vi.unstubAllGlobals());

function responses() {
  const request = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
  vi.stubGlobal('fetch', request);
  return request;
}

function preview() {
  return Response.json({ review_id: 'one', uses });
}

test('opening the approved definition releases its review without exposing an apply action', async () => {
  const request = responses().mockResolvedValueOnce(preview()).mockResolvedValueOnce(new Response(null, { status: 204 }));
  const result = await readImpact(metric, false, new AbortController().signal);
  expect(result?.uses.map(use => use.before)).toEqual(['19000', '11200']);
  expect(result?.decision).toBeNull();
  expect(request).toHaveBeenLastCalledWith('/api/v1/catalog/discard', expect.objectContaining({ body: '{"review_id":"one"}' }));
});

test('the exact reviewed draft can be published once, without sending dashboard values or discarding it afterwards', async () => {
  const request = responses().mockResolvedValueOnce(preview()).mockResolvedValueOnce(Response.json({ ...draft, revision: 2 }));
  const controller = new AbortController();
  const result = await readImpact(draft, true, controller.signal);
  const saving = result?.decision?.apply();
  expect(await result?.decision?.apply()).toBeUndefined();
  expect(await saving).toEqual({ ...draft, revision: 2 });
  controller.abort();
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenLastCalledWith('/api/v1/catalog/metrics/apply', expect.objectContaining({
    body: JSON.stringify({ review_id: 'one', draft }),
  }));
});

test('cancelling a proposed change releases it once and prevents publication', async () => {
  const request = responses().mockResolvedValueOnce(preview()).mockResolvedValueOnce(new Response(null, { status: 204 }));
  const controller = new AbortController();
  const result = await readImpact(draft, true, controller.signal);
  await result?.decision?.cancel();
  controller.abort();
  expect(await result?.decision?.apply()).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenLastCalledWith('/api/v1/catalog/discard', expect.objectContaining({ body: '{"review_id":"one"}' }));
});

test('a delayed response after leaving the model cannot reveal any impacts', async () => {
  const request = responses().mockResolvedValueOnce(preview()).mockResolvedValueOnce(new Response(null, { status: 204 }));
  const controller = new AbortController();
  const pending = readImpact(draft, true, controller.signal);
  controller.abort();
  expect(await pending).toBeUndefined();
  expect(request.mock.calls.map(([path]) => path)).toEqual(['/api/v1/catalog/metrics/preview', '/api/v1/catalog/discard']);
});

test('an impact conflict consumes the decision and requires a new reading', async () => {
  const request = responses().mockResolvedValueOnce(preview()).mockResolvedValueOnce(new Response(null, { status: 409 }));
  const result = await readImpact(draft, true, new AbortController().signal);
  await expect(result?.decision?.apply()).rejects.toMatchObject({ status: 409 });
  expect(await result?.decision?.apply()).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(2);
});

test('stopping a pending decision releases its receipt and it cannot be revived by another session', async () => {
  const request = responses().mockResolvedValueOnce(preview()).mockResolvedValueOnce(new Response(null, { status: 204 }));
  const controller = new AbortController();
  const result = await readImpact(draft, true, controller.signal);
  controller.abort();
  expect(await result?.decision?.apply()).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1]?.[0]).toBe('/api/v1/catalog/discard');
});

test('a failed shared reading never returns partial results, retry asks for the same definition', async () => {
  const request = responses().mockResolvedValueOnce(Response.json({ uses }, { status: 500 }))
    .mockResolvedValueOnce(preview()).mockResolvedValueOnce(new Response(null, { status: 204 }));
  const controller = new AbortController();
  await expect(readImpact(metric, false, controller.signal)).rejects.toMatchObject({ status: 500 });
  expect((await readImpact(metric, false, controller.signal))?.uses).toEqual(uses);
  expect(request.mock.calls[1]?.[1].body).toEqual(request.mock.calls[0]?.[1].body);
});

test('new metrics can be published without existing placements', async () => {
  const fresh: MetricDraft = { name: 'New', model_id: 4, revision: 0, formula: metric.formula };
  const request = responses().mockResolvedValueOnce(Response.json({ review_id: 'new', uses: [] }))
    .mockResolvedValueOnce(Response.json({ ...fresh, id: 34, revision: 1 }));
  const reading = await readImpact(fresh, true, new AbortController().signal);
  expect(reading?.uses).toEqual([]);
  expect((await reading?.decision?.apply())?.id).toBe(34);
  expect(request.mock.calls[0]?.[1].body).toBe(JSON.stringify(fresh));
  expect(request.mock.calls[1]?.[1].body).toBe(JSON.stringify({ review_id: 'new', draft: fresh }));
});

const model: Model = {
  id: 4, question_id: 2, project_id: 7, revision: 1, active: true,
  definition: { name: 'Sales', description: '', grain: 'Day', row_stamp: 'stamp', fields },
};
function list(admin: boolean, items: Metric[], source = model) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MetricList model={source} items={items} admin={admin} focus={() => undefined} select={() => undefined} />
    </QueryClientProvider>,
  );
}

test('authors can place a published metric but only administrators can edit or create', () => {
  const author = list(false, [metric]);
  expect(author).toContain(metric.name);
  expect(author).toContain(t('metricsUi.place'));
  expect(author).toContain(t('money.riyal'));
  expect(author).not.toContain(t('metricsUi.edit'));
  expect(author).not.toContain(t('metricsUi.create'));
  expect(author).not.toContain('source_a');
  const admin = list(true, [metric]);
  expect(admin).toContain(t('metricsUi.edit'));
  expect(admin).toContain(t('metricsUi.create'));
  expect(list(false, [])).toContain(t('metricsUi.empty'));
  expect(list(true, [])).toContain(t('metricsUi.emptyAdmin'));
});

test('an inactive model, unavailable amount or unsupported numeric type cannot start a placement', () => {
  const client = new QueryClient();
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}><Metrics model={{ ...model, active: false }} folderId={1} admin /></QueryClientProvider>,
  );
  expect(html).toContain(t('metricsUi.inactive'));
  expect(html).not.toContain(metric.name);
  const source = { ...model, definition: { ...model.definition, fields: [field('a'), field('b', 'halala')] } };
  expect(list(true, [metric], source)).not.toContain(t('metricsUi.place'));
  expect(list(true, [metric], source)).toContain(t('metricsUi.needMoney'));
  expect(moneyFields(['double', 'float', 'text', 'year'].map(data_type => ({ ...field('a'), data_type })))).toEqual([]);
});

const stopped: Metric = { ...metric, active: false, revision: 2 };

test('a withdrawn metric is hidden from authors and only offers editing to publishers', () => {
  const author = list(false, [stopped]);
  expect(author).not.toContain(stopped.name);
  expect(author).toContain(t('metricsUi.empty'));
  expect(list(false, [stopped, { ...metric, id: 13, name: 'Published' }])).toContain('Published');
  const admin = list(true, [stopped]);
  expect(admin).toContain(t('metricStatus.stoppedVersion'));
  expect(admin).toContain(t('metricsUi.edit'));
  expect(admin).not.toContain(t('metricsUi.place'));
  expect(admin).not.toContain(t('metricsUi.revision'));
});

function editor(item: Metric) {
  return renderToStaticMarkup(
    <MetricEditor model={model} metric={item} saved={false} onBack={() => undefined}
      onFailure={() => undefined} onSaved={() => undefined} />,
  );
}

test('a stopped metric opens directly for review even with an unchanged formula', () => {
  const html = editor(stopped);
  expect(html).toContain(t('metricStatus.preview'));
  expect(html).not.toContain('disabled=""');
  expect(html).not.toContain('>' + t('metricStatus.confirm') + '</button>');
});

test('a missing required or optional amount must be resolved explicitly before review', () => {
  for (const part of ['gross', 'returns', 'discounts'] as const) {
    const broken = { ...stopped, formula: { ...stopped.formula, [part]: 'removed' } };
    expect(list(true, [broken])).toContain(t('metricsUi.edit'));
    expect(list(true, [broken])).not.toContain(t('metricsUi.place'));
    const html = editor(broken);
    expect(html).toContain(t('metricStatus.missing'));
    expect(html).toMatch(/<button[^>]*disabled=""/);
    const repaired = changeField(broken.formula, part, part === 'discounts' ? '' : 'c', fields);
    expect(form({ ...broken, formula: repaired }, broken)).not.toMatch(/<button[^>]*disabled=""/);
  }
});

test('preview and reapproval send the same revision and formula without the output flag', async () => {
  const { revision } = stopped;
  const expected = { ...metric, revision };
  const request = responses().mockResolvedValueOnce(Response.json({ review_id: 'again', uses: [] }))
    .mockResolvedValueOnce(Response.json({ ...metric, revision: revision + 1 }));
  const reading = await readImpact(stopped, true, new AbortController().signal);
  expect((await reading?.decision?.apply())?.revision).toBe(3);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[0]?.[1].body).toBe(JSON.stringify(expected));
  expect(request.mock.calls[1]?.[1].body).toBe(JSON.stringify({ review_id: 'again', draft: expected }));
});

function form(value: MetricDraft, current: Metric | null = metric, options = fields) {
  return renderToStaticMarkup(
    <MetricForm metric={current} draft={value} fields={options}
      setDraft={() => undefined} preview={() => undefined} back={() => undefined} />,
  );
}

test('only a changed, named, unit-consistent draft enables preview, without displaying column identifiers', () => {
  expect(form(draft)).toContain(t('metricsUi.previewDiscounts'));
  expect(form(draft)).not.toContain('disabled=""');
  expect(form(draft)).not.toContain('source_b');
  expect(form(metric)).toContain('disabled=""');
  expect(form({ ...draft, name: '  ' }, null)).toContain('disabled=""');
  expect(form({ ...draft, name: 'a'.repeat(121) })).toContain(t('metricsUi.invalidName'));
  const mismatch = form({ ...draft, formula: { ...draft.formula, returns: 'd' } });
  expect(mismatch).toContain(t('metricsUi.unitMismatch'));
  expect(mismatch).toContain('disabled=""');
  const switched = { ...draft, formula: { gross: 'd', returns: 'e', unit: 'halala' } };
  const options = [...fields, field('e', 'halala')];
  expect(form(switched, metric, options)).toContain(t('metricsUi.fixedUnit'));
  expect(form(switched, null, options)).not.toContain('disabled=""');
});

function impact(items: Impact[], proposed: boolean) {
  return renderToStaticMarkup(<MetricImpact uses={items} proposed={proposed} unit="riyal" />);
}

test('a branch and the two ends of its period each keep their own direction', () => {
  const scoped = (scope: string) => impact([{ widget_id: 1, dashboard: 'A', scope }], false).match(/<\/h3><p[^>]*>(.*?)<\/p>/)?.[1];
  const dates = ' · <bdi dir="ltr">2026-12-01</bdi> – <bdi dir="ltr">2026-12-05</bdi>';
  expect(scoped('الرياض · 2026-12-01 – 2026-12-05')).toBe(`<bdi>الرياض</bdi>${dates}`);
  expect(scoped('* · 2026-12-01 – 2026-12-05')).toBe(`<bdi>${t('metricsUi.allBranches')}</bdi>${dates}`);
  expect(scoped('* · … – 2026-12-05')).toContain('<bdi dir="ltr">…</bdi> – ');
  // The server quotes a name that holds its separator, with a period after it or without.
  expect(scoped('“A · B – C” · 2026-12-01 – 2026-12-05')).toBe(`<bdi>“A · B – C”</bdi>${dates}`);
  expect(scoped('“A · B – C”')).toBe('<bdi>“A · B – C”</bdi>');
});

test('an unavailable previous amount is distinct from zero and a scope without rows', () => {
  const use = { widget_id: 7, dashboard: 'Sales', scope: '*' };
  const render = (item: Impact) => renderToStaticMarkup(<MetricImpact uses={[item]} proposed stopped unit="riyal" />);
  const html = render({ ...use, after: '0' });
  expect(html).toContain(t('metricStatus.beforeUnavailable'));
  expect(html).toContain('>0<');
  expect(html).not.toContain(t('metricsUi.noRows'));
  expect(render(use)).toContain(t('metricsUi.noRows'));
  expect(render({ ...use, before: '99', delta: '-99' })).not.toContain('>99<');
  expect(impact([use], true)).not.toContain(t('metricStatus.beforeUnavailable'));
});

test('approved amounts precede the proposed values for each scope without a combined total', () => {
  const approved = impact(uses, false);
  expect(approved).toContain('19,000');
  expect(approved).toContain('11,200');
  expect(approved).not.toContain('10,600');
  expect(approved).not.toContain(t('metricsUi.down'));
  const review = impact(uses, true);
  const texts = ['Sales', 'Dec', '19,000', '18,000', '1,000', 'Branches', 'Riyadh', '11,200', '10,600', '600'];
  let index = -1;
  for (const label of texts) {
    const next = review.indexOf('>' + label + '<', index + 1);
    expect(next).toBeGreaterThan(index);
    index = next;
  }
  expect(review).toContain(t('metricsUi.down'));
  expect(review).not.toContain('30,200');
});

test('preserves exact decimals, genuine zero, no change and no rows as distinct outcomes', () => {
  const use = { widget_id: 1, dashboard: 'A', scope: '*' };
  const html = impact([{ ...use, before: '0', after: '9007199254740993.50', delta: '9007199254740993.50' }], true);
  expect(html).toContain('9,007,199,254,740,993.50');
  expect(html).toContain('>0<');
  expect(html).toContain(t('metricsUi.up'));
  expect(html).toContain(t('metricsUi.allBranches'));
  expect(impact([{ ...use, before: '0.00', after: '0.00', delta: '0.00' }], true)).toContain(t('metricsUi.equal'));
  const empty = impact([use], true);
  expect(empty).toContain(t('metricsUi.noRows'));
  expect(empty).not.toContain('>0<');
  expect(empty).not.toContain(t('metricsUi.equal'));
  expect(impact([], true)).toContain(t('metricsUi.noUses'));
});
test('a role change during review cancels the decision even when the same administrator returns', async () => {
  const client = new QueryClient();
  const admin = { id: 3, role: 'admin', access_revision: 'initial' };
  client.setQueryData(ME_QUERY_KEY, admin);
  const request = responses().mockResolvedValueOnce(preview()).mockResolvedValueOnce(new Response(null, { status: 204 }));
  const watch = watchBoardLink(client);
  if (!watch) throw new Error('Expected signed-in user');
  const decision = await readImpact(draft, true, watch.signal);
  client.setQueryData(ME_QUERY_KEY, { ...admin, role: 'viewer' });
  client.setQueryData(ME_QUERY_KEY, admin);
  expect(await decision?.decision?.apply()).toBeUndefined();
  expect(request.mock.calls.map(([url]) => url)).toEqual(['/api/v1/catalog/metrics/preview', '/api/v1/catalog/discard']);
  watch.close();
});

test('after publishing, forget all filters of each affected card and its board but keep unrelated results', () => {
  const client = new QueryClient();
  for (const id of [7, 8, 9]) {
    client.setQueryData(['dashboards', id], { widgets: [{ id }] });
    client.setQueryData(['dashboards', id, 'peek'], { widgets: [{ id }] });
    for (const month of [11, 12]) client.setQueryData(['widgets', id, 'run', { month }], 'old');
  }
  forgetMetricResults(client, uses);
  for (const id of [7, 8, 9]) {
    const remaining = id === 9 ? 2 : 0;
    expect(client.getQueriesData({ queryKey: ['widgets', id] })).toHaveLength(remaining);
    expect(client.getQueriesData({ queryKey: ['dashboards', id] })).toHaveLength(remaining);
  }
});

test('a revoked or failed list hides an earlier success and exposes no actions for that metric', () => {
  const client = new QueryClient();
  const key = ['catalog', 'metrics', model.id, model.revision, 1, true];
  const render = () => renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <IsRestoringProvider value><Metrics model={model} folderId={1} admin /></IsRestoringProvider>
    </QueryClientProvider>,
  );
  expect(render()).toContain('aria-busy="true"');
  client.setQueryData(key, [metric]);
  expect(render()).toContain(metric.name);
  for (const status of [404, 409, 503]) {
    client.getQueryCache().find({ queryKey: key })?.setState({ status: 'error', error: new ApiError(status, null) });
    const html = render();
    expect(html).not.toContain(metric.name);
    expect(html).not.toContain(t('metricsUi.edit'));
    expect(html).toContain(t('action.retry'));
  }
});
