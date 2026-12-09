import type { ColumnRef, ComputedColumnRef, ResultRef, TableColumnRef } from '../../api/builder';

export function isComputedRef(ref: ColumnRef | ResultRef): ref is ComputedColumnRef {
  return 'computed' in ref;
}

export function isResultRef(ref: ColumnRef | ResultRef): ref is ResultRef {
  return 'result' in ref;
}

export function isTableColumnRef(ref: ColumnRef | ResultRef): ref is TableColumnRef {
  return 'table' in ref;
}

export function sameRef(a: ColumnRef, b: ColumnRef): boolean {
  if (isComputedRef(a) || isComputedRef(b)) {
    return isComputedRef(a) && isComputedRef(b) && a.computed === b.computed;
  }
  return a.table === b.table && a.name === b.name;
}
