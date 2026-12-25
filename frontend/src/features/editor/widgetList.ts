import type { CardPlace, Tab, TextCardType, VisualConfig, Widget, WidgetUpdate } from '../../api/types';
import { cardOf, databaseOf } from '../dashboards/cardKind';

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

/** The card's own content as its PUT takes it, which replaces the whole card: everything goes back as saved. */
function contentOf(widget: Widget) {
  // A saved question's content is changed on its own page: from a board only its place and size are written.
  const asked = widget.question ?? null;
  if (asked !== null) {
    return { question_id: asked.id };
  }
  const card = cardOf(widget);
  if (card.kind === 'text') {
    return { title: '' as const, chart_type: card.widget.chart_type, sql_query: '' as const, body: widget.body ?? '', visual_config: { x: null, y: [] } };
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
    project_id: databaseOf(widget),
  };
}

/** A new widget goes after the last one. */
export function nextPosition(widgets: readonly Widget[]): number {
  return widgets.reduce((next, widget) => Math.max(next, widget.position + 1), 0);
}

/** A card moved to another tab goes to the end of it, at its own size. */
export function moveToTab(widget: Widget, target: Tab, targetWidgets: readonly Widget[]): WidgetChange {
  const place = { tab_id: target.id, position: nextPosition(targetWidgets), width: widget.width, height: widget.height };
  return { id: widget.id, body: { ...contentOf(widget), ...place } };
}
