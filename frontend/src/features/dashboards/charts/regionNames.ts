import { foldName } from '../../find/matching';

// Positions run west to east, independent of UI direction. Aliases are query data,
// so changing the interface language never changes the mapping or filter value.
export const REGIONS = [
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

export type Id = (typeof REGIONS)[number][0];

function normalize(name: string): string {
  return foldName(name).trim().replace(/\s+/g, ' ').replace(/^منطقه /, '').replace(/^ال/, '');
}

const aliases = new Map<string, Id>();
for (const [id, , , ...names] of REGIONS) {
  for (const name of names) aliases.set(normalize(name), id);
}

export function regionId(raw: unknown): Id | undefined {
  return typeof raw === 'string' && raw.length <= 256 ? aliases.get(normalize(raw)) : undefined;
}
