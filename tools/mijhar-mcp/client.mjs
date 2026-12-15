// Only messages constructed here or by the tools may cross the MCP boundary.
import { open } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

export class ToolError extends Error {}

const MAX_RESPONSE = 8 * 1024 * 1024;
export const MAX_DRAFT = 256 * 1024;

async function configuration() {
  const path = process.env.MIJHAR_MCP_CONFIG;
  if (!path || !isAbsolute(path)) throw new Error();
  const file = await open(path, 'r');
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > 8192) throw new Error();
    if (process.getuid && (info.uid !== process.getuid() || (info.mode & 0o077))) throw new Error();
    const { origin, email, password } = JSON.parse(await file.readFile('utf8'));
    const url = new URL(origin);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) throw new Error();
    if (origin !== url.origin && origin !== url.origin + '/') throw new Error();
    if (![email, password].every(s => typeof s === 'string' && s.length > 0)) throw new Error();
    return { origin: url.origin, email, password };
  } finally {
    await file.close();
  }
}

async function boundedJson(response) {
  const chunks = [];
  let length = 0;
  for await (const bytes of response.body) {
    length += bytes.length;
    if (length > MAX_RESPONSE) throw new ToolError('The Mijhar response exceeds 8 MiB.');
    chunks.push(bytes);
  }
  return JSON.parse(Buffer.concat(chunks, length).toString('utf8'));
}

async function request(origin, path, cookie, body) {
  const headers = { Origin: origin };
  if (path === '/auth/password') headers['X-Mijhar-Client'] = 'mcp';
  if (cookie) headers.Cookie = cookie;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(origin + '/api/v1' + path, {
    headers, redirect: 'error', method: body ? 'POST' : 'GET', body, signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    switch (response.status) {
      case 401: throw new ToolError('Mijhar sign-in is required. Check the local configuration and restart MCP.');
      case 403: case 404: throw new ToolError('This destination is unavailable to the current user.');
      case 413: throw new ToolError('The Mijhar draft exceeds 256 KiB.');
      case 400: case 422: throw new ToolError('Mijhar could not validate the request. Check the SQL, filters and chart settings.');
      default: throw new ToolError('Mijhar could not complete this request.');
    }
  }
  return response;
}

async function signIn() {
  let config;
  try {
    config = await configuration();
  } catch {
    throw new ToolError('Check the private MIJHAR_MCP_CONFIG file and restart MCP.');
  }
  const { origin, email, password } = config;
  const response = await request(origin, '/auth/password', null, JSON.stringify({ email, password }));
  await response.body?.cancel();
  const session = response.headers.getSetCookie().find(value => value.startsWith('mijhar_session='));
  if (!session) throw new ToolError('Mijhar did not confirm sign-in.');
  return { origin, cookie: session.split(';', 1)[0] };
}

// No caller-supplied URLs. Open one normal sign-in per local process and do
// not retry a rejected sign-in for every tool call.
export function createClient() {
  let login;
  async function read(path, body) {
    login ??= signIn();
    const { origin, cookie } = await login;
    return boundedJson(await request(origin, path, cookie, body));
  }
  return {
    workspace: () => read('/workspace/tree'),
    schema: id => read('/projects/' + id + '/schema'),
    preview: body => read('/admin/drafts/preview', body),
    async close() {
      if (!login) return;
      const { origin, cookie } = await login;
      await request(origin, '/auth/logout', cookie, '{}');
    },
  };
}
