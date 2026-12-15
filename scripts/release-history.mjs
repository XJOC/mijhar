import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const docs = 'docs/releases/';
const repo = 'https://github.com/XJOC/mijhar';
const stable = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const versionOrder = (a, b) => a.tag.localeCompare(b.tag, 'en', { numeric: true });
const positive = value => Number.isSafeInteger(value) && value > 0;

function validate(rows) {
  assert(Array.isArray(rows) && rows.length > 0);
  for (const [index, row] of rows.entries()) {
    assert(stable.test(row.tag), 'Expected a stable release tag');
    if (index) assert(versionOrder(rows[index - 1], row) < 0, 'Duplicate or unordered version');
    if (['v1.0.0', 'v1.0.1'].includes(row.tag)) {
      assert.deepEqual(Object.keys(row), ['tag']);
      continue;
    }
    assert.deepEqual(Object.keys(row).sort(), ['amd64', 'arm64', 'executable', 'host', 'samples', 'sha256', 'tag']);
    assert([row.arm64, row.amd64, row.executable].every(positive));
    assert(/^[0-9a-f]{64}$/.test(row.sha256));
    assert(['Colima', 'Actions'].includes(row.host));
    assert(Array.isArray(row.samples) && row.samples.length === 5);
    for (const pair of row.samples) {
      assert.deepEqual(Object.keys(pair).sort(), ['readyMs', 'rssKiB']);
      const { readyMs, rssKiB } = pair;
      assert(Number.isFinite(readyMs) && readyMs > 0 && positive(rssKiB));
    }
  }
}

export function combine(seed, previous, next) {
  const records = new Map();
  for (const list of [seed, previous, next ? [next] : []]) {
    if (!list.length) continue;
    validate(list);
    for (const row of list) {
      if (records.has(row.tag)) assert.deepEqual(records.get(row.tag), row, 'Published sample changed');
      records.set(row.tag, row);
    }
  }
  return [...records.values()].sort(versionOrder);
}

export function summary(row) {
  if (!row.samples) return ['—', '—', '—', '—'];
  const median = key => row.samples.map(pair => pair[key]).sort((a, b) => a - b)[2];
  return [(row.arm64 / 1e6).toFixed(2), (row.amd64 / 1e6).toFixed(2),
    (median('rssKiB') / 1024).toFixed(2), median('readyMs').toFixed(1)];
}

function table(rows, features) {
  validate(rows);
  for (const tag of Object.keys(features)) assert(stable.test(tag), 'Invalid feature release tag');
  const names = [new Set(), new Set()];
  const lines = rows.map(row => {
    const additions = features[row.tag] ?? [];
    assert(Array.isArray(additions));
    for (const pair of additions) {
      assert(Array.isArray(pair) && pair.length === 2);
      pair.forEach((name, i) => {
        assert(typeof name === 'string' && name.trim() && !/[|<>\r\n]/.test(name));
        const key = name.trim().toLowerCase();
        assert(!names[i].has(key), 'Duplicate feature: ' + name);
        names[i].add(key);
      });
    }
    const link = '[' + row.tag + '](' + repo + '/releases/tag/' + row.tag + ')';
    return '| ' + [link, ...summary(row), row.host ?? '—', names[0].size, additions.length].join(' | ') + ' |';
  });
  return [
    '| Release<br>الإصدار | arm64 MB | amd64 MB | RSS MiB<br>الخمول | Ready ms<br>الجاهزية | Host<br>البيئة | Tracked<br>المميزات | Added<br>الجديد |',
    '| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |',
    ...lines.reverse(),
  ].join('\n');
}

const intro = [
  'Download sizes are compressed Linux packages in decimal MB. RSS and readiness are medians of five fresh arm64 processes. Compare runs on the same host class. A dash means unavailable.',
  'Tracked counts the named capabilities in the catalog through each release. Added counts new entries in that release. Fixes and translations of a feature do not add to its count.',
  'أحجام تنزيل Linux بالميجابايت العشري. الذاكرة وزمن الجاهزية وسيط خمس تشغيلات جديدة على arm64. قارن القياسات ضمن بيئة واحدة. تعني الشرطة أن القياس غير متاح.',
  'يعرض العمودان الأخيران عدد المميزات الموثقة تراكميًا وعدد ما أضيف منها في كل إصدار. نعدّ كل قدرة مسماة مرة واحدة. القائمة انتقائية، ويمكن أن يحمل الإصدار تحسينات دون إضافة بند.',
];

function catalog(rows, features) {
  const entries = [];
  for (const { tag } of rows) {
    const added = features[tag];
    if (!added?.length) continue;
    entries.push('### [' + tag + '](' + repo + '/tree/' + tag + ')', '',
      ...added.map(([en, ar]) => '- ' + en + ' · ' + ar), '');
  }
  return entries;
}

export function render(rows, features) {
  const latest = rows.at(-1).tag;
  return [
    '# Mijhar releases · مقارنة إصدارات مِجهَر', '',
    'Through **' + latest + '** · [Latest release / أحدث إصدار](' + repo + '/releases/latest)', '',
    ...intro.flatMap(text => [text, '']), table(rows, features), '',
    '## Reading the measurements · قراءة القياسات', '',
    'Ready measures process launch to the first successful /api/v1/health response, including creation of a fresh application database. RSS is the Linux process memory one second later, before any dashboard queries. These timings exclude downloads and container startup. They do not measure dashboard rendering.', '',
    'نقيس الجاهزية من بدء العملية حتى أول استجابة ناجحة لفحص الصحة، بما فيها تهيئة قاعدة التطبيق. نقرأ الذاكرة المقيمة بعد ثانية وقبل تشغيل أي لوحة. لا يدخل تنزيل الحزمة أو بدء الحاوية في الزمن، وفتح اللوحات له قياس مستقل.', '',
    'Colima used Linux arm64 with 6 CPUs and 8 GiB. Actions uses a GitHub-hosted arm64 runner. Timing varies with machine load. The first two releases shipped source only.', '',
    '## After query load · بعد حمل الاستعلامات', '',
    'Separate MySQL tests measured median server RSS after 60 seconds of quiet. The workloads evolved. See the reports before interpreting a change.', '',
    'هذه قياسات مستقلة بعد تشغيل استعلامات MySQL ثم دقيقة هدوء. تغيّر الحمل بين الجولات، لذا لا نستنتج نسبة تحسن مباشرة من هذه الأرقام.', '',
    '| Release | RSS after 60 s | Evidence / التقرير |',
    '| --- | ---: | --- |',
    '| v2.8.1 | 38.1 MiB | [Three rounds](../reports/release-history.md) |',
    '| v2.7.1 | 37.0 MiB | [Three rounds](../reports/perf-271.md) |',
    '| v2.3.2 | 46.6 MiB | [Three rounds](../reports/perf-linux.md) |', '',
    '## Capability catalog · المميزات المحتسبة', '',
    ...catalog(rows, features),
    '## Reproduce · إعادة القياس', '',
    '[Raw measurements](history.json) · [Feature list](features.json) · [Method and checks](../reports/release-history.md)', '',
    'Run `node scripts/release-history.mjs --check` from the repository root to verify this page. For later stable releases, the release notes include the updated table and the release-history.json asset preserves the samples.', '',
    'تتضمن ملاحظات الإصدارات المستقرة التالية الجدول المحدّث. يحتفظ ملف release-history.json المرفق بالإصدار بالعينات السابقة والجديدة.', '',
  ].join('\n');
}

function packaged(tag) {
  assert(stable.test(tag));
  const name = 'mijhar-' + tag + '-linux-';
  const archive = readFileSync(name + 'arm64.tar.gz');
  const { executable, samples } = json('release-samples.json');
  return {
    tag, arm64: archive.length, amd64: statSync(name + 'amd64.tar.gz').size, executable,
    sha256: createHash('sha256').update(archive).digest('hex'), host: 'Actions', samples,
  };
}

function save(file, rows) {
  writeFileSync(file, '[\n  ' + rows.map(row => JSON.stringify(row)).join(',\n  ') + '\n]\n');
}

function main([mode, arg]) {
  const seed = json(docs + 'history.json');
  const features = json(docs + 'features.json');
  const page = docs + 'history.md';
  if (mode === '--release') {
    const prior = existsSync('previous-history.json') ? json('previous-history.json') : [];
    const rows = combine(seed, prior, packaged(arg));
    const notes = [
      '', '## Performance and features · الأداء والمميزات', '',
      ...intro.flatMap(text => [text, '']), table(rows, features), '',
      '[Method / المنهج](' + repo + '/blob/' + arg + '/docs/releases/history.md) · ' +
      '[Catalog / المميزات](' + repo + '/blob/' + arg + '/docs/releases/features.json)', '',
    ];
    save('release-history.json', rows);
    writeFileSync('history-notes.md', notes.join('\n'));
    return;
  }
  assert(['--check', '--refresh', '--write'].includes(mode), 'Use --check, --write or --refresh FILE');
  const rows = mode === '--refresh' ? combine(seed, json(arg)) : seed;
  const text = render(rows, features);
  if (mode === '--check') return assert.equal(readFileSync(page, 'utf8'), text);
  if (mode === '--refresh') save(docs + 'history.json', rows);
  writeFileSync(page, text);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
