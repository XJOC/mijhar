import type { ChartType, NewWidget, VisualConfig, Widget, WidgetUpdate } from '../../api/types';
import { isBlank, type FieldErrors } from '../admin/validate';
import type { QueryWidget } from '../dashboards/cardKind';
import { tabWidgets } from '../dashboards/tabs';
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
  /** The project the SQL runs on; the preview, the tables and completion follow it. */
  project_id: number;
}

/** The default width of `widgets.width` in the schema. */
const NEW_WIDGET_WIDTH = 2;

/** DESIGN.md: one row suits a KPI, two a chart. */
export function defaultHeight(chartType: ChartType): number {
  return chartType === 'kpi' ? 1 : 2;
}

/**
 * A table shows any result as it is, so a new widget needs no axes to start
 * with. It runs on the dashboard's project until the admin picks another.
 */
export function emptyWidget(projectId: number): WidgetForm {
  return {
    title: '',
    chart_type: 'table',
    sql_query: '',
    visual_config: { x: null, y: [], money: [] },
    width: NEW_WIDGET_WIDTH,
    height: defaultHeight('table'),
    project_id: projectId,
  };
}

/**
 * A new chart type. A pie draws one value column, so it keeps the first. A
 * new card whose height is still its type's default takes the new type's
 * default, as it did before the editor held the height; a height the admin
 * picked, or a saved one, stays.
 */
export function withType(form: WidgetForm, chartType: ChartType, isNew: boolean): WidgetForm {
  const followsType = isNew && form.height === defaultHeight(form.chart_type);
  const y = chartType === 'pie' ? form.visual_config.y.slice(0, 1) : form.visual_config.y;
  return {
    ...form,
    chart_type: chartType,
    visual_config: { ...form.visual_config, y },
    height: followsType ? defaultHeight(chartType) : form.height,
  };
}

export function widgetToForm(widget: QueryWidget): WidgetForm {
  return {
    title: widget.title,
    chart_type: widget.chart_type,
    sql_query: widget.sql_query ?? '',
    visual_config: widget.visual_config,
    width: widget.width,
    height: widget.height,
    project_id: widget.project_id,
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

/**
 * The SQL is sent as written; only the title is trimmed. The tab is not
 * edited here (cards move between tabs in the dashboard editor), but a
 * dashboard with tabs refuses a save without it, so it goes with every one.
 */
function fields(form: WidgetForm, tabId: number | null): Omit<WidgetUpdate, 'position'> {
  return {
    title: form.title.trim(),
    chart_type: form.chart_type,
    sql_query: form.sql_query,
    visual_config: form.visual_config,
    width: form.width,
    height: form.height,
    project_id: form.project_id,
    tab_id: tabId,
  };
}

/** A new widget goes after the last one of its tab (of the dashboard, when it has no tabs). */
export function toNewWidget(dashboardId: number, form: WidgetForm, widgets: readonly Widget[], tabId: number | null): NewWidget {
  return {
    dashboard_id: dashboardId,
    ...fields(form, tabId),
    position: nextPosition(tabWidgets(widgets, tabId === null ? null : { id: tabId })),
  };
}

/** The position stays as saved; the dashboard's list moves widgets. */
export function toWidgetBody(widget: Widget, form: WidgetForm): WidgetUpdate {
  return { ...fields(form, widget.tab_id), position: widget.position };
}
