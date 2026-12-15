// Only the projected catalog can cross this boundary. No fallback to browser sign-in.
import { open } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

export class ToolError extends Error {}

async function configuration() {
  const path = process.env.MIJHAR_MCP_CONFIG;
  if (!path || !isAbsolute(path)) throw new Error();
  const file = await open(path, 'r');
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > 8192) throw new Error();
    if (process.getuid && (info.uid !== process.getuid() || (info.mode & 0o077))) throw new Error();
    const buffer = Buffer.alloc(8193);
    const { bytesRead } = await file.read(buffer);
    if (bytesRead !== info.size || bytesRead > 8192) throw new Error();
    const config = JSON.parse(buffer.toString('utf8', 0, bytesRead));
    const { origin, token } = config;
    if (Object.keys(config).length !== 2 || typeof token !== 'string' || !/^mja_[a-f0-9]{64}$/u.test(token)) throw new Error();
    const url = new URL(origin);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) throw new Error();
    if (origin !== url.origin && origin !== url.origin + '/') throw new Error();
    return { origin: url.origin, token };
  } finally {
    await file.close();
  }
}

async function catalog() {
  let config;
  try {
    config = await configuration();
  } catch {
    throw new ToolError('Use a private MIJHAR_MCP_CONFIG with only origin and a scoped token.');
  }
  const { origin, token } = config;
  const response = await fetch(origin + '/api/v1/admin/assistant/catalog', {
    headers: { Origin: origin, Authorization: 'Bearer ' + token },
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000), cache: 'no-store',
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 429) throw new ToolError('Too many calls. Wait a minute.');
    throw new ToolError('Catalog unavailable. Check your link in Mijhar.');
  }
  const bytes = Buffer.alloc(16384);
  let length = 0;
  for await (const chunk of response.body) {
    if (length + chunk.length > bytes.length) throw new ToolError('Invalid catalog.');
    bytes.set(chunk, length);
    length += chunk.length;
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)));
}

export function createClient() {
  return { catalog };
}
