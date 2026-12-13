import type { BuilderDef } from '../../api/builder';
import type { ChartType, QueryResult, NewWidget, VisualConfig, Widget, WidgetUpdate } from '../../api/types';
import type { ChartProblem } from '../dashboards/charts/problem';
import { isBlank, type FieldErrors } from '../admin/validate';
import { databaseOf, type QueryWidget } from '../dashboards/cardKind';
import { tabWidgets } from '../dashboards/tabs';
import { initialAxes, rareType, validAxes } from './rareAxes';
import { configProblem, visualFor, visualOnType } from './typeConfig';
import type { CardAccess } from './useBuilderCard';
import { nextPosition } from './widgetList';

/** What the widget screen edits. Position is set from the dashboard's list. */
export interface WidgetForm {
  title: string;
  chart_type: ChartType;
  sql_query: string;
  visual_config: VisualConfig;
  /** The query behind a clicked mark; blank means the card has none (saved as null). */
  rows_sql: string;
  /** 1 to 4 board columns. */
  width: number;
  /** 1 to 3 board rows. */
  height: number;
  /** The database the SQL runs on; the preview, the tables and completion follow it. */
  project_id: number;
  /** The question builder's definition, or null for a SQL card. The builder writes `sql_query` from it. */
  builder: BuilderDef | null;
}

/** The saved content of a card or of a question, as the editor opens it. */
export type SavedContent = Pick<QueryWidget, 'title' | 'chart_type' | 'sql_query' | 'visual_config' | 'rows_sql' | 'width' | 'height' | 'project_id' | 'builder' | 'rows'>;

/** The default width of `widgets.width` in the schema. */
const NEW_WIDGET_WIDTH = 2;

/** DESIGN.md: one row suits a KPI and a progress bar, two a chart. */
export function defaultHeight(chartType: ChartType): number {
  return chartType === 'kpi' || chartType === 'progress' ? 1 : 2;
}

/**
 * A table shows any result as it is, so a new widget needs no axes to start
 * with. It starts on `projectId`'s database until the admin picks another.
 */
export function emptyWidget(projectId: number, builder: BuilderDef | null = null): WidgetForm {
  return {
    title: '',
    chart_type: 'table',
    sql_query: '',
    visual_config: { x: null, y: [], money: [] },
    rows_sql: '',
    width: NEW_WIDGET_WIDTH,
    height: defaultHeight('table'),
    project_id: projectId,
    builder,
  };
}

/**
 * A new chart type. Its settings start valid and the value columns it cannot
 * draw are dropped (see `visualOnType`). A new card whose height is still its
 * type's default takes the new type's default, as it did before the editor
 * held the height; a height the admin picked, or a saved one, stays.
 */
export function withType(form: WidgetForm, chartType: ChartType, isNew: boolean, result?: QueryResult | null): WidgetForm {
  const visual = visualOnType(chartType, form.visual_config);
  const followsType = isNew && form.height === defaultHeight(form.chart_type);
  return {
    ...form,
    chart_type: chartType,
    visual_config: result && chartType !== form.chart_type && rareType(chartType) ? initialAxes(chartType, result, visual) : visual,
    height: followsType ? defaultHeight(chartType) : form.height,
  };
}

export function widgetToForm(widget: SavedContent): WidgetForm {
  return {
    title: widget.title,
    chart_type: widget.chart_type,
    sql_query: widget.sql_query ?? '',
    visual_config: widget.visual_config,
    rows_sql: widget.rows_sql ?? '',
    width: widget.width,
    height: widget.height,
    project_id: databaseOf(widget),
    builder: widget.builder ?? null,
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

/** What the server would refuse in the type's settings, and the Arabic sentence the card shows for it. */
export function setupProblem(form: WidgetForm, result?: QueryResult | null): ChartProblem | null {
  if (result && rareType(form.chart_type) && !validAxes(form.chart_type, form.visual_config, result)) {
    return { kind: 'rare_axes' };
  }
  return configProblem(form.chart_type, form.visual_config);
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
    visual_config: visualFor(form.chart_type, form.visual_config),
    rows_sql: isBlank(form.rows_sql) ? null : form.rows_sql,
    width: form.width,
    height: form.height,
    project_id: form.project_id,
    tab_id: tabId,
    // null detaches a builder card, and is what a SQL card sends.
    builder: form.builder,
  };
}

/**
 * The body as the person may send it, of a card or of a question. The server writes a question's SQL for everyone but the admin and takes none
 * from them; their rows source and SQL cards go back as they are, since a missing rows source deletes it. Of a card
 * on a database they do not use nothing a database would run is sent, which the server reads as "as saved".
 */
export function sentCard<T extends Pick<WidgetUpdate, 'sql_query' | 'rows_sql' | 'builder'>>(body: T, access: CardAccess): T {
  if (access === 'looks') {
    return { ...body, sql_query: '', rows_sql: null };
  }
  return access === 'uses' && body.builder !== null && body.builder !== undefined ? { ...body, sql_query: '' } : body;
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
