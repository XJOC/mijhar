// Compare production builds using the chart-dates convention. Browser traffic
// also includes fonts, route-specific imports and HTTP overhead.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = 'frontend/dist';
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const initial = new Set([...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map(match => match[1]));
const assets = readdirSync(join(dist, 'assets'));

function measure(paths) {
  let raw = 0;
  let gzip = 0;
  for (const path of paths) {
    const data = readFileSync(join(dist, path));
    raw += data.length;
    gzip += gzipSync(data, { level: 9 }).length;
  }
  return { files: paths.length, raw, gzip };
}

for (const extension of ['js', 'css']) {
  const paths = [...initial].filter(path => path.endsWith('.' + extension));
  if (!paths.length) throw new Error('Missing initial ' + extension);
  console.log(extension, measure(paths));
}

for (const language of ['ar', 'en']) {
  const files = assets.filter(name => name.startsWith(language + '-') && name.endsWith('.js'));
  if (files.length !== 1) throw new Error('Expected one language asset for ' + language);
  console.log(language, measure([...new Set([...initial, 'assets/' + files[0]])]));
}
