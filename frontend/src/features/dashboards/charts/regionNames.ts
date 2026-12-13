import { foldName } from '../../find/matching';
import { ARTICLE } from '../valueSearch';
import labels from './regionAliases.json';

// Positions run west to east, independent of UI direction. Aliases are query data,
// so changing the interface language never changes the mapping or filter value.
export const REGIONS = [
  ['tabuk', 1, 1],
  ['jawf', 2, 1],
  ['north', 3, 1],
  ['madinah', 1, 2],
  ['hail', 2, 2],
  ['qassim', 3, 2],
  ['makkah', 1, 3],
  ['riyadh', 3, 3],
  ['east', 4, 3],
  ['baha', 1, 4],
  ['asir', 2, 4],
  ['najran', 3, 4],
  ['jazan', 1, 5],
] as const;

export type Id = (typeof REGIONS)[number][0];

const prefix = foldName(labels.prefix) + ' ';

function normalize(name: string): string {
  let folded = foldName(name).trim().replace(/\s+/g, ' ');
  if (folded.startsWith(prefix)) folded = folded.slice(prefix.length);
  return folded.startsWith(ARTICLE) ? folded.slice(ARTICLE.length) : folded;
}

const aliases = new Map<string, Id>();
for (const [id] of REGIONS) {
  for (const name of labels[id]) aliases.set(normalize(name), id);
}

export function regionId(raw: unknown): Id | undefined {
  return typeof raw === 'string' && raw.length <= 256 ? aliases.get(normalize(raw)) : undefined;
}
