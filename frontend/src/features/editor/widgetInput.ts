import type { ChartType, NewWidget, VisualConfig, Widget, WidgetUpdate } from '../../api/types';
import { isBlank, type FieldErrors } from '../admin/validate';
import { nextPosition } from './widgetList';

/** What the widget screen edits. Position is set from the dashboard's list. */
export interface WidgetForm {
  title: string;
  chart_type: ChartType;
  sql_query: string;
  visual_config: VisualConfig;
  /** 1 to 4 board columns. */
  width: number;
  /** 1 to 3 board rows. */
  height: number;
}

/** The default width of `widgets.width` in the schema. */
const NEW_WIDGET_WIDTH = 2;

/** DESIGN.md: one row suits a KPI, two a chart. */
export function defaultHeight(chartType: ChartType): number {
  return chartType === 'kpi' ? 1 : 2;
}

/** A table shows any result as it is, so a new widget needs no axes to start with. */
export const EMPTY_WIDGET: WidgetForm = {
  title: '',
  chart_type: 'table',
  sql_query: '',
  visual_config: { x: null, y: [], money: [] },
  width: NEW_WIDGET_WIDTH,
  height: defaultHeight('table'),
};

export function widgetToForm(widget: Widget): WidgetForm {
  return {
    title: widget.title,
    chart_type: widget.chart_type,
    sql_query: widget.sql_query ?? '',
    visual_config: widget.visual_config,
    width: widget.width,
    height: widget.height,
  };
}

/** The server's checks: a title and SQL that are more than spaces. */
export function validateWidget(form: WidgetForm): FieldErrors<'title' | 'sql_query'> {
  const errors: FieldErrors<'title' | 'sql_query'> = {};
  if (isBlank(form.title)) {
    errors.title = 'form.required';
  }
  if (isBlank(form.sql_query)) {
    errors.sql_query = 'form.required';
  }
  return errors;
}

/** The SQL is sent as written; only the title is trimmed. */
function fields(form: WidgetForm): Omit<WidgetUpdate, 'position'> {
  return {
    title: form.title.trim(),
    chart_type: form.chart_type,
    sql_query: form.sql_query,
    visual_config: form.visual_config,
    width: form.width,
    height: form.height,
  };
}

/** A new widget goes after the dashboard's last one. */
export function toNewWidget(dashboardId: number, form: WidgetForm, widgets: readonly Widget[]): NewWidget {
  return {
    dashboard_id: dashboardId,
    ...fields(form),
    position: nextPosition(widgets),
  };
}

/** The position stays as saved; the dashboard's list moves widgets. */
export function toWidgetBody(widget: Widget, form: WidgetForm): WidgetUpdate {
  return { ...fields(form), position: widget.position };
}
