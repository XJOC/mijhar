import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { isNumericColumn } from '../dashboards/charts/axes';
import { fitsPivotAxis } from '../dashboards/charts/pivot';
import { regionId } from '../dashboards/charts/regionNames';

export type RareType = 'waterfall' | 'pivot' | 'map' | 'sankey';

export function rareType(type: ChartType): type is RareType {
  return type === 'pivot' || type === 'sankey' || type === 'waterfall' || type === 'map';
}

// More names than this across the top run off the screen, so the shorter list goes there.
export const ACROSS = 12;

interface PivotAxes {
  x: string;
  col_col: string;
}

export function countNames(result: QueryResult, name: string): number {
  const at = result.columns.indexOf(name);
  return new Set(result.rows.map((row) => row[at])).size;
}

/** Which of two names goes down the side and which across the top; null when neither way holds the answer. */
export function pivotAxes(result: QueryResult, first: string, second: string): PivotAxes | null {
  const across = countNames(result, second);
  const given = { x: first, col_col: second };
  const turned = { x: second, col_col: first };
  const ways = across > ACROSS && countNames(result, first) < across ? [turned, given] : [given, turned];
  const at = (name: string) => result.columns.indexOf(name);
  return ways.find(({ x, col_col }) => fitsPivotAxis(result, at(x), 'row') && fitsPivotAxis(result, at(col_col), 'column')) ?? null;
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
  if (type === 'pivot') {
    const axes = x === null || other === undefined ? null : pivotAxes(result, x, other);
    return { ...next, ...(axes ?? { col_col: other }) };
  }
  if (type === 'sankey') next.target = other;
  return next;
}

function fitsDimension(type: RareType, result: QueryResult, i: number, first: boolean): boolean {
  if (type === 'pivot') return fitsPivotAxis(result, i, first ? 'row' : 'column');
  return result.rows.every((row) => {
    const cell = row[i];
    if (type === 'sankey') return typeof cell === 'string' && cell.trim().length > 0;
    return cell === null || typeof cell === 'string';
  });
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
    return fitsDimension(type, result, i, name === v.x);
  });
}

/** A waterfall is a way up and down; amounts that only add up are plain columns. */
function goesBothWays(values: QueryResult['rows'][number]): boolean {
  return values.some((value) => Number(value) > 0) && values.some((value) => Number(value) < 0);
}

/** Suggestions describe the whole result. A user can still pick a subset manually. */
export function fittingTypes(result: QueryResult | null): RareType[] {
  if (!result || result.truncated || !result.rows.length) return [];
  const { columns, rows } = result;
  if (new Set(columns).size !== columns.length) return [];
  const dims = columns.filter((_, i) => !isNumericColumn(result, i));
  const [first, second] = dims;
  if (first !== undefined && second !== undefined && dims.length === 2 && columns.length >= 3) {
    const fits: RareType[] = dims.every((name) => fitsDimension('sankey', result, columns.indexOf(name), false)) ? ['sankey'] : [];
    return pivotAxes(result, first, second) === null ? fits : [...fits, 'pivot'];
  }
  if (dims.length !== 1 || columns.length !== 2) return [];
  const fits: RareType[] = [];
  const i = columns.indexOf(dims[0] ?? '');
  if (rows.length >= 3 && goesBothWays(rows.map((row) => row[1 - i] ?? null))) fits.push('waterfall');
  if (rows.every((row) => regionId(row[i]) !== undefined)) fits.push('map');
  return fits;
}
