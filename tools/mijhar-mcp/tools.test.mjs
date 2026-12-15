import assert from 'node:assert/strict';
import test from 'node:test';
import { callTool } from './tools.mjs';

test('edit proposals work offline, without credentials, IDs or a save path', async () => {
  const edit = { question: { title: 'الزيارات', chart_type: 'bar' }, dashboard: { description: 'حسب اليوم' } };
  const propose = args => callTool({}, 'mijhar_propose_edit', args);
  assert.deepEqual(await propose(edit), { draft: { version: 1, ...edit } });
  for (const change of [
    { apply: true }, { version: 2 }, { filters: [] }, { dashboard: { ...edit.dashboard, id: 10 } },
    { dashboard: { description: ' '.repeat(20) } }, { dashboard: { description: 'a'.repeat(241) } },
    ...[{ title: 'a'.repeat(121) }, { title: 'x\nx' }, { chart_type: 'text' }, { sql_query: 'SELECT 1' },
      { id: 1 }, { title: ' x' }].map(fields => ({ question: { ...edit.question, ...fields } })),
  ]) {
    await assert.rejects(propose({ ...edit, ...change }), /schema/);
  }
  await assert.rejects(callTool({}, 'mijhar_apply_edit', edit), /Unknown tool/);
});

const link = 'c'.repeat(64);
const question = { metric: 0, chart_type: 'kpi' };
const draft = { link, questions: [question] };
const legacy = { folder_id: 2, project_id: 4, title: 'المبيعات', questions: [{ title: 'عدد الطلبات', sql_query: 'SELECT count(*) FROM orders', chart_type: 'kpi' }] };

function fixture() {
  const catalog = { link, fields: [{ label: 'Sales', operation: 'sum' }, { label: 'الشهر', operation: 'month' }] };
  const requests = [];
  const client = { async catalog(...args) { requests.push(args); return catalog; } };
  return { catalog, client, requests, propose: args => callTool(client, 'mijhar_propose', args) };
}

test('no database, path or dashboard content is listed even if the response includes one', async () => {
  const { client, catalog, requests } = fixture();
  await assert.rejects(callTool(client, 'mijhar_workspace', {}), /Unknown tool/);
  assert.equal(requests.length, 0);
  assert.deepEqual(await callTool(client, 'mijhar_catalog', {}), catalog);
  for (const key of ['databases', 'folders', 'dashboards', 'rows', 'projects', 'schema']) {
    catalog[key] = [];
    await assert.rejects(callTool(client, 'mijhar_catalog', {}), /schema/);
    delete catalog[key];
  }
});

test('one bounded catalog has stable order and no destination pagination', async () => {
  const { client, catalog } = fixture();
  const read = () => callTool(client, 'mijhar_catalog', {});
  assert.deepEqual((await read()).fields.map(f => f.label), ['Sales', 'الشهر']);
  await assert.rejects(callTool(client, 'mijhar_catalog', { offset: 50 }), /schema/);
  catalog.fields = Array(25).fill(catalog.fields[0]);
  await assert.rejects(read(), /schema/);
});

test('even holders with SQL never get schema and revocation affects the next request', async () => {
  const { client, propose, requests } = fixture();
  await assert.rejects(callTool(client, 'mijhar_schema', { project_id: 4, table: 'orders' }), /Unknown tool/);
  await assert.rejects(callTool(client, 'mijhar_preview', legacy), /Unknown tool/);
  await propose(draft);
  assert.deepEqual(requests, [[]]);
  client.catalog = async () => { throw new Error('Revoked'); };
  await assert.rejects(callTool(client, 'mijhar_catalog', {}), /Revoked/);
  await assert.rejects(propose(draft), /Revoked/);
});

test('a single question never sends a draft or destination IDs over the network', async () => {
  const { propose, requests } = fixture();
  const result = await propose(draft);
  assert.deepEqual(result, { draft: { version: 3, ...draft } });
  assert.deepEqual(requests, [[]]);
  assert.doesNotMatch(JSON.stringify(result), /folder_id|project_id|fingerprint|Sales|sql/);
});

test('repeated metrics preserve order and dimensions without accepting filters', async () => {
  const { propose } = fixture();
  const second = { ...question, dimension: 1, chart_type: 'bar' };
  const questions = [question, second, question];
  assert.deepEqual((await propose({ link, questions })).draft.questions, questions);
  await assert.rejects(propose({ link, questions, filters: [] }), /schema/);
  await assert.rejects(propose({ link, questions: [{ ...second, filters: ['city'] }] }), /schema/);
});

test('unsupported settings, disallowed destinations and oversized drafts never reach preview', async () => {
  const { propose, requests } = fixture();
  for (const patch of [
    { folder_id: 1 }, { project_id: 7 }, { project_id: '4' }, { folder_id: null }, { questions: [] },
    { questions: Array(25).fill(question) }, { questions: [{ ...question, width: 25 }] },
    { questions: [{ ...question, filters: ['unknown'] }] }, { questions: [{ ...question, rows_sql: 'SELECT 1' }] },
    { title: 'أ'.repeat(132000) }, { origin: 'invalid' }, { save: true }, { link: 'x' },
    { questions: [{ ...question, sql_query: 'SELECT 1' }] }, { questions: [{ ...question, metric: -1 }] },
  ]) await assert.rejects(propose({ ...draft, ...patch }), /schema/);
  assert.equal(requests.length, 0);
});

test('a small input with repeated filter values is refused before expansion', async () => {
  const { propose, requests } = fixture();
  const filter = { name: 'x', allowed_values: Array(100).fill('x'.repeat(2000)) };
  await assert.rejects(propose({ ...draft, filters: [filter], questions: Array(24).fill(question) }), /schema/);
  assert.equal(requests.length, 0);
});

test('tabbed and multi-source previews cannot cross the single approved projection', async () => {
  const { propose, requests } = fixture();
  for (const entry of [{ tab: 'One' }, { project_id: 9 }, { engine: 'mysql' }, { source: 'A' }]) {
    await assert.rejects(propose({ link, questions: [question, { ...question, ...entry }] }), /schema/);
  }
  assert.equal(requests.length, 0);
});

test('the connector checks every reference and rejects partial or invalid chart combinations', async () => {
  const { propose } = fixture();
  for (const change of [{ metric: 1 }, { metric: 2 }, { dimension: 1 }, { chart_type: 'line' },
    { dimension: 0, chart_type: 'bar' }, { dimension: 4, chart_type: 'pie' }]) {
    await assert.rejects(propose({ link, questions: [question, { ...question, ...change }] }), /schema/);
  }
});

test('neither default nor explicit destinations grant schema access', async () => {
  const { client, requests, propose } = fixture();
  await assert.rejects(propose({ ...draft, project_id: 7, questions: [{ ...question, project_id: 4 }] }), /schema/);
  await assert.rejects(callTool(client, 'mijhar_schema', { project_id: 7 }), /Unknown tool/);
  assert.equal(requests.length, 0);
});

test('identically named catalogs cannot be substituted across links', async () => {
  const { propose, catalog } = fixture();
  const result = await propose(draft);
  catalog.link = 'd'.repeat(64);
  await assert.rejects(propose(draft), /schema/);
  assert.doesNotMatch(JSON.stringify(result.draft), /project_id|folder_id|Sales/);
});
