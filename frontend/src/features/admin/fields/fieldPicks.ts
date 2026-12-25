import { nameSearch } from '../../builder/labels';
import type { Choice, TableInput } from './api';

// Physical identifiers can contain "جوال" or "هاتف" in either UI language.
const phoneName = /(?:^|_)(?:phone|mobile|telephone|cellphone)(?:_?(?:number|no))?(?:_|$)|\u062C\u0648\u0627\u0644|\u0647\u0627\u062A\u0641/i;

export function isPhoneColumn({ name }: Choice['columns'][number]): boolean {
  return phoneName.test(name);
}

/** The ones that typed text finds, by the original name or by the one an admin wrote. */
export function matching<T extends { name: string }>(items: T[], query: string, written: (item: T) => string | null = () => null): T[] {
  const found = nameSearch(query);
  return items.filter((item) => found(item.name, written(item)));
}

export function selectionIssue(catalog: Choice[], value: TableInput[]) {
  const count = value.reduce((sum, table) => sum + table.columns.length, 0);
  if (value.length > 64 || count > 512) return 'fieldPicker.limit';
  const wanted = new Map(value.map(({ name, columns }) => [name, new Set(columns)]));
  if (wanted.size !== value.length) return 'fieldPicker.changed';

  // The stored scope includes physical types even though the draft sends names only.
  const stored: Choice[] = [];
  for (const { name, columns } of catalog) {
    const names = wanted.get(name);
    if (!names) continue;
    const selected = columns.filter((column) => names.has(column.name));
    if (!selected.length || selected.length !== names.size) return 'fieldPicker.changed';
    stored.push({ name, columns: selected });
  }
  if (stored.length !== value.length || stored.reduce((sum, item) => sum + item.columns.length, 0) !== count) {
    return 'fieldPicker.changed';
  }
  if (new TextEncoder().encode(JSON.stringify(stored)).length > 64 * 1024) return 'fieldPicker.limit';
  return null;
}

export function changeColumns(catalog: Choice[], value: TableInput[], name: string, columns: string[]) {
  const next = value.filter((item) => item.name !== name);
  if (columns.length) next.push({ name, columns });
  return selectionIssue(catalog, next) ?? next;
}
