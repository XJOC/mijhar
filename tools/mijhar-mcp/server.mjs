// A local stdio transport. Process one message at a time so slow tools and
// slow readers apply backpressure instead of building a request queue.
import { once } from 'node:events';
import { createClient } from './client.mjs';
import { failure, protocol } from './protocol.mjs';

const MAX_LINE = 512 * 1024;
const MAX_REPLY = 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true });

async function* lines(input) {
  const line = Buffer.alloc(MAX_LINE);
  let length = 0;
  for await (const chunk of input) {
    let start = 0;
    while (start < chunk.length) {
      const end = chunk.indexOf(10, start);
      const bytes = chunk.subarray(start, end === -1 ? chunk.length : end);
      if (length + bytes.length <= line.length) line.set(bytes, length);
      length += bytes.length;
      if (end === -1) break;
      if (length) yield length > MAX_LINE ? null : line.subarray(0, length);
      length = 0;
      start = end + 1;
    }
  }
}

async function answer(dispatch, line) {
  if (!line) return failure(null, -32600, 'Request exceeds 512 KiB.');
  let message;
  try {
    message = JSON.parse(decoder.decode(line));
  } catch {
    return failure(null, -32700, 'Invalid JSON.');
  }
  return dispatch(message);
}

async function run() {
  const client = createClient();
  const dispatch = protocol(client);
  try {
    for await (const line of lines(process.stdin)) {
      const reply = await answer(dispatch, line);
      if (!reply) continue;
      let json = JSON.stringify(reply);
      if (Buffer.byteLength(json) > MAX_REPLY) json = JSON.stringify(failure(reply.id, -32603, 'Result exceeds 1 MiB.'));
      if (!process.stdout.write(json + '\n')) await once(process.stdout, 'drain');
    }
  } finally {
    await client.close().catch(() => {});
  }
}

run().catch(() => { process.exitCode = 1; });
