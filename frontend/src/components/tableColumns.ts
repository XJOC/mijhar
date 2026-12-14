import type { Cell, TableColumn } from '../api/types';

export function tableColumns(names: string[], settings: readonly TableColumn[] = []) {
  const prefs = new Map(settings.map((item, rank) => [item.name, { ...item, rank }]));
  const all = names.map((name, index) => ({ name, index, pref: prefs.get(name) }));
  const shown = all.filter(({ pref }) => pref?.hidden !== true);
  // A changed SELECT can leave only previously hidden fields.
  return (shown.length === 0 ? all : shown).sort((a, b) => (a.pref?.rank ?? Infinity) - (b.pref?.rank ?? Infinity));
}

export function displayedCell(column: TableColumn | undefined, raw: Cell): string | undefined {
  if (column?.values === undefined || raw === null) return undefined;
  const key = String(raw);
  return Object.hasOwn(column.values, key) ? column.values[key] : undefined;
}

export function layoutColumns(names: string[], wide: boolean[], keys: boolean[], settings?: readonly TableColumn[]) {
  let fixed = 0;
  let spacing = 0;
  let count = 0;
  const columns = tableColumns(names, settings).map(({ name, index, pref }) => {
    const width = pref?.width ?? (keys[index] === true ? (name.length > 3 ? Math.min(200, 64 + name.length * 8) : 80) : undefined);
    const units = wide[index] === true ? 48 : 40;
    if (width === undefined) {
      spacing += units;
      count++;
    } else fixed += width;
    return { name, index, pref, width, units };
  });
  const minimum = `calc(var(--spacing) * ${String(spacing)} + ${String(fixed)}px)`;
  return { columns, minimum, count, width: count > 0 ? `max(100%, ${minimum})` : minimum };
}

export function columnSize(value: number) {
  return Math.max(64, Math.min(420, Math.round(value)));
}
