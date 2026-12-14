// Keep Vite's output intact for preview and bundle checks. The binary embeds
// only this tree, with a single representation of each immutable asset.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const output = 'dist/embedded';

function pack(path) {
  mkdirSync(join(output, path), { recursive: true });
  for (const file of readdirSync(join('dist', path), { withFileTypes: true })) {
    const name = join(path, file.name);
    if (name === 'embedded') continue;
    if (file.isDirectory()) {
      pack(name);
      continue;
    }
    const data = readFileSync(join('dist', name));
    const target = join(output, name);
    if (path === 'assets' && /\.(js|css|wasm)$/.test(name)) {
      const zipped = gzipSync(data, { level: 9 });
      if (zipped.length < data.length) {
        writeFileSync(target + '.gz', zipped);
        continue;
      }
    }
    writeFileSync(target, data);
  }
}

pack('');
