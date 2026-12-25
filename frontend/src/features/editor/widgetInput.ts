import type { BuilderDef } from '../../api/builder';
import type { ChartType, DashboardFilter, QueryResult, NewWidget, VisualConfig, Widget, WidgetUpdate, WorkspaceDatabase } from '../../api/types';
import type { ChartProblem } from '../dashboards/charts/problem';
import { isBlank, type FieldErrors } from '../admin/validate';
import { databaseOf, type QueryWidget } from '../dashboards/cardKind';
import { tabWidgets } from '../dashboards/tabs';
import { HALF } from '../dashboards/units';
import { authorable } from '../questions/access';
import { pivotTotals } from './matrixSuggestion';
import { usesBuilderSummary } from './previewInput';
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
  /** 1 to 24 board units. */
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
    width: HALF,
    height: defaultHeight('table'),
    project_id: projectId,
    builder,
  };
}

/** The columns a question's drawing reads when nobody chose any: its first split along the axis, and every value. */
function questionAxes({ builder, visual_config: visual }: WidgetForm): VisualConfig {
  if (builder === null || builder.measures.length === 0 || visual.x !== null || visual.y.length > 0) return visual;
  return { ...visual, x: builder.breakdowns[0]?.as ?? null, y: builder.measures.map((measure) => measure.as) };
}

/**
 * A new chart type. Its settings start valid and the value columns it cannot
 * draw are dropped (see `visualOnType`). A new card whose height is still its
 * type's default takes the new type's default, as it did before the editor
 * held the height; a height the admin picked, or a saved one, stays.
 */
export function withType(form: WidgetForm, chartType: ChartType, isNew: boolean, result?: QueryResult | null): WidgetForm {
  const visual = visualOnType(chartType, chartType === 'table' ? form.visual_config : questionAxes(form));
  const followsType = isNew && form.height === defaultHeight(form.chart_type);
  const axes = result && chartType !== form.chart_type && rareType(chartType) ? initialAxes(chartType, result, visual) : visual;
  return {
    ...form,
    chart_type: chartType,
    visual_config: chartType === 'pivot' && axes !== visual ? { ...axes, ...pivotTotals(form.builder, axes.y[0]) } : axes,
    height: followsType ? defaultHeight(chartType) : form.height,
  };
}

export function summaryBuilder(form: WidgetForm, databases: readonly WorkspaceDatabase[], access: CardAccess): BuilderDef | null {
  if (access === 'looks' || !form.builder) return null;
  const db = databases.find(database => database.id === form.project_id);
  return db?.is_active && db.kind === 'mysql' && authorable(db) ? form.builder : null;
}

/** Summary rows are aggregates. They cannot carry a drill query or a destination from the previous display. */
export function withVisual(form: WidgetForm, visual_config: VisualConfig): WidgetForm {
  if (!usesBuilderSummary(visual_config)) return { ...form, visual_config };
  return { ...form, rows_sql: '', visual_config: visualFor(form.chart_type, visual_config) };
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
  if (form.chart_type === 'pivot' && form.visual_config.pivot_levels) return null;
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
  const visual_config = visualFor(form.chart_type, form.visual_config);
  return {
    title: form.title.trim(),
    chart_type: form.chart_type,
    sql_query: usesBuilderSummary(visual_config) ? '' : form.sql_query,
    visual_config,
    rows_sql: usesBuilderSummary(visual_config) || isBlank(form.rows_sql) ? null : form.rows_sql,
    width: form.width,
    height: form.height,
    project_id: form.project_id,
    tab_id: tabId,
    // null detaches a builder card, and is what a SQL card sends.
    builder: form.builder,
  };
}

type CardPayload = Pick<WidgetUpdate, 'sql_query' | 'rows_sql' | 'builder'> & {
  visual_config?: VisualConfig;
  filters?: DashboardFilter[];
};

/** A question can be placed on several boards. It has no destination or filter pair of its own. */
function forQuestion<T extends CardPayload>(body: T): T {
  const visual_config = { ...body.visual_config };
  delete visual_config.board_link;
  delete visual_config.period;
  const filters = body.filters?.map(filter => {
    if (!filter.depends_on) return filter;
    const copy = { ...filter };
    delete copy.depends_on;
    return copy;
  });
  return { ...body, visual_config, filters };
}

/**
 * The body as the person may send it, of a card or of a question. The server writes a question's SQL for everyone but the admin and takes none
 * from them; their rows source and SQL cards go back as they are, since a missing rows source deletes it. Of a card
 * on a database they do not use nothing a database would run is sent, which the server reads as "as saved".
 */
export function sentCard<T extends CardPayload>(body: T, access: CardAccess): T {
  const sent = 'folder_id' in body ? forQuestion(body) : body;
  // A resize bypasses the editor. Only the server writes the query for either summary.
  if (sent.visual_config && usesBuilderSummary(sent.visual_config)) {
    return { ...sent, sql_query: '', rows_sql: null, visual_config: { ...sent.visual_config, click: 'off' } };
  }
  if (access === 'looks') {
    return { ...sent, sql_query: '', rows_sql: null };
  }
  return access === 'uses' && sent.builder ? { ...sent, sql_query: '' } : sent;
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
