import { IsRestoringProvider, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { Model, ModelField, ModelStep } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { accessDenied, accessKey, trackAccess } from '../../api/session';
import type { Me, QueryResult, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { DerivedForm } from './DerivedForm';
import { DerivedAnswer, DerivedQuestions, revealControl } from './DerivedQuestions';
import { canSum, derivedRequest, newDerived, readStep, resultState } from './derived';

const parcels: ModelField = {
  key: 'f1', label: 'الطرود', column: 'parcels', data_type: 'int', meaning: 'quantity',
  unit: 'طرد', description: 'عدد الطرود <b>لكل شحنة</b>', stamp: 'private-stamp',
};
const city: ModelField = {
  key: 'f2', label: 'المدينة', column: 'city', data_type: 'varchar', meaning: 'dimension',
  description: 'مدينة التسليم', stamp: 'city-stamp',
};
const id: ModelField = { ...city, key: 'f3', label: 'الشحنة', column: 'shipment_id', data_type: 'int', meaning: 'identifier' };

function shipments(fields: ModelField[], revision = 1): Model {
  return {
    id: 7, project_id: 2, question_id: 8, revision, active: true,
    definition: { name: 'الشحنات', grain: 'كل صف شحنة مكتملة', description: 'شحنات اليوم', row_stamp: 'row-stamp', fields },
  };
}

const model = shipments([id, city, parcels]);
const sum: ModelStep = { operation: 'sum', field: 'f1' };
const count: ModelStep = { operation: 'count', filter_field: 'f2', filter_value: 'جدة' };

test('a matching label, type or position cannot replace a missing key, while the city count stays independent', () => {
  const replacement = { ...parcels, column: 'verified', stamp: 'reviewed' };
  const missing = shipments([id, city, { ...replacement, key: 'f4' }]);
  expect(readStep(model, sum)?.field).toBe(parcels);
  expect(readStep(missing, sum)).toBeNull();
  expect(readStep(missing, count)?.filter).toBe(city);
  expect(readStep(shipments([parcels]), count)).toBeNull();
  const reviewed = shipments([replacement, id, city], 2);
  expect(readStep(reviewed, sum)?.field).toBe(replacement);
  expect(readStep(reviewed, count)?.filter).toBe(city);
  expect(readStep({ ...reviewed, active: false }, count)).toBeNull();
});

test('saving sends only the model revision, destination, name and approved step', () => {
  const body = { model_id: 7, revision: 1, folder_id: 5, name: 'جدة' };
  expect(newDerived(model, 5, ' جدة ', count)).toEqual({ ...body, step: count });
  expect(newDerived(model, 5, 'جدة', sum)).toEqual({ ...body, step: sum });
  expect(newDerived(model, 5, '   ', sum)).toBeNull();
  expect(newDerived(model, 5, 'جدة', { operation: 'count' })?.step).toEqual({ operation: 'count' });
  expect(newDerived({ ...model, active: false }, 5, 'جدة', sum)).toBeNull();
});

test('only approved numeric quantities or amounts can be summed', () => {
  expect(model.definition.fields.filter(canSum)).toEqual([parcels]);
  expect(canSum({ ...parcels, meaning: 'money', unit: 'riyal', data_type: 'decimal' })).toBe(true);
  expect(canSum({ ...parcels, data_type: 'text' })).toBe(false);
  for (const field of [id.key, city.key, parcels.column, '', undefined]) {
    expect(newDerived(model, 5, 'Sum', { operation: 'sum', field })).toBeNull();
  }
});

test('a broken or malformed condition never becomes an unfiltered result', () => {
  for (const step of [
    { ...count, field: parcels.key }, { ...count, filter_field: undefined }, { ...count, filter_value: undefined },
    { ...count, filter_value: '  ' }, { ...count, filter_field: city.column }, { ...count, filter_value: '{{city}}' },
    { ...count, filter_value: 'a'.repeat(501) }, { ...count, filter_field: id.key },
  ]) {
    expect(newDerived(model, 5, 'City', step)).toBeNull();
  }
  const day = { ...city, meaning: 'date' as const, data_type: 'date' };
  expect(newDerived(shipments([day]), 5, 'Date', { ...count, filter_value: '2026-02-29' })).toBeNull();
  expect(newDerived(model, 5, 'ID', { ...count, filter_field: id.key, filter_value: '0' })).not.toBeNull();
});

function result(value: string | number | null): QueryResult {
  return { columns: ['value'], rows: [[value]], truncated: false };
}

test('loading, revocation and a broken link all take precedence over a previous number', () => {
  const last = result(17);
  expect(resultState(last, null, false)).toEqual({ kind: 'value', value: '17' });
  expect(resultState(last, null, true)).toEqual({ kind: 'loading' });
  expect(resultState(last, new ApiError(409, 'conflict'), false)).toEqual({ kind: 'broken' });
  for (const [status, code] of [[401, 'unauthenticated'], [403, 'forbidden'], [404, 'not_found']] as const) {
    expect(resultState(last, new ApiError(status, code), false)).toEqual({ kind: 'unavailable' });
  }
  expect(resultState(last, new Error('offline'), false).kind).toBe('error');
  expect(resultState(result(2), null, false)).toEqual({ kind: 'value', value: '2' });
  expect(resultState(result(15), null, false)).toEqual({ kind: 'value', value: '15' });
});

test('preserves decimal precision and actual zero, with no fallback for NULL, empty or partial runs', () => {
  expect(resultState(result('9007199254740993.50'), null, false)).toEqual({ kind: 'value', value: '9,007,199,254,740,993.50' });
  expect(resultState(result(0), null, false)).toEqual({ kind: 'value', value: '0' });
  expect(resultState(result(null), null, false)).toEqual({ kind: 'empty' });
  expect(resultState({ ...result(0), rows: [] }, null, false)).toEqual({ kind: 'empty' });
  expect(resultState({ ...result(17), truncated: true }, null, false).kind).toBe('error');
});

test('a stopped model or a pending list renders no fields, saved names or form', () => {
  for (const active of [true, false]) {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <DerivedQuestions model={{ ...model, active }} folderId={5} />
      </QueryClientProvider>,
    );
    expect(html).not.toMatch(/الشحنة|المدينة|الطرود|<form/);
    expect(html.includes('aria-busy="true"')).toBe(active);
  }
});

test('the author sees the destination and only approved sum choices, without exposing raw metadata', () => {
  const html = renderToStaticMarkup(
    <DerivedForm model={model} folderId={5} destination="العمليات" onSave={() => undefined} pending={false} error={null} />,
  );
  expect(html).toContain('العمليات');
  expect(html).toContain(t('question.save'));
  expect(html).toContain(t('builder.fn.count'));
  expect(html).toContain('الطرود');
  expect(html).toContain('طرد');
  expect(html).not.toMatch(/private-stamp|row-stamp|shipment_id|parcels|SQL|<a /);
});

test('the form keeps native tab order and exposes the full destination and timing at save', () => {
  const destination = 'الشحنات المكتملة بعد المراجعة اليومية – ' + 'West04'.repeat(8);
  const html = renderToStaticMarkup(
    <DerivedForm model={model} folderId={5} destination={destination} onSave={() => undefined} pending={false} error={null} />,
  );
  const controls = [...html.matchAll(/<(input|select|button)\b[^>]*>/g)];
  expect(controls.map((match) => match[1])).toEqual(['input', 'select', 'select', 'button']);
  for (const [tag] of controls) {
    expect(tag).not.toMatch(/\s(?:tabindex|disabled)=/i);
    expect(tag).toContain('min-h-11');
    expect(tag).toContain('min-w-11');
    expect(tag).toContain('scroll-mb-3');
    expect(tag).toContain('max-phone:scroll-mt-16');
    expect(tag).toContain('max-[320px]:scroll-mt-28');
  }
  const save = controls.at(-1)?.[0] ?? '';
  expect(save).toContain('type="submit"');
  expect(save).toContain('max-phone:w-full');
  const summary = save.match(/aria-describedby="([^"]+)"/)?.[1];
  expect(summary).toBeTruthy();
  const details = html.slice(html.indexOf('id="' + summary + '"'), html.indexOf(save));
  expect(details).toMatch(/<bdi class="[^"]*wrap-anywhere[^"]*">/);
  expect(details).toContain(destination);
  expect(details).toContain(t('derivedUi.saveNote'));
});

test('visible keyboard focus reveals the nearest edge without shifting the page on pointer focus', () => {
  const moves: (boolean | ScrollIntoViewOptions | undefined)[] = [];
  let keyboard = false;
  const control = {
    matches: ((selector: string) => keyboard && selector === ':focus-visible') as HTMLElement['matches'],
    scrollIntoView: (options?: boolean | ScrollIntoViewOptions) => { moves.push(options); },
  };
  revealControl(control);
  expect(moves).toEqual([]);
  keyboard = true;
  revealControl(control);
  expect(moves).toEqual([{ block: 'nearest', inline: 'nearest' }]);
});

const author: Me = { id: 4, name: '', role: 'viewer', email: '', access_revision: 'one' };
const identity = accessKey(author);
const tree: WorkspaceTree = {
  projects: [{ id: 5, name: 'العمليات', path_only: false, can_build: true, dashboards: [], folders: [] }],
  databases: [{ id: 2, name: 'Orders', is_active: true, kind: 'mysql', builder_only: true, field_scope: 'all' }],
};
const question = { id: 1, name: 'مجموع <b>الطرود</b>', step: sum, model_id: 7, folder_id: 5 };

function withSession() {
  const client = new QueryClient();
  trackAccess(client);
  client.setQueryData(ME_QUERY_KEY, author);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  return client;
}

function list(items: typeof question[], status?: number, workspace = tree) {
  const client = withSession();
  client.setQueryData(WORKSPACE_TREE_KEY, workspace);
  const queryKey = ['catalog', 'derived', identity, 5, 7, 1];
  client.setQueryData(queryKey, items);
  if (status) client.getQueryCache().find({ queryKey })?.setState({ status: 'error', error: new ApiError(status, null) });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <IsRestoringProvider value><DerivedQuestions model={model} folderId={5} /></IsRestoringProvider>
    </QueryClientProvider>,
  );
}

test('list failures replace saved names and an empty list invites the first question', () => {
  expect(list([question])).toContain('مجموع &lt;b&gt;الطرود&lt;/b&gt;');
  expect(list([])).toContain(t('derivedUi.emptyList'));
  expect(list([])).toContain(t('derivedUi.new'));
  expect(list([question], 503)).toContain(t('action.retry'));
  expect(list([question], 409)).toContain(t('derivedUi.broken'));
  for (const status of [401, 403, 404, 409, 503]) {
    expect(list([question], status)).not.toMatch(/الطرود|<select|<form/);
  }
});

test('a mismatched source, destination or limited field grant cannot expose a question', () => {
  const hidden = list([question], 404);
  expect(list([{ ...question, model_id: 8 }])).toBe(hidden);
  expect(list([{ ...question, folder_id: 9 }])).toBe(hidden);
  expect(list([question], undefined, { ...tree, projects: [] })).toBe(hidden);
  expect(list([question], undefined, {
    ...tree, databases: tree.databases.map((db) => ({ ...db, field_scope: 'selected' })),
  })).toBe(hidden);
});

function answer(step: ModelStep, state: ReturnType<typeof resultState>) {
  const fields = readStep(model, step);
  if (!fields) throw new Error('Invalid fixture');
  const saved = { ...question, step, name: step.operation === 'count' ? 'شحنات الفرع' : question.name };
  return renderToStaticMarkup(<DerivedAnswer question={saved} fields={fields} result={state} rerun={() => undefined} />);
}

test('results identify the saved calculation and unit without a fallback number or access to other channels', () => {
  const html = answer(sum, resultState(result(17), null, false));
  expect(html).toContain('مجموع &lt;b&gt;الطرود&lt;/b&gt;');
  expect(html).toContain('>17<');
  expect(html).toContain('>طرد<');
  expect(html).not.toMatch(/<a |SQL|stamp|parcels/);
  const stopped = answer(sum, resultState(result(17), new ApiError(409, 'conflict'), false));
  expect(stopped).toContain(t('action.retry'));
  expect(stopped).not.toMatch(/>17<|>0</);
  const other = answer(count, resultState(result(2), null, false));
  expect(other).toContain('جدة');
  expect(other).toContain('>2<');
  expect(other).not.toContain('طرد');
  expect(answer(sum, resultState(result(15), null, false))).toContain('>15<');
  expect(answer(sum, resultState(result(null), null, false))).toContain(t('derivedUi.emptyResult'));
  expect(answer(sum, resultState(result(17), null, true))).not.toContain('>17<');
  expect(answer(sum, resultState(result(17), new ApiError(404, null), false))).not.toMatch(/الطرود|>17<|<button/);
});

test('a late run or a superseded denial cannot overwrite a new session', async () => {
  const client = withSession();
  const signal = new AbortController().signal;
  const pending = derivedRequest(client, identity, signal, async () => result(17));
  const oldDenial = derivedRequest(client, identity, signal, async () => { throw new ApiError(404, null); });
  client.setQueryData(ME_QUERY_KEY, { ...author, access_revision: 'two' });
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  await expect(oldDenial).rejects.toMatchObject({ name: 'AbortError' });
  expect(accessDenied()).toBe(false);
  client.clear();
});

test('leaving a question also discards an already sent save receipt', async () => {
  const client = withSession();
  const controller = new AbortController();
  const saving = derivedRequest(client, identity, controller.signal, async () => question);
  controller.abort();
  await expect(saving).rejects.toMatchObject({ name: 'AbortError' });
  client.clear();
});

test('a 404 from the current request clears parent data and all older results', async () => {
  const client = withSession();
  client.setQueryData(['catalog', 'home'], model);
  client.setQueryData(['catalog', 'derived', 'run'], result(17));
  try {
    await expect(derivedRequest(client, identity, new AbortController().signal, async () => {
      throw new ApiError(404, 'not_found');
    })).rejects.toMatchObject({ status: 404 });
    expect(accessDenied()).toBe(true);
    expect(client.getQueriesData({ queryKey: ['catalog'] })).toEqual([]);
  } finally {
    client.clear();
  }
});

test('a description or a display label can change without authorizing a different key or a draft revision', () => {
  const renamed = { ...parcels, label: 'بعد التدقيق', description: 'Approved' };
  const updated = shipments([renamed], 3);
  expect(readStep(updated, sum)?.field).toBe(renamed);
  expect(newDerived(updated, 5, 'Total', sum)).toMatchObject({ revision: 3, step: sum });
  expect(newDerived(shipments([renamed], 0), 5, 'Draft', sum)).toBeNull();
  expect(readStep(shipments([parcels, renamed]), sum)).toBeNull();
  expect(readStep(shipments([{ ...renamed, meaning: 'identifier' }]), sum)).toBeNull();
  expect(canSum({ ...renamed, unit: '   ' })).toBe(false);
  expect(canSum({ ...renamed, meaning: 'money', unit: 'box' })).toBe(false);
});

test('only a single aggregate is shown, with its approved currency and exact amount', () => {
  const money: ModelField = { ...parcels, data_type: 'decimal', meaning: 'money', unit: 'riyal' };
  const fields = readStep(shipments([money]), sum);
  if (!fields) throw new Error('Invalid fixture');
  const html = renderToStaticMarkup(
    <DerivedAnswer question={question} fields={fields} result={resultState(result('1234.50'), null, false)}
      rerun={() => undefined} />,
  );
  expect(html).toContain('1,234.50');
  expect(html).toContain(t('money.riyal'));
  expect(resultState({ ...result(17), columns: ['wrong'] }, null, false).kind).toBe('error');
  expect(resultState({ ...result(17), rows: [[17], [15]] }, null, false).kind).toBe('error');
  expect(resultState(result('unknown'), null, false).kind).toBe('error');
});
