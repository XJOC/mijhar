import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from './client.mjs';
import { protocol } from './protocol.mjs';

const version = '2026-07-28';
const message = (method, params = {}, requested = version) => ({
  jsonrpc: '2.0', id: 1, method,
  params: { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': requested, 'io.modelcontextprotocol/clientCapabilities': {} } },
});

test('modern calls require no initialization, expose no extra tools and never prime the legacy transport', async () => {
  const dispatch = protocol({});
  const discovery = await dispatch(message('server/discover'));
  assert.equal(discovery.result.supportedVersions[0], version);
  assert.equal(discovery.result._meta['io.modelcontextprotocol/serverInfo'].name, 'mijhar');
  assert.deepEqual(discovery.result.capabilities, { tools: {} });
  const listing = await dispatch(message('tools/list'));
  for (const { result } of [discovery, listing]) {
    assert.equal(result.resultType, 'complete');
    assert.equal(result.ttlMs, 0);
    assert.equal(result.cacheScope, 'private');
  }
  assert.deepEqual(listing.result.tools.map(t => t.name), ['mijhar_catalog', 'mijhar_propose', 'mijhar_propose_edit']);
  const unknown = await dispatch(message('tools/list', {}, '2099-01-01'));
  assert.equal(unknown.error.code, -32022);
  assert.deepEqual(unknown.error.data.supported, discovery.result.supportedVersions);
  assert.equal((await dispatch({ ...message('tools/list'), params: {} })).error.code, -32600);
  assert.equal((await dispatch(message('tools/call', { name: 'mijhar_schema' }))).error.code, -32602);
});

test('local rate limiting applies even to offline calls', async () => {
  const dispatch = protocol({});
  const args = { question: { title: 'Sales', chart_type: 'bar' }, dashboard: { description: 'Summary' } };
  const req = message('tools/call', { name: 'mijhar_propose_edit', arguments: args });
  for (let i = 0; i < 60; i++) assert.equal((await dispatch(req)).result.isError, undefined);
  assert.equal((await dispatch(req)).result.isError, true);
});

test('password configurations, redirects and rejected credentials never trigger a login fallback', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mijhar-config-'));
  const file = join(dir, 'config');
  const before = process.env.MIJHAR_MCP_CONFIG;
  process.env.MIJHAR_MCP_CONFIG = file;
  t.after(async () => {
    if (before === undefined) delete process.env.MIJHAR_MCP_CONFIG;
    else process.env.MIJHAR_MCP_CONFIG = before;
    await rm(dir, { recursive: true });
  });
  const origin = 'https://example.invalid';
  const token = 'mja_' + 'f'.repeat(64);
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('secret', { status: 401 }));
  const client = createClient();
  for (const config of [{ origin, email: 'a', password: 'b' }, { origin, token, password: 'b' }, { origin: 'http://example.invalid', token }]) {
    await writeFile(file, JSON.stringify(config), { mode: 0o600 });
    await assert.rejects(client.catalog(), /MIJHAR_MCP_CONFIG/);
  }
  assert.equal(fetch.mock.callCount(), 0);
  await writeFile(file, JSON.stringify({ origin, token }));
  await assert.rejects(client.catalog(), /Catalog unavailable/);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, origin + '/api/v1/admin/assistant/catalog');
  assert.equal(options.redirect, 'error');
  assert.equal(options.headers.Authorization, 'Bearer ' + token);
  assert.equal(options.body, undefined);
});
