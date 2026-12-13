import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { isNumericColumn } from '../dashboards/charts/axes';
import { regionId } from '../dashboards/charts/regionNames';

export type RareType = 'waterfall' | 'pivot' | 'map' | 'sankey';

export function rareType(type: ChartType): type is RareType {
  return type === 'pivot' || type === 'sankey' || type === 'waterfall' || type === 'map';
}

function twoDimensions(type: RareType): boolean {
  return type === 'pivot' || type === 'sankey';
}

/** Choose explicit settings only when the user selects a new type, never over a saved card. */
export function initialAxes(type: RareType, result: QueryResult, visual: VisualConfig): VisualConfig {
  const names = result.columns;
  const numeric = (name: string) => isNumericColumn(result, names.indexOf(name));
  const value = visual.y.find((name) => names.includes(name) && numeric(name)) ?? names.find(numeric);
  const dimensions = names.filter((name) => name !== value && !numeric(name));
  const x = visual.x !== null && dimensions.includes(visual.x) ? visual.x : dimensions[0] ?? null;
  const other = dimensions.find((name) => name !== x);
  const next = { ...visual, x, y: value === undefined ? [] : [value] };
  if (type === 'pivot') next.col_col = other;
  if (type === 'sankey') next.target = other;
  return next;
}

export function validAxes(type: RareType, v: VisualConfig, result?: QueryResult | null): boolean {
  const names = [v.x, v.y[0]];
  if (twoDimensions(type)) names.push(type === 'pivot' ? v.col_col : v.target);
  if (v.y.length !== 1 || new Set(names).size !== names.length) return false;
  return names.every((name) => {
    if (!name?.trim()) return false;
    if (!result) return true;
    const i = result.columns.indexOf(name);
    if (i < 0 || result.columns.lastIndexOf(name) !== i) return false;
    if (name === v.y[0]) return isNumericColumn(result, i);
    return result.rows.every((row) => row[i] === null || typeof row[i] === 'string');
  });
}

/** Suggestions describe the whole result. A user can still pick a subset manually. */
export function fittingTypes(result: QueryResult | null): RareType[] {
  if (!result || result.truncated || !result.rows.length) return [];
  const { columns, rows } = result;
  if (new Set(columns).size !== columns.length) return [];
  const dims = columns.filter((_, i) => !isNumericColumn(result, i));
  if (dims.length === 2 && columns.length >= 3) return ['sankey', 'pivot'];
  if (dims.length !== 1 || columns.length !== 2) return [];
  const fits: RareType[] = [];
  if (rows.length >= 3) fits.push('waterfall');
  const i = columns.indexOf(dims[0] ?? '');
  if (rows.every((row) => regionId(row[i]) !== undefined)) fits.push('map');
  return fits;
}
