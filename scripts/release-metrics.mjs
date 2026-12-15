// Run on a dedicated Linux arm64 runner. The server binds to loopback only.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { get } from 'node:http';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';

const origin = 'http://127.0.0.1:18684';

function healthy() {
  return new Promise(done => {
    const request = get(origin + '/api/v1/health', { agent: false }, response => {
      response.resume();
      done(response.statusCode === 200);
    });
    request.setTimeout(500, () => request.destroy());
    request.on('error', () => done(false));
  });
}

async function sample(binary) {
  const cwd = await mkdtemp(join(tmpdir(), 'mijhar-metrics-'));
  const env = {
    BIND_ADDR: new URL(origin).host, PUBLIC_URL: origin, DATABASE_PATH: join(cwd, 'app.db'),
    MALLOC_ARENA_MAX: '2', MALLOC_MMAP_THRESHOLD_: '16384', MALLOC_TOP_PAD_: '0',
  };
  const start = performance.now();
  const child = spawn(binary, [], { cwd, env, stdio: 'ignore' });
  const closed = once(child, 'close');
  try {
    if (!child.pid) await closed;
    while (!await healthy()) {
      if (child.exitCode !== null || child.signalCode || performance.now() - start > 10000) {
        throw new Error('The packaged server did not become ready');
      }
      await sleep(2);
    }
    const readyMs = Math.round((performance.now() - start) * 10) / 10;
    await sleep(1000);
    const status = await readFile('/proc/' + child.pid + '/status', 'utf8');
    const rssKiB = Number(/^VmRSS:\s+(\d+) kB$/m.exec(status)?.[1]);
    if (!rssKiB || child.exitCode !== null || child.signalCode) throw new Error('Missing server RSS');
    return { readyMs, rssKiB };
  } finally {
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
    await closed.catch(() => {});
    clearTimeout(timer);
    await rm(cwd, { recursive: true, force: true });
  }
}

if (process.platform !== 'linux' || process.arch !== 'arm64') throw new Error('Use Linux arm64');
if (await healthy()) throw new Error('The measurement port is occupied');
const binary = resolve(process.argv[2]);
const samples = [];
for (let i = 0; i < 5; i++) samples.push(await sample(binary));
process.stdout.write(JSON.stringify({ executable: (await stat(binary)).size, samples }) + '\n');
