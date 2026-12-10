import type { CardPlace, Tab, TextCardType, VisualConfig, Widget, WidgetUpdate } from '../../api/types';
import { cardOf, databaseOf } from '../dashboards/cardKind';

/** The grid has four columns (PROJECT_PLAN.md section 9). */
export const WIDTHS: readonly number[] = [1, 2, 3, 4];

/** A card spans one to three rows of the board's fixed row height. */
export const HEIGHTS: readonly number[] = [1, 2, 3];

/** PUT of a text or heading card: no SQL, no project, and no axes. */
export interface TextCardUpdate {
  title: '';
  chart_type: TextCardType;
  sql_query: '';
  body: string;
  visual_config: Pick<VisualConfig, 'x' | 'y'>;
  position: number;
  width: number;
  height: number;
  tab_id: number | null;
}

export type CardUpdate = WidgetUpdate | TextCardUpdate | CardPlace;

export interface WidgetChange {
  id: number;
  body: CardUpdate;
}

/** What a list action may change; everything else goes back as saved. */
type Change = Partial<Pick<WidgetUpdate, 'position' | 'width' | 'height'>> & { tab_id?: number | null };

/** PUT replaces the whole widget, so everything not changed goes back as saved. */
export function toWidgetUpdate(widget: Widget, change: Change): CardUpdate {
  const place = {
    position: change.position ?? widget.position,
    tab_id: change.tab_id === undefined ? widget.tab_id : change.tab_id,
  };
  // A saved question's content is changed on its own page: from a board only its place and size are written.
  const asked = widget.question ?? null;
  if (asked !== null) {
    return { question_id: asked.id, width: change.width ?? widget.width, height: change.height ?? widget.height, ...place };
  }
  const card = cardOf(widget);
  if (card.kind === 'text') {
    const heading = card.widget.chart_type === 'heading';
    return {
      title: '',
      chart_type: card.widget.chart_type,
      sql_query: '',
      body: widget.body ?? '',
      visual_config: { x: null, y: [] },
      // A heading spans the board in one row, whatever was asked.
      width: heading ? widget.width : (change.width ?? widget.width),
      height: heading ? widget.height : (change.height ?? widget.height),
      ...place,
    };
  }
  return {
    title: widget.title,
    chart_type: card.widget.chart_type,
    // Admins always receive the SQL. A builder never does, and sends it blank, which the server reads as "as
    // saved"; the same goes for the rows source. An admin who sends them blank is refused with 422.
    sql_query: widget.sql_query ?? '',
    rows_sql: widget.rows_sql ?? null,
    // Left out, the server would take a builder card for a SQL card and drop its question.
    builder: widget.builder ?? null,
    visual_config: widget.visual_config,
    width: change.width ?? widget.width,
    height: change.height ?? widget.height,
    project_id: databaseOf(widget),
    ...place,
  };
}

/**
 * Moves the widget at `index` one step up (-1) or down (+1). Positions may
 * repeat (they default to 0), so the list is renumbered 0, 1, 2… and only
 * the widgets whose number changed are sent, as the folders screen does. On
 * a dashboard with tabs the list is one tab's cards.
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

/** A card moved to another tab goes to the end of it, at its own size. */
export function moveToTab(widget: Widget, target: Tab, targetWidgets: readonly Widget[]): WidgetChange {
  return { id: widget.id, body: toWidgetUpdate(widget, { tab_id: target.id, position: nextPosition(targetWidgets) }) };
}
