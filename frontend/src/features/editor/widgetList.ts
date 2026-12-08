import type { Widget, WidgetUpdate } from '../../api/types';

/** The grid has four columns (PROJECT_PLAN.md section 9). */
export const WIDTHS: readonly number[] = [1, 2, 3, 4];

/** A card spans one to three rows of the board's fixed row height. */
export const HEIGHTS: readonly number[] = [1, 2, 3];

export interface WidgetChange {
  id: number;
  body: WidgetUpdate;
}

/** PUT replaces the whole widget, so everything not changed goes back as saved. */
export function toWidgetUpdate(widget: Widget, change: Partial<Pick<WidgetUpdate, 'position' | 'width' | 'height'>>): WidgetUpdate {
  return {
    title: widget.title,
    chart_type: widget.chart_type,
    // Admins always receive the SQL. Were it missing, the server refuses the
    // blank value with 422 instead of saving an empty query.
    sql_query: widget.sql_query ?? '',
    visual_config: widget.visual_config,
    position: change.position ?? widget.position,
    width: change.width ?? widget.width,
    height: change.height ?? widget.height,
    project_id: widget.project_id,
  };
}

/**
 * Moves the widget at `index` one step up (-1) or down (+1). Positions may
 * repeat (they default to 0), so the list is renumbered 0, 1, 2… and only
 * the widgets whose number changed are sent, as the folders screen does.
 */
export function moveWidget(widgets: readonly Widget[], index: number, step: -1 | 1): WidgetChange[] {
  const moving = widgets[index];
  const other = widgets[index + step];
  if (moving === undefined || other === undefined) {
    return [];
  }
  const order = [...widgets];
  order[index] = other;
  order[index + step] = moving;
  return order.flatMap((widget, position) =>
    widget.position === position ? [] : [{ id: widget.id, body: toWidgetUpdate(widget, { position }) }],
  );
}

/** A new widget goes after the last one. */
export function nextPosition(widgets: readonly Widget[]): number {
  return widgets.reduce((next, widget) => Math.max(next, widget.position + 1), 0);
}
