// Upgrades an instance the published server made to the server of this
// checkout, then goes back the way docs/deploy/backup.md says.
//
//   node scripts/upgrade-check.mjs <published binary> <new binary>
//
// Everything is generated in a temporary folder: a small SQLite source, one
// board with cards, filters, a saved question, a public link, a paused alert
// and a paused report, and a reader who sees that folder only. The mail
// address is a closed local port, and both mailings are paused.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, openSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';

const [published, fresh] = process.argv.slice(2).map(path => resolve(path));
if (!published || !fresh) throw new Error('Give the published binary, then the new one');
const work = await mkdtemp(join(tmpdir(), 'mijhar-upgrade-'));
const source = join(work, 'shop.db');
const running = new Set();

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  return port;
}

/// Runs the server on the data folder. `ready` is false when it stopped by
/// itself, as an older server must on a newer database.
async function serve(binary, data) {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const env = {
    DATABASE_PATH: join(data, 'mijhar.db'), BIND_ADDR: `127.0.0.1:${port}`, PUBLIC_URL: origin,
    SHOP_DB_URL: `sqlite://${source}`,
    SMTP_URL: 'smtp://127.0.0.1:1', REPORTS_FROM: 'reports@example.invalid',
  };
  const logPath = join(data, 'server.log');
  const log = openSync(logPath, 'a');
  const child = spawn(binary, [], { cwd: data, env, stdio: ['ignore', log, log] });
  closeSync(log);
  running.add(child);
  const closed = once(child, 'close').finally(() => running.delete(child));
  const server = {
    origin, env, ready: false,
    log: () => readFile(logPath, 'utf8'),
    async stop() {
      child.kill('SIGTERM');
      const [code] = await closed;
      assert.equal(code, 0, 'the server must stop cleanly');
    },
  };
  for (const end = Date.now() + 30_000; Date.now() < end; await sleep(50)) {
    if (child.exitCode !== null || child.signalCode) return server;
    const health = await fetch(`${origin}/api/v1/health`).catch(() => null);
    if (health?.ok) return { ...server, ready: true };
  }
  throw new Error(`the server did not answer:\n${await server.log()}`);
}

/// One request as the page sends it. Answers `{ status, body }`.
async function ask(server, session, method, path, body) {
  const answer = await fetch(`${server.origin}/api/v1${path}`, {
    method,
    headers: {
      origin: server.origin,
      ...(session.cookie && { cookie: session.cookie }),
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  const set = answer.headers.getSetCookie().find(cookie => cookie.startsWith('mijhar_session='));
  if (set) session.cookie = set.split(';')[0];
  const text = await answer.text();
  return { status: answer.status, body: text && JSON.parse(text) };
}

async function make(server, session, path, body) {
  const made = await ask(server, session, 'POST', path, body);
  assert.ok([200, 201].includes(made.status), `POST ${path}: ${made.status} ${JSON.stringify(made.body)}`);
  return made.body;
}

function generateSource() {
  const db = new DatabaseSync(source);
  db.exec(`
    CREATE TABLE orders (id INTEGER PRIMARY KEY, region TEXT NOT NULL, city TEXT NOT NULL,
                         day TEXT NOT NULL, amount REAL NOT NULL);
    INSERT INTO orders (region, city, day, amount) VALUES
      ('East', 'Khobar', '2026-01-01', 120.5), ('East', 'Dammam', '2026-01-02', 80),
      ('West', 'Jeddah', '2026-01-01', 200), ('West', 'Makkah', '2026-01-03', 45.25);`);
  db.close();
}

const card = { rows_sql: null, builder: null, tab_id: null, body: null };

/// What an organisation has on the published release. Answers the requests
/// whose answers must survive.
async function fill(server) {
  const [admin, reader] = [{}, {}];
  await make(server, admin, '/auth/setup',
    { email: 'admin@example.invalid', name: 'Admin', password: 'generated-admin-word' });
  const project = await make(server, admin, '/admin/projects', {
    name: 'Shop', slug: 'shop', kind: 'sqlite', env_url_key: 'SHOP_DB_URL', connection: null, db_name: 'main',
    max_connections: 2, max_rows: 1000, max_bytes: 1048576, query_timeout_ms: 5000, is_active: true,
  });
  // Nothing listens there: its test says whether the stored password still opens.
  const typed = await make(server, admin, '/admin/projects', {
    name: 'Typed', slug: 'typed', kind: 'mysql', env_url_key: null, db_name: 'typed',
    connection: { host: '127.0.0.1', port: 1, user: 'reader', password: 'generated-source-word' },
    max_connections: 1, max_rows: 1000, max_bytes: 1048576, query_timeout_ms: 2000, is_active: true,
  });
  const folder = await make(server, admin, '/admin/folders', { parent_id: null, name: 'Sales', sort_order: 0 });
  const hidden = await make(server, admin, '/admin/folders', { parent_id: null, name: 'Finance', sort_order: 1 });
  const list = name => ({
    name, label: name, kind: 'text', multiple: false, allowed_values: [],
    values_query: { project_id: project.id, sql: `SELECT DISTINCT ${name} FROM orders ORDER BY ${name}` },
  });
  const board = await make(server, admin, '/admin/dashboards',
    { folder_id: folder.id, title: 'Orders', description: 'By city', filters: [list('region'), list('city')] });
  const secret = await make(server, admin, '/admin/dashboards',
    { folder_id: hidden.id, title: 'Payroll', description: '', filters: [] });
  const where = '[[WHERE region = {{region}}]]';
  const place = (dashboard, title, chart_type, sql_query, visual_config, position) =>
    make(server, admin, '/admin/widgets', {
      ...card, dashboard_id: dashboard.id, project_id: project.id, title, chart_type, sql_query, visual_config,
      position, width: 12, height: 2,
    });
  const total = await place(board, 'Total', 'kpi', `SELECT SUM(amount) AS total FROM orders ${where}`,
    { x: null, y: ['total'], money: ['total'] }, 0);
  const cities = await place(board, 'Cities', 'bar',
    `SELECT city, SUM(amount) AS total FROM orders ${where} GROUP BY city ORDER BY city`,
    { x: 'city', y: ['total'] }, 1);
  const pay = await place(secret, 'Pay', 'table', 'SELECT id, amount FROM orders ORDER BY id',
    { x: null, y: [] }, 0);
  const question = await make(server, admin, '/admin/questions', {
    folder_id: folder.id, title: 'All orders', chart_type: 'table', project_id: project.id,
    sql_query: 'SELECT id, region, city, day, amount FROM orders ORDER BY id', builder: null, rows_sql: null,
    visual_config: { x: null, y: [] }, filters: [],
  });

  const role = await make(server, admin, '/admin/roles',
    { name: 'Readers', folders: [{ folder_id: folder.id, can_build: false }], databases: [] });
  const user = await make(server, admin, '/admin/users',
    { email: 'reader@example.invalid', name: 'Reader', role_id: role.id });
  const password = 'generated-reader-word';
  const set = await ask(server, admin, 'PUT', `/admin/users/${user.id}/password`, { password });
  assert.equal(set.status, 204);
  await make(server, reader, '/auth/password', { email: 'reader@example.invalid', password });

  const link = await make(server, admin, `/admin/dashboards/${board.id}/public-links`,
    { filters: { region: ['East'] } });
  await make(server, admin, '/admin/alerts', {
    widget_id: total.id, name: 'Low total', value: {}, op: 'lt', limit: '10', filters: { region: ['West'] },
    frequency: 'hourly', hour: null, repeat: 'once', recipients: [user.id], paused: true,
  });
  await make(server, admin, '/admin/schedules', {
    dashboard_id: board.id, name: 'Weekly orders', cadence: 'weekly', weekdays: [0], month_day: null, hour: 8,
    filters: { region: ['East'] }, hidden_widgets: [], recipients: [user.id], paused: true,
  });

  const west = { filters: { region: ['West'] } };
  const none = { filters: {} };
  const everyone = [
    ['GET', '/auth/me'], ['GET', '/workspace/tree'], ['GET', '/settings'], ['GET', '/questions'],
    ['GET', `/dashboards/${board.id}`], ['GET', `/dashboards/${board.id}/filters/city/values`],
    ['POST', `/widgets/${total.id}/run`, west], ['POST', `/widgets/${cities.id}/run`, none],
    ['GET', `/questions/${question.id}`], ['POST', `/questions/${question.id}/run`, none],
    // The reader has no right to these. The answer must stay a refusal.
    ['GET', `/dashboards/${secret.id}`], ['POST', `/widgets/${pay.id}/run`, none],
    ['GET', '/admin/projects'], ['GET', '/admin/roles'], ['GET', '/admin/users'], ['GET', '/admin/folders'],
    ['GET', '/admin/public-links'], ['GET', '/admin/alerts'], ['GET', '/admin/schedules'],
    ['POST', `/admin/projects/${typed.id}/test`],
  ];
  const visitor = [['GET', `/public/${link.token}`], ['POST', `/public/${link.token}/widgets/${cities.id}/run`]];
  return {
    admin, board, folder, project,
    requests: [
      ...everyone.map(request => ['admin', admin, request]),
      ...everyone.map(request => ['reader', reader, request]),
      ...visitor.map(request => ['visitor', {}, request]),
    ],
  };
}

async function answers(server, { requests }) {
  const all = {};
  for (const [who, session, [method, path, body]] of requests) {
    all[`${who} ${method} ${path}`] = await ask(server, { ...session }, method, path, body);
  }
  return all;
}

/// Every value from before must still be there. A field only the new release
/// has is not a difference.
function assertKept(before, after, at) {
  if (before === null || typeof before !== 'object') {
    assert.equal(after, before, at);
    return;
  }
  assert.ok(after !== null && typeof after === 'object', at);
  if (Array.isArray(before)) assert.equal(after.length, before.length, `${at}: length`);
  for (const key of Object.keys(before)) assertKept(before[key], after[key], `${at} › ${key}`);
}

function schema(data) {
  const db = new DatabaseSync(join(data, 'mijhar.db'), { readOnly: true });
  const { version } = db.prepare('SELECT MAX(version) AS version FROM _sqlx_migrations').get();
  const damage = db.prepare('PRAGMA integrity_check').get().integrity_check;
  db.close();
  assert.equal(damage, 'ok');
  return version;
}

async function check() {
  generateSource();
  const [data, restored] = [join(work, 'data'), join(work, 'restored')];
  await mkdir(data);
  await mkdir(restored);

  const old = await serve(published, data);
  assert.ok(old.ready, await old.log());
  const content = await fill(old);
  // The first visit writes when the link was opened, so it comes before.
  await answers(old, content);
  const before = await answers(old, content);
  const refused = Object.entries(before).filter(([, answer]) => answer.status === 403).length;
  assert.ok(refused > 0, 'the reader must be refused somewhere');
  const backup = join(work, 'before.db');
  execFileSync(published, ['backup', backup], { cwd: data, env: old.env, stdio: 'pipe' });
  await old.stop();
  const from = schema(data);

  const upgraded = await serve(fresh, data);
  assert.ok(upgraded.ready, await upgraded.log());
  const after = await answers(upgraded, content);
  for (const key of Object.keys(before)) assertKept(before[key], after[key], key);
  const models = `/catalog/models?project_id=${content.project.id}&folder_id=${content.folder.id}`;
  assert.deepEqual(await ask(upgraded, content.admin, 'GET', models), { status: 200, body: [] });
  await make(upgraded, content.admin, '/admin/dashboards',
    { folder_id: content.folder.id, title: 'After the upgrade', description: '', filters: [] });
  const last = await answers(upgraded, content);
  await upgraded.stop();
  const to = schema(data);
  console.log(`upgraded ${from} -> ${to}: ${Object.keys(before).length} answers kept, ${refused} of them refusals`);

  const again = await serve(published, data);
  if (to > from) {
    assert.ok(!again.ready, 'the published server must not open the upgraded database');
    console.log('the published server refuses the upgraded database and leaves it whole');
  } else {
    assert.ok(again.ready, await again.log());
    const kept = await answers(again, content);
    for (const key of Object.keys(kept)) assertKept(kept[key], last[key], key);
    await again.stop();
    console.log('without a migration the published server opens the upgraded database, answer for answer');
  }
  assert.equal(schema(data), to);

  await cp(backup, join(restored, 'mijhar.db'));
  await cp(join(data, 'secret.key'), join(restored, 'secret.key'));
  const back = await serve(published, restored);
  assert.ok(back.ready, await back.log());
  assert.deepEqual(await answers(back, content), before);
  await back.stop();
  assert.equal(schema(restored), from);
  console.log('the backup and its key open with the published server, answer for answer');
}

try {
  await check();
} finally {
  for (const child of running) child.kill('SIGKILL');
  await rm(work, { recursive: true, force: true });
}
