import { expect, it } from 'vitest';

import { clientConfig, supportedOrigin, type Paths } from './setup';

const paths: Paths = {
  node: '/opt/node/bin/node',
  server: '/opt/Tools "local"/server.mjs',
  file: '/home/sample/privé/mijhar.json',
};

it('quotes paths in Codex TOML without adding credentials or shell commands', () => {
  const text = clientConfig('codex', paths);
  expect(text).toBe([
    '[mcp_servers.mijhar]',
    'command = "/opt/node/bin/node"',
    'args = ["/opt/Tools \\"local\\"/server.mjs"]',
    '',
    '[mcp_servers.mijhar.env]',
    'MIJHAR_MCP_CONFIG = "/home/sample/privé/mijhar.json"',
  ].join('\n'));
});

it('keeps only the three paths even when passed unrelated data', () => {
  const input = {
    node: 'C:\\Program Files\\nodejs\\node.exe',
    server: 'C:\\mcp\\server.mjs',
    file: 'D:\\private\\mijhar.json',
    token: 'never-include',
    origin: 'https://example.org',
  };
  const json = clientConfig('json', input);
  const toml = clientConfig('codex', input);
  expect(JSON.parse(json ?? '')).toEqual({
    mcpServers: { mijhar: { command: input.node, args: [input.server], env: { MIJHAR_MCP_CONFIG: input.file } } },
  });
  expect(toml).toContain('command = "C:\\\\Program Files\\\\nodejs\\\\node.exe"');
  for (const config of [json, toml]) expect(config).not.toMatch(/token|origin|never-include|example\.org/u);
});

it('never generates partial, relative, multiline or credential-bearing templates', () => {
  for (const client of ['codex', 'json'] as const) {
    for (const node of ['', 'node', '~/bin/node', 'C:node', '/bin/', 'https://example.org/node', '/a\n[extra]', '/a\u202eb',
      '/mja_' + 'f'.repeat(64), paths.server, paths.file]) {
      expect(clientConfig(client, { ...paths, node })).toBeNull();
    }
    expect(clientConfig(client, { ...paths, server: '/some/other.mjs' })).toBeNull();
    expect(clientConfig(client, { ...paths, file: '/local/config.toml' })).toBeNull();
  }
});

it('matches the origin restrictions in the connector', () => {
  for (const origin of ['https://example.org', 'http://localhost', 'http://127.0.0.1:5552', 'http://[::1]']) {
    expect(supportedOrigin(new URL(origin))).toBe(true);
  }
  for (const origin of ['file:///local', 'http://example.org', 'http://localhost.example.org']) {
    expect(supportedOrigin(new URL(origin))).toBe(false);
  }
});
