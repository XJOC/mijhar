import type { Layout, Widget } from '../../api/types';

// Literal class names, so Tailwind finds them in this file. Four columns, two
// at 760px and below (DESIGN.md, Layout).
const SPAN_CLASS = ['col-span-1', 'col-span-2', 'col-span-3', 'col-span-4'] as const;
const ROW_SPAN_CLASS = ['row-span-1', 'row-span-2', 'row-span-3'] as const;

// Rows have one fixed height (--board-row in tokens.css), so cards in a row line up.
const BOARD_BASE = 'grid grid-cols-4 auto-rows-(--board-row) max-phone:grid-cols-2';

/**
 * Seamed cells touch and the seam shows through a 1px gap; spaced cells sit
 * 12px apart, each with its own frame (DESIGN.md, Layout).
 */
export function boardClass(layout: Layout): string {
  return layout === 'spaced'
    ? `${BOARD_BASE} gap-3`
    : `${BOARD_BASE} gap-px overflow-hidden rounded-md border border-seam bg-panel`;
}

/** Widgets in grid order: by position, then by id, as the server orders them. */
export function orderWidgets(widgets: readonly Widget[]): Widget[] {
  return [...widgets].sort((a, b) => a.position - b.position || a.id - b.id);
}

function clampWidth(width: number): number {
  return Math.min(Math.max(Math.trunc(width), 1), SPAN_CLASS.length);
}

/**
 * The column span of a widget: its width on four columns; on two, a one-wide
 * KPI keeps one column (two per row) and everything else spans both.
 */
export function spanClass(width: number, kind: Widget['chart_type']): string {
  const columns = clampWidth(width);
  const phone = kind === 'kpi' && columns === 1 ? 'max-phone:col-span-1' : 'max-phone:col-span-2';
  return `${SPAN_CLASS[columns - 1] ?? SPAN_CLASS[0]} ${phone}`;
}

/** The row span of a widget: its height, 1 to 3 rows; a height outside that is clamped. */
export function rowSpanClass(height: number): (typeof ROW_SPAN_CLASS)[number] {
  const rows = Math.min(Math.max(Math.trunc(height), 1), ROW_SPAN_CLASS.length);
  return ROW_SPAN_CLASS[rows - 1] ?? ROW_SPAN_CLASS[0];
}
