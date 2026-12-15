import assert from 'node:assert/strict';
import test from 'node:test';
import { callTool } from './tools.mjs';

const folder = { id: 2, name: 'المتجر', can_build: true, folders: [], dashboards: [{ title: 'Private title' }] };
const parent = { id: 1, name: 'أ', path_only: true, can_build: false, folders: [folder] };
const database = { id: 4, name: 'Sales', kind: 'sqlite', is_active: true };
const archive = { ...database, id: 7, name: 'Archive', is_active: false };
const column = { name: 'city', type: 'text', primary_key: false };
const relation = { column: 'city', ref_table: 'cities', ref_column: 'id' };
const question = { title: 'عدد الطلبات', chart_type: 'kpi', sql_query: 'SELECT count(*) AS n FROM orders' };
const draft = { folder_id: 2, project_id: 4, title: 'المبيعات', questions: [question] };

function fixture() {
  const tree = { projects: [parent], databases: [database, archive] };
  const requests = [];
  const client = {
    workspace: async () => tree,
    async schema(id) {
      requests.push(id);
      return { tables: [{ name: 'orders', columns: [column], relations: [relation], approx_rows: 8 }] };
    },
    async preview(body) {
      const request = JSON.parse(body);
      requests.push(request);
      const names = new Map(request.questions.map(q => [
        q.source, tree.databases.find(db => db.id === q.project_id).name,
      ]));
      const sources = Array.from(names, ([source, project_name]) => ({ source, project_name }));
      return { folder_name: folder.name, project_name: sources[0].project_name, sources, fingerprint: 'not for the model' };
    },
  };
  return { client, tree, requests };
}

test('only active databases and buildable paths are listed, without dashboard contents', async () => {
  const { client } = fixture();
  assert.deepEqual(await callTool(client, 'mijhar_workspace', {}), {
    items: [
      { project_id: 4, name: 'Sales', engine: 'sqlite', sql: true },
      { folder_id: 2, path: ['أ', 'المتجر'] },
    ],
    next_offset: null,
  });
});

test('destinations page in a stable order and the final page ends', async () => {
  const { client, tree } = fixture();
  tree.databases = Array.from({ length: 50 }, (_, i) => ({ ...database, id: i + 1 }));
  const first = await callTool(client, 'mijhar_workspace', {});
  assert.equal(first.next_offset, 50);
  const last = await callTool(client, 'mijhar_workspace', { offset: first.next_offset });
  assert.equal(last.next_offset, null);
  assert.deepEqual(last.items, [{ folder_id: 2, path: ['أ', 'المتجر'] }]);
});

test('a role may describe a table without SQL privileges and loses access on the next request', async () => {
  const { client, tree, requests } = fixture();
  tree.databases = [{ ...database, builder_only: true }];
  const args = { project_id: 4, table: 'orders' };
  assert.deepEqual((await callTool(client, 'mijhar_schema', { project_id: 4 })).items, ['orders']);
  assert.deepEqual(await callTool(client, 'mijhar_schema', args), { table: 'orders', items: [column, relation], next_offset: null });
  await assert.rejects(callTool(client, 'mijhar_preview', draft), /SQL access/);
  tree.databases = [];
  await assert.rejects(callTool(client, 'mijhar_schema', args), /available database/);
  await assert.rejects(callTool(client, 'mijhar_preview', draft), /available database/);
  assert.deepEqual(requests, [4, 4]);
});

test('a single question occupies one row, with destination IDs only on the actual preview', async () => {
  const { client, requests } = fixture();
  const result = await callTool(client, 'mijhar_preview', draft);
  assert.deepEqual(Object.keys(result), ['folder_name', 'project_name', 'draft']);
  assert.equal(result.draft.placements[0].width, 24);
  assert.equal(result.draft.grid, 24);
  assert.equal(result.draft.engine, 'sqlite');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].dashboard.folder_id, 2);
  assert.equal(requests[0].questions[0].project_id, 4);
  assert.equal(requests[0].questions[0].folder_id, 2);
  assert.doesNotMatch(JSON.stringify(result), /folder_id|project_id|fingerprint/);
});

test('repeated titles have distinct references, filters are attached only to requested questions', async () => {
  const { client } = fixture();
  const filter = { name: 'city', kind: 'text', label: 'المدينة' };
  const second = { ...question, sql_query: question.sql_query + ' [[WHERE city = {{city}}]]', filters: ['city'], height: 3 };
  const result = await callTool(client, 'mijhar_preview', { ...draft, filters: [filter], questions: [question, second] });
  const { placements, questions, dashboard } = result.draft;
  assert.deepEqual(placements.map(p => p.question_ref), questions.map(q => q.ref));
  assert.notEqual(questions[0].ref, questions[1].ref);
  assert.deepEqual(placements.map(p => [p.width, p.height, p.position]), [[12, 2, 0], [12, 3, 1]]);
  assert.deepEqual(questions[0].filters, []);
  assert.deepEqual(questions[1].filters, dashboard.filters);
  assert.deepEqual(dashboard.filters, [{ ...filter, multiple: false, allowed_values: [] }]);
});

test('unsupported settings, disallowed destinations and oversized drafts never reach preview', async () => {
  const { client, requests } = fixture();
  for (const patch of [
    { folder_id: 1 }, { project_id: 7 }, { project_id: '4' }, { folder_id: null }, { questions: [] },
    { questions: Array(25).fill(question) }, { questions: [{ ...question, width: 25 }] },
    { questions: [{ ...question, filters: ['unknown'] }] }, { questions: [{ ...question, rows_sql: 'SELECT 1' }] },
    { title: 'أ'.repeat(132000) }, { origin: 'invalid' }, { save: true },
  ]) await assert.rejects(callTool(client, 'mijhar_preview', { ...draft, ...patch }));
  await assert.rejects(callTool(client, 'mijhar_schema', { project_id: 4, table: 'absent' }), /exact table/);
  assert.deepEqual(requests, [4]);
});

test('a small input with repeated filter values is checked at its final expanded size', async () => {
  const { client, requests } = fixture();
  const input = {
    ...draft, filters: [{ name: 'city', label: 'City', kind: 'text', allowed_values: ['A'.repeat(12000)] }],
    questions: Array(24).fill({ ...question, filters: ['city'] }),
  };
  await assert.rejects(callTool(client, 'mijhar_preview', input), /256 KiB/);
  input.questions = [{ ...question, filters: ['city', 'city'] }];
  await assert.rejects(callTool(client, 'mijhar_preview', input), /schema/);
  assert.equal(requests.length, 0);
});

test('tabbed previews bind each engine and project without putting installation IDs in the file', async () => {
  const { client, tree, requests } = fixture();
  tree.databases.push({ id: 9, name: 'Reporting', kind: 'postgres', is_active: true });
  const args = { ...draft, questions: [
    { ...question, tab: 'Overview' },
    { ...question, tab: 'التفاصيل', project_id: 9 },
    { ...question, tab: 'Overview' },
  ] };
  const result = await callTool(client, 'mijhar_preview', args);
  const portable = result.draft;
  assert.equal(portable.version, 2);
  assert.deepEqual(result.sources, [
    { source: 'Source 1', project_name: 'Sales', project_id: 4 },
    { source: 'Source 2', project_name: 'Reporting', project_id: 9 },
  ]);
  assert.equal(Object.hasOwn(portable, 'engine'), false);
  assert.deepEqual(portable.questions.map(q => q.engine), ['sqlite', 'postgres', 'sqlite']);
  assert.deepEqual(portable.questions.map(q => q.source), ['Source 1', 'Source 2', 'Source 1']);
  assert.deepEqual(portable.placements.map(place => place.tab), ['Overview', 'التفاصيل', 'Overview']);
  assert.deepEqual(portable.placements.map(place => place.position), [0, 0, 1]);
  assert.deepEqual(requests[0].questions.map(q => q.project_id), [4, 9, 4]);
  assert.doesNotMatch(JSON.stringify(portable), /project_id|folder_id|Reporting|fingerprint/);
  const untabbed = await callTool(client, 'mijhar_preview', {
    ...draft, questions: [question, { ...question, project_id: 9 }],
  });
  assert.equal(untabbed.draft.version, 2);
  assert.ok(untabbed.draft.placements.every(p => !Object.hasOwn(p, 'tab')));
});

test('the connector checks every destination and rejects partial or invalid tab lists', async () => {
  const { client, tree, requests } = fixture();
  tree.databases.push({ ...database, id: 9, builder_only: true });
  for (const id of [7, 9, 400]) {
    await assert.rejects(callTool(client, 'mijhar_preview', {
      ...draft, questions: [question, { ...question, project_id: id }],
    }), /SQL access|available database/);
  }
  for (const tab of [undefined, 'Only', ' two', 'x'.repeat(61), 'A\nB']) {
    await assert.rejects(callTool(client, 'mijhar_preview', {
      ...draft, questions: [{ ...question, tab: 'Only' }, { ...question, tab }],
    }), /tab|schema/);
  }
  assert.equal(requests.length, 0);
  const accepted = await callTool(client, 'mijhar_preview', {
    ...draft, questions: [{ ...question, tab: 'One' }, { ...question, tab: 'Two' }],
  });
  assert.equal(accepted.draft.version, 2);
  assert.equal(accepted.draft.questions[0].source, accepted.draft.questions[1].source);
});

test('each explicit question destination overrides an unused default without granting schema access', async () => {
  const { client, requests } = fixture();
  const result = await callTool(client, 'mijhar_preview', {
    ...draft, project_id: 7, questions: [{ ...question, project_id: 4 }],
  });
  assert.equal(result.draft.version, 1);
  assert.equal(requests[0].questions[0].project_id, 4);
  await assert.rejects(callTool(client, 'mijhar_schema', { project_id: 7 }), /available database/);
  assert.equal(requests.length, 1);
});

test('identically named databases are distinguishable beside the draft and portable inside it', async () => {
  const { client, tree } = fixture();
  tree.databases.push({ ...database, id: 9 });
  const result = await callTool(client, 'mijhar_preview', {
    ...draft, questions: [{ ...question, project_id: 9 }, question],
  });
  assert.deepEqual(result.sources.map(s => [s.project_name, s.project_id]), [['Sales', 9], ['Sales', 4]]);
  assert.doesNotMatch(JSON.stringify(result.draft), /project_id|folder_id|Sales/);
});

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
