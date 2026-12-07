import type { Widget } from '../../api/types';

// Literal class names, so Tailwind finds them in this file. The grid is one
// column on narrow screens and four from `md` up (PROJECT_PLAN.md section 9).
const SPAN_CLASS = ['md:col-span-1', 'md:col-span-2', 'md:col-span-3', 'md:col-span-4'] as const;

export const GRID_CLASS = 'grid grid-cols-1 gap-4 md:grid-cols-4';

/** Widgets in grid order: by position, then by id, as the server orders them. */
export function orderWidgets(widgets: readonly Widget[]): Widget[] {
  return [...widgets].sort((a, b) => a.position - b.position || a.id - b.id);
}

/** The column span of a widget on the four-column grid; a width outside 1..4 is clamped. */
export function spanClass(width: number): (typeof SPAN_CLASS)[number] {
  const columns = Math.min(Math.max(Math.trunc(width), 1), SPAN_CLASS.length);
  return SPAN_CLASS[columns - 1] ?? SPAN_CLASS[0];
}
