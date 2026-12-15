import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { combine, render, summary } from './release-history.mjs';

const read = name => JSON.parse(readFileSync(new URL('../docs/releases/' + name + '.json', import.meta.url)));
const rows = read('history');
const features = read('features');
const latest = rows.at(-1);
const sample = {
  ...latest, tag: 'v9.10.0', host: 'Actions',
  samples: [20, 100, 1, 22, 2].map(readyMs => ({ readyMs, rssKiB: 1024 * readyMs })),
};

test('uses medians in milliseconds and MiB and decimal archive MB', () => {
  const row = { ...sample, arm64: 12500665, amd64: 13158190 };
  assert.deepEqual(summary(row), ['12.50', '13.16', '20.00', '20.0']);
  assert.deepEqual(summary(rows[0]), ['—', '—', '—', '—']);
});

test('counts a documented capability once, with zero additions for a fix', () => {
  const releases = [...rows, { ...sample, tag: 'v9.9.0' }, sample];
  const page = render(releases, { 'v9.9.0': [['One', 'واحد']] });
  assert.match(page, /v9\.10\.0\).*\| 1 \| 0 \|/);
  assert.match(page, /v9\.9\.0\).*\| 1 \| 1 \|/);
  assert.ok(page.indexOf('v9.10.0') < page.indexOf('v9.9.0'));
  assert.throws(() => render(releases, { 'v9.9.0': [['One', 'واحد'], ['One', 'آخر']] }));
});

test('retains published samples, orders numeric versions and rejects conflicting history', () => {
  const older = { ...sample, tag: 'v9.9.0' };
  const previous = [...rows, older];
  assert.deepEqual(combine(rows, previous, sample), [...previous, sample]);
  assert.deepEqual(combine(previous, rows, older), previous);
  assert.throws(() => combine(previous, [...rows, { ...older, arm64: 1 }], sample));
  assert.throws(() => render([...rows, latest], features));
});

test('rejects prereleases, broken measurements and incomplete translations', () => {
  for (const bad of [{ tag: 'v9.0.0-rc.1' }, { tag: 'untrusted' }, { arm64: 0 }, { samples: [] },
    { samples: Array(5).fill({ readyMs: -1, rssKiB: 5 }) }, { sha256: 'wrong' }]) {
    assert.throws(() => render([...rows, { ...sample, ...bad }], features));
  }
  assert.throws(() => render(rows, { [latest.tag]: [['Only English', '']] }));
});
