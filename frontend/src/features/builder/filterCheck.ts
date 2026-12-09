import type { BuilderCondition, BuilderDef } from '../../api/builder';
import type { DashboardFilter, FilterKind } from '../../api/types';

export interface FilterProblem {
  /** Index in `conditions`. */
  condition: number;
  /** The filter name the condition uses. */
  name: string;
  /** `missing`: the dashboard has no such filter. `wrong_kind`: it has one of a kind the condition cannot read. */
  problem: 'missing' | 'wrong_kind';
}

/** The filter names a condition uses, with the kinds it can read them as. */
function usedFilters(condition: BuilderCondition): { name: string; kinds: FilterKind[] }[] {
  switch (condition.op) {
    case 'filter':
      return [{ name: condition.filter, kinds: ['text', 'number'] }];
    case 'filter_month':
      return [{ name: condition.filter, kinds: ['date'] }];
    case 'filter_range':
      return [condition.from, condition.to]
        .filter((name): name is string => name !== undefined && name !== null)
        .map((name) => ({ name, kinds: ['date'] }));
    default:
      return [];
  }
}

/**
 * Filters the saved question needs that the dashboard does not have, or has as another kind. The server
 * does not check this, since filters change after saving: the editor marks the condition instead.
 */
export function filterProblems(def: BuilderDef, filters: Pick<DashboardFilter, 'name' | 'kind'>[]): FilterProblem[] {
  const problems: FilterProblem[] = [];
  def.conditions.forEach((condition, index) => {
    for (const { name, kinds } of usedFilters(condition)) {
      const found = filters.find((f) => f.name === name);
      if (found === undefined) {
        problems.push({ condition: index, name, problem: 'missing' });
      } else if (!kinds.includes(found.kind)) {
        problems.push({ condition: index, name, problem: 'wrong_kind' });
      }
    }
  });
  return problems;
}
