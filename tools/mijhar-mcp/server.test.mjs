import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { protocol } from './protocol.mjs';

const initialize = {
  jsonrpc: '2.0', id: 1, method: 'initialize',
  params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'fixture', version: '1' } },
};
const ready = { jsonrpc: '2.0', method: 'notifications/initialized' };
const list = { jsonrpc: '2.0', id: 'list', method: 'tools/list' };
const call = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'mijhar_catalog' } };

test('initialize chooses a supported version and waits for the ready notification', async () => {
  const dispatch = protocol({});
  assert.equal((await dispatch(list)).error.code, -32600);
  const result = await dispatch({ ...initialize, params: { ...initialize.params, protocolVersion: 'newer' } });
  assert.equal(result.result.protocolVersion, '2025-11-25');
  assert.deepEqual(result.result.capabilities, { tools: {} });
  assert.equal((await dispatch(list)).error.code, -32600);
  assert.equal(await dispatch(ready), undefined);
  assert.equal((await dispatch(initialize)).error.code, -32600);
  assert.equal((await dispatch(list)).result.tools.length, 3);
});

test('unknown methods and tools do not reach Mijhar, tool failures expose no runtime details', async () => {
  let calls = 0;
  const dispatch = protocol({
    catalog() {
      calls++;
      throw new Error('internal details');
    },
  });
  await dispatch(initialize);
  await dispatch(ready);
  assert.equal((await dispatch({ ...list, method: 'save' })).error.code, -32601);
  assert.equal((await dispatch({ ...call, params: { name: 'save' } })).error.code, -32602);
  assert.equal(calls, 0);
  const result = await dispatch(call);
  assert.equal(calls, 1);
  assert.equal(result.result.isError, true);
  assert.doesNotMatch(JSON.stringify(result), /internal details/);
});

test('tool responses preserve Arabic names and refuse quoted newlines in catalog labels', async () => {
  const field = { label: 'عدد الطلبات', operation: 'count' };
  const dispatch = protocol({ catalog: async () => ({ link: 'a'.repeat(64), fields: [field] }) });
  await dispatch(initialize);
  await dispatch(ready);
  const response = await dispatch(call);
  assert.equal(response.id, call.id);
  assert.equal(JSON.parse(response.result.content[0].text).fields[0].label, field.label);
  field.label = 'طلب\n"منتج"';
  assert.equal((await dispatch(call)).result.isError, true);
});

test('the stdio process recovers at the next newline and can list tools before sign-in', () => {
  const input = [
    '{', 'x'.repeat(512 * 1024 + 1), initialize, ready, list, call, { jsonrpc: '2.0', id: 0, method: 'ping' },
  ].map(message => typeof message === 'string' ? message : JSON.stringify(message)).join('\r\n');
  const path = fileURLToPath(new URL('./server.mjs', import.meta.url));
  const child = spawnSync(process.execPath, [path], { env: {}, input: input + '\n', encoding: 'utf8', timeout: 5000 });
  assert.equal(child.status, 0);
  assert.equal(child.stderr, '');
  const messages = child.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(messages.map(m => m.id), [null, null, 1, 'list', 3, 0]);
  assert.equal(messages[0].error.code, -32700);
  assert.equal(messages[1].error.code, -32600);
  const names = messages[3].result.tools.map(t => t.name);
  assert.deepEqual(names, ['mijhar_catalog', 'mijhar_propose', 'mijhar_propose_edit']);
  assert.equal(messages[4].result.isError, true);
  assert.match(messages[4].result.content[0].text, /MIJHAR_MCP_CONFIG/);
  assert.deepEqual(messages[5].result, {});
});
