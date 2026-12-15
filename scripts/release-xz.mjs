import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

// The linker can move sections between releases. Only tune the known layout.
export function sectionOffsets(table, size) {
  const sections = new Map();
  for (const line of table.split('\n')) {
    const match = line.match(/^\s*\[\s*\d+\]\s+(\S+)\s+\S+\s+[\da-f]+\s+([\da-f]+)\s/i);
    if (match) sections.set(match[1], Number.parseInt(match[2], 16));
  }
  const offsets = ['.rodata', '.eh_frame_hdr', '.eh_frame', '.text'].map(name => sections.get(name));
  return offsets.every((n, i) => n > (offsets[i - 1] ?? 0) && n < size) ? offsets : [];
}

// Repeated ELF records benefit from delta coding. Apply the x86 filter only
// from .text onwards. Separate streams also work with older xz build tools.
const amd64 = [
  ['--delta=dist=24', '--lzma2=preset=6e,pb=3,lp=3,lc=1'],
  ['--lzma2=preset=6e'],
  ['--delta=dist=8', '--lzma2=preset=6e,pb=3,lp=3,lc=1'],
  ['--lzma2=preset=6e,pb=2,lp=2,lc=2'],
  ['--x86', '--lzma2=preset=7e,pb=1,lc=4'],
];

export function compress(tar, binary, offsets) {
  const start = tar.indexOf(binary);
  assert(binary.length && start >= 0, 'Missing release executable in tar');
  const boundaries = [0, ...offsets.map(n => start + n), tar.length];
  const filters = offsets.length ? amd64 : [['-6']];
  return Buffer.concat(filters.map((args, i) => {
    const input = tar.subarray(boundaries[i], boundaries[i + 1]);
    return execFileSync('xz', ['-T1', '-c', ...args], { input, maxBuffer: input.length + 65536 });
  }));
}

function main(name) {
  const binary = readFileSync(name + '/mijhar');
  const archive = readFileSync(name + '.tar.gz');
  let offsets = [];
  if (name.endsWith('-amd64')) {
    const result = spawnSync('readelf', ['-WS', name + '/mijhar'], { encoding: 'utf8' });
    if (result.status === 0) offsets = sectionOffsets(result.stdout, binary.length);
    if (!offsets.length) console.warn('Using plain XZ for unrecognized ELF layout');
  }
  const xz = compress(gunzipSync(archive), binary, offsets);
  writeFileSync(name + '.tar.xz', xz);
  console.log(`${name}: gzip ${archive.length} bytes, XZ ${xz.length} bytes`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2]);
