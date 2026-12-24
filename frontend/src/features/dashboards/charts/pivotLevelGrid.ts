import { formatCell } from './format';
import type { PivotNode } from './pivotLevels';
import { decimalText, pivotValue } from './pivotTotals';

export function visiblePivotRows(root: PivotNode, open: ReadonlySet<string>): PivotNode[] {
  const rows: PivotNode[] = [];
  function visit(parent: PivotNode) {
    for (const child of parent.children) {
      rows.push(child);
      if (open.has(child.key)) visit(child);
    }
  }
  visit(root);
  return rows;
}

export function togglePivotRow(root: PivotNode, open: ReadonlySet<string>, key: string): ReadonlySet<string> {
  // Retain hidden descendants, but never accumulate keys beyond the current 500-node tree.
  const next = new Set<string>();
  function visit(parent: PivotNode) {
    for (const child of parent.children) {
      if (!child.children.length) continue;
      if (child.key === key ? !open.has(child.key) : open.has(child.key)) next.add(child.key);
      visit(child);
    }
  }
  visit(root);
  return next;
}

// Round the source decimal only at the display boundary, including carries past 2^53.
export function pivotLevelNumber(value: string): string {
  if (!value.includes('.')) return formatCell(value);
  const amount = pivotValue(value);
  if (!amount) return formatCell(value);
  let { units, scale } = amount;
  if (scale > 2) {
    const step = 10n ** BigInt(scale - 2);
    const half = step / 2n;
    units = (units + (units < 0n ? -half : half)) / step;
    scale = 2;
  }
  while (scale > 0 && units % 10n === 0n) {
    units /= 10n;
    scale--;
  }
  return formatCell(decimalText({ units, scale }));
}
