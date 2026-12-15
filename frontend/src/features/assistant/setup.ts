export type Client = 'codex' | 'json';
export interface Paths {
  node: string;
  server: string;
  file: string;
}

// The local connector accepts HTTPS, or plain HTTP only on these loopback hosts.
export function supportedOrigin({ protocol, hostname }: Pick<Location, 'protocol' | 'hostname'>) {
  return protocol === 'https:' ||
    (protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname));
}

export function validPath(path: string, key: keyof Paths) {
  if (!/^(?:\/(?!\/)|[A-Za-z]:[\\/])/u.test(path) || path.trim() !== path ||
    /[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Zl}\p{Zp}]|mja_[a-f0-9]{64}/u.test(path)) return false;
  const name = path.split(/[\\/]/u).at(-1);
  if (!name || name === '.' || name === '..') return false;
  if (key === 'server') return name === 'server.mjs';
  return key !== 'file' || name.endsWith('.json');
}

export function clientConfig(client: Client, { node, server, file }: Paths): string | null {
  if (!validPath(node, 'node') || !validPath(server, 'server') || !validPath(file, 'file')
    || node === server || node === file) return null;
  const env = { MIJHAR_MCP_CONFIG: file };
  if (client === 'json') {
    return JSON.stringify({ mcpServers: { mijhar: { command: node, args: [server], env } } }, null, 2);
  }
  // After rejecting controls and unpaired surrogates, JSON quoting also gives TOML basic strings.
  return [
    '[mcp_servers.mijhar]',
    'command = ' + JSON.stringify(node),
    'args = ' + JSON.stringify([server]),
    '',
    '[mcp_servers.mijhar.env]',
    'MIJHAR_MCP_CONFIG = ' + JSON.stringify(file),
  ].join('\n');
}
