import type { ChartType, Widget } from '../../api/types';

// Literal class names, so Tailwind finds them in this file. Four columns, two
// at 760px and below (DESIGN.md, Layout).
const SPAN_CLASS = ['col-span-1', 'col-span-2', 'col-span-3', 'col-span-4'] as const;

export const BOARD_CLASS = 'grid grid-cols-4 max-phone:grid-cols-2';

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
export function spanClass(width: number, kind: ChartType): string {
  const columns = clampWidth(width);
  const phone = kind === 'kpi' && columns === 1 ? 'max-phone:col-span-1' : 'max-phone:col-span-2';
  return `${SPAN_CLASS[columns - 1] ?? SPAN_CLASS[0]} ${phone}`;
}
