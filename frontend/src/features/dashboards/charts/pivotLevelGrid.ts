import { formatCell } from './format';
import type { PivotNode } from './pivotLevels';
import { decimalText, pivotValue, type Decimal } from './pivotTotals';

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
function shownDecimal(value: string): Decimal | undefined {
  const amount = pivotValue(value);
  if (!amount) return undefined;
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
  return { units, scale };
}

/** The decimals a measure needs anywhere in its table, open or folded: every cell writes as many, so the points line up. */
export function pivotDecimals(node: PivotNode): number {
  const own = [...node.cells, node.total ?? null].map((value) => (value === null ? 0 : shownDecimal(value)?.scale ?? 0));
  return Math.max(0, ...own, ...node.children.map(pivotDecimals));
}

export function pivotLevelNumber(value: string, decimals: number): string {
  const amount = shownDecimal(value);
  if (!amount) return formatCell(value);
  const { units, scale } = amount;
  return formatCell(decimalText({ units: units * 10n ** BigInt(Math.max(0, decimals - scale)), scale: Math.max(scale, decimals) }));
}
