import type { QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { joinList } from '../../../i18n/list';
import { foldName } from '../../find/matching';
import { fill } from '../drill';
import { formatCell, formatNumber } from './format';
import { pivotValue, type Decimal } from './pivotTotals';

// Positions run west to east, independent of UI direction. Aliases are query data,
// so changing the interface language never changes the mapping or filter value.
const REGIONS = [
  ['tabuk', 1, 1, 'تبوك'],
  ['jawf', 2, 1, 'الجوف'],
  ['north', 3, 1, 'الحدود الشمالية', 'الشمالية'],
  ['madinah', 1, 2, 'المدينة المنورة', 'المدينة'],
  ['hail', 2, 2, 'حائل'],
  ['qassim', 3, 2, 'القصيم'],
  ['makkah', 1, 3, 'مكة المكرمة', 'مكة'],
  ['riyadh', 3, 3, 'الرياض'],
  ['east', 4, 3, 'المنطقة الشرقية', 'الشرقية'],
  ['baha', 1, 4, 'الباحة'],
  ['asir', 2, 4, 'عسير'],
  ['najran', 3, 4, 'نجران'],
  ['jazan', 1, 5, 'جازان'],
] as const;

type Id = (typeof REGIONS)[number][0];

function normalize(name: string): string {
  return foldName(name).trim().replace(/\s+/g, ' ').replace(/^منطقه /, '').replace(/^ال/, '');
}

const aliases = new Map<string, Id>();
for (const [id, , , ...names] of REGIONS) {
  for (const name of names) aliases.set(normalize(name), id);
}

interface RegionValue {
  raw: string;
  figure: string;
  units: bigint;
  level: number;
}

export interface RegionTile {
  name: string;
  short: string;
  col: number;
  row: number;
  value: RegionValue | null;
}

export interface RegionMap {
  tiles: RegionTile[];
  ranked: (RegionValue & { name: string })[];
  money: boolean;
  unknown: string[];
  excluded: number;
  duplicate: boolean;
}

type Reading = { raw: string; figure: string; decimal: Decimal };
type Problem = 'unknown' | 'invalid' | 'no_values' | 'truncated' | 'empty';
type Result = { ok: false; problem: Problem } | { ok: true; map: RegionMap };

function shortName(id: Id, name: string): string {
  switch (id) {
    case 'north':
    case 'east':
    case 'madinah':
    case 'makkah':
      return t(`regions.short_${id}`);
    default:
      return name;
  }
}

// Only the 13 drawn values are scaled. Comparing integer units preserves ties and
// ordering even when two DECIMALs round to the same floating point value.
function layout(readings: Map<Id, Reading | null>): Pick<RegionMap, 'tiles' | 'ranked'> {
  const scale = Math.max(...Array.from(readings.values(), (item) => item?.decimal.scale ?? 0));
  const tiles = REGIONS.map(([id, col, row]) => {
    const name = t(`regions.${id}`);
    const region = { name, short: shortName(id, name), col, row };
    const entry = readings.get(id);
    if (!entry) return { ...region, value: null };
    const { raw, figure, decimal } = entry;
    const units = decimal.units * 10n ** BigInt(scale - decimal.scale);
    return { ...region, value: { raw, figure, units, level: 0 } };
  });
  const ascending = tiles.flatMap(({ value }) => value ? [value.units] : []).sort((a, b) => Number(a - b));
  const ranked = tiles.flatMap(({ name, value }) => {
    if (!value) return [];
    value.level = 1 + Math.floor(ascending.indexOf(value.units) * 5 / ascending.length);
    return [{ name, ...value }];
  }).sort((a, b) => Number(b.units - a.units));
  return { tiles, ranked };
}

export function computeRegions(result: QueryResult, visual: VisualConfig): Result {
  if (result.truncated) return { ok: false, problem: 'truncated' };
  if (result.rows.length === 0) return { ok: false, problem: 'empty' };
  const [measure] = visual.y;
  if (!measure || !visual.x || measure === visual.x || visual.y.length !== 1) return { ok: false, problem: 'invalid' };
  const x = result.columns.indexOf(visual.x);
  const y = result.columns.indexOf(measure);
  if (x < 0 || y < 0 || result.columns.lastIndexOf(visual.x) !== x || result.columns.lastIndexOf(measure) !== y) {
    return { ok: false, problem: 'invalid' };
  }

  const readings = new Map<Id, Reading | null>();
  const unknown: string[] = [];
  let excluded = 0;
  let duplicate = false;
  for (const row of result.rows) {
    const raw = row[x];
    const id = typeof raw === 'string' && raw.length <= 256 ? aliases.get(normalize(raw)) : undefined;
    if (!id || typeof raw !== 'string') {
      excluded++;
      if (unknown.length < 3) unknown.push(String(raw ?? '').trim().slice(0, 64) || t('regions.blank'));
      continue;
    }
    if (readings.has(id)) {
      duplicate = true;
      continue;
    }
    const cell = row[y];
    if (cell === null) {
      readings.set(id, null);
      continue;
    }
    const decimal = pivotValue(cell);
    if (!decimal || cell === undefined) return { ok: false, problem: 'invalid' };
    readings.set(id, { raw, figure: formatCell(cell), decimal });
  }
  if (!readings.size) return { ok: false, problem: 'unknown' };
  const { tiles, ranked } = layout(readings);
  if (!ranked.length) return { ok: false, problem: 'no_values' };
  return { ok: true, map: { tiles, ranked, money: visual.money.includes(measure), unknown, excluded, duplicate } };
}

export function regionText(title: string, map: RegionMap): string {
  const label = (entry: RegionMap['ranked'][number]) => `${entry.name} ${entry.figure}${map.money ? ` ${t('reader.riyal')}` : ''}`;
  const high = map.ranked[0];
  const low = map.ranked.at(-1);
  if (!high || !low) return t('regions.no_values');
  return fill(t('regions.summary'), { title, count: formatNumber(map.ranked.length), high: label(high), low: label(low) });
}

export function excludedRegions(map: RegionMap, total: number): string {
  const names = map.unknown.map((name) => fill(t('regions.name'), { name }));
  const extra = map.excluded - names.length;
  return fill(t('regions.excluded'), {
    count: formatNumber(map.excluded),
    total: formatNumber(total),
    names: joinList(names) + (extra > 0 ? ' ' + fill(t('regions.extra'), { count: formatNumber(extra) }) : ''),
  });
}
