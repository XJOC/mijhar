import type { DashboardFilter, FilterValues } from '../../api/types';
import { isListFilter, writeFilterValues } from './filters';
import type { ValueList, ValueOption } from './valueList';

export type LinkedPair = { parent: DashboardFilter; child: DashboardFilter };
export type Level = keyof LinkedPair;
export type ListEvidence = { kind: 'checking' | 'failed' | 'denied' | 'cut' } | { kind: 'list'; list: ValueList };
export type LinkedResult = {
  applied: FilterValues | null;
  parent?: ValueOption;
  child?: ValueOption;
  removed?: boolean;
  problem?: 'checking' | 'failed' | 'denied' | 'unknown' | 'cut';
  level?: Level;
};

function eligible(filter: DashboardFilter) {
  return isListFilter(filter) && !filter.multiple && filter.kind === 'text' && filter.allowed_values.length === 0;
}

/** A broken binding must never turn into two independent filters. */
export function linkedPair(filters: readonly DashboardFilter[]): LinkedPair | null | undefined {
  const children = filters.filter((filter) => filter.depends_on !== undefined);
  const [child] = children;
  if (!child) return undefined;
  const parents = filters.filter((filter) => filter.name === child.depends_on);
  const [parent] = parents;
  if (!parent || parents.length !== 1 || children.length !== 1 || child.name === parent.name) return null;
  if (!eligible(parent) || !eligible(child) || parent.values_query?.project_id !== child.values_query?.project_id) return null;
  if (filters.some((filter) => filter !== child && filter.name === child.name)) return null;
  return { parent, child };
}

export function member(evidence: ListEvidence, key?: string) {
  return evidence.kind === 'list' && !evidence.list.truncated ? evidence.list.options.find((option) => option.value === key) : undefined;
}

function missing(evidence: ListEvidence) {
  if (evidence.kind !== 'list') return evidence.kind;
  return evidence.list.truncated ? 'cut' : 'unknown';
}

export function resolveLinked(pair: LinkedPair, input: FilterValues, parents: ListEvidence, children: ListEvidence): LinkedResult {
  const region = input[pair.parent.name]?.[0];
  const city = input[pair.child.name]?.[0];
  const cleared = city ? { ...input, [pair.child.name]: [] } : input;
  if (parents.kind === 'denied' || children.kind === 'denied') {
    return { applied: null, problem: 'denied' };
  }
  if (!region) return { applied: cleared, removed: Boolean(city) };

  const parent = member(parents, region);
  if (!parent) return { applied: null, level: 'parent', problem: missing(parents) };
  if (!city) return { applied: input, parent };
  const child = member(children, city);
  if (child) return { applied: input, parent, child };
  const problem = missing(children);
  // Only a complete, authorized list can disprove membership.
  if (problem === 'unknown') return { applied: cleared, parent, removed: true };
  return { applied: null, parent, level: 'child', problem };
}

/** Preserve the original entry when it differs only in parameter order. */
export function linkedAddress(filters: readonly DashboardFilter[], values: FilterValues, params: URLSearchParams) {
  const next = writeFilterValues(filters, values, params);
  for (const { name } of filters) {
    const before = params.getAll(name);
    const after = next.getAll(name);
    if (before.length !== after.length || before.some((value, i) => value !== after[i])) return next;
  }
  return params;
}
