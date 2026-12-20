// Every shape here is copied from "Shared shapes" in PROJECT_PLAN.md section 8,
// which the server follows too. Change the plan first, then this file.

import type { KpiPeriodOptions } from '../features/dashboards/charts/kpiPeriods';
import type { BuilderDef, TableColumn } from './builder';
import type { OutlineCard } from './navigation';
import type { CardQuestion } from './questionTypes';

export type { KpiPeriodOptions, TableColumn };

/** GET /auth/me */
export interface Me {
  /** Comparison only. Absent on older servers and during setup or sign-in. */
  access_revision?: string;
  id: number;
  email: string;
  name: string;
  /** "admin" for who holds the admin role, "viewer" for everyone else. */
  role: 'admin' | 'viewer';
  /** The one role they hold. The server always sends both; optional here only so older fixtures still type-check. */
  role_id?: number;
  role_name?: string;
}

/** GET /auth/methods. Provider-only installations also close first-run setup. */
export interface AuthMethods {
  setup: boolean;
  oidc: boolean;
  password: boolean;
}

/** POST /auth/setup */
export interface SetupRequest {
  email: string;
  name: string;
  password: string;
}

/** POST /auth/password */
export interface PasswordLogin {
  email: string;
  password: string;
}

/** GET /workspace/tree: only what the user may see, already ordered. */
export interface WorkspaceTree {
  /** The folders without a parent. */
  projects: WorkspaceFolder[];
  /** The databases the user's role uses, those that are off left out; the admin sees them all. */
  databases: WorkspaceDatabase[];
}

export interface WorkspaceFolder {
  id: number;
  name: string;
  /** Named only, as the way to a granted folder: no dashboards, and only the folders on the way. */
  path_only: boolean;
  /**
   * The user builds here: an admin everywhere, else on a build grant of this folder or one above. Always sent;
   * optional so that what only lists folders need not name it.
   */
  can_build?: boolean;
  /** Saved questions directly in it; 0 where it is only named. Always sent, optional like `can_build`. */
  question_count?: number;
  folders: WorkspaceFolder[];
  dashboards: WorkspaceDashboard[];
}

export interface WorkspaceDatabase extends Pick<Project, 'id' | 'name' | 'kind' | 'is_active'> {
  /** Protected sources also send builder_only explicitly, always true for selected. */
  field_scope?: 'all' | 'selected';
  builder_only?: boolean;
}

export interface WorkspaceDashboard {
  id: number;
  title: string;
  /** Cards that run a query; text and heading cards are not counted. */
  card_count: number;
  /** "2026-12-09 10:00:00", as the server stores it. */
  updated_at: string;
  /** Whether the signed-in user marked it, so the favorites come with the tree. */
  favorite: boolean;
  /** The first 12 cards by position (the first tab's, with tabs), for a thumbnail. */
  outline: OutlineCard[];
}

/**
 * One value of a query result. Every DECIMAL arrives as a string with its
 * exact digits ("47.10"), and integers past 2^53 as a string of digits, so the
 * browser drops no digit; `isDecimalText` tells them from other text. FLOAT,
 * DOUBLE and smaller integers are numbers. Dates arrive as strings too.
 */
export type Cell = string | number | boolean | null;

/** POST /widgets/:id/run and the editor preview (PROJECT_PLAN.md section 7, item 3). */
export interface QueryResult {
  columns: string[];
  rows: Cell[][];
  truncated: boolean;
  /** The server resolves relative dates and returns exclusive ends at a fixed execution time. */
  period?: KpiPeriodOptions;
}

/** How a KPI reads its result: one row, or a date column and a value column (PROJECT_PLAN 2.17). */
export type KpiMode = 'single' | 'series';

/** Which way a number should move to be good news; it decides the colour of a change or a band. */
export type Better = 'up' | 'down';

/** A progress card's goal: a fixed number or a column of the same row. The number is text, as DECIMAL is. */
export type Goal = { value: string } | { column: string };

/** A gauge's scale: two boundaries cut it into three bands, min < cuts[0] < cuts[1] < max. Numbers are text. */
export interface GaugeRange {
  min: string;
  max: string;
  cuts: [string, string];
}

export type BoardLinkFilter = { source: string; target: string };
export type BoardLink = { dashboard_id: number; column: string; target: string; filters: BoardLinkFilter[] };

export type PivotMeasure = { as: string; fn: 'count' | 'distinct' | 'sum' | 'avg' };
export type PivotLevels = { children: string[]; measures: PivotMeasure[] };

export type PeriodComparison = KpiPeriodOptions['comparison'];

/** The two filter names select a period within the source's inclusive coverage dates. */
export type PeriodConfig = {
  from: string;
  to: string;
  /** The server accepts UTC and Asia/Riyadh for civil DATE sources. */
  time_zone: string;
  coverage_start: string;
  coverage_end: string;
  comparison: PeriodComparison;
  custom_start?: string;
};

/**
 * Matches `VisualConfig` in bi-store: the column on the x axis, the value
 * columns, and the amount columns. The fields after `money` are the type
 * settings of plan 2.17; each is absent unless its chart type needs it, and
 * absent means the default.
 */
export interface VisualConfig {
  table_columns?: TableColumn[];
  /** A pivot's row dimension and a flow's source are x. Both use y[0] as their measure. */
  col_col?: string;
  target?: string;
  totals?: { rows: boolean; cols: boolean };
  pivot_levels?: PivotLevels;
  first_is_total?: boolean;
  end_total?: boolean;
  x: string | null;
  y: string[];
  /** Columns shown as riyal amounts; the server sends [] for widgets saved without it. */
  money: string[];
  /** kpi only. Default "single". */
  kpi_mode?: KpiMode;
  period?: PeriodConfig;
  /** kpi, progress and gauge. Default "up". */
  better?: Better;
  /** progress only, and required there. */
  goal?: Goal;
  /** gauge only, and required there. */
  range?: GaugeRange;
  /** combo only, and required there: the columns of `y` drawn as lines; the rest are bars. */
  lines?: string[];
  /** combo only. Absent means automatic: on when the largest values differ by more than 10 times. */
  second_axis?: boolean;
  /** Every chart type. Absent means "auto"; "off" turns off both the board filter and the rows page for the card. */
  click?: ClickMode;
  board_link?: BoardLink;
}

/** Matches `Click` in bi-store. */
export type ClickMode = 'auto' | 'off';

/** Matches `ChartType` in bi-store. */
export type ChartType = 'kpi' | 'line' | 'bar' | 'area' | 'pie' | 'table' | 'hbar' | 'combo' | 'funnel' | 'gauge' | 'progress' | 'pivot' | 'waterfall' | 'sankey' | 'map';

/** The two card kinds that hold text and never run a query (PROJECT_PLAN.md section 6, `004_tabs_cards.sql`). */
export type TextCardType = 'text' | 'heading';

export type Role = Me['role'];

/** GET /admin/users, ordered by email. */
export interface User {
  id: number;
  email: string;
  name: string;
  /** Read from the role they hold, never written. */
  role: Role;
  /** The one role they hold. */
  role_id: number;
  is_active: boolean;
  is_linked: boolean;
  has_password: boolean;
  /** The account was made by the person's first sign-in, not by an admin. */
  joined_by_sign_in: boolean;
}

export type * from './signInTypes';

/** POST /admin/users */
export interface NewUser {
  email: string;
  name: string;
  role_id: number;
}

/** PUT /admin/users/:id. Email and name do not change here. */
export interface UserUpdate {
  /** Written as sent, so a change to something else carries the current one. */
  role_id: number;
  is_active: boolean;
}

/** Matches the `projects.kind` CHECK; the server accepts only "mysql" for now. */
export type SourceKind = 'mysql' | 'postgres' | 'sqlite';

/** What the screen saved for a project that connects from its own fields; the password is never returned. */
export interface ProjectConnection {
  host: string;
  port: number;
  user: string;
  has_password: boolean;
}

/** The same fields in a request. `password: null` leaves the saved password as it is. */
export interface ProjectConnectionInput {
  host: string;
  port: number;
  user: string;
  password: string | null;
}

/**
 * The body of POST /admin/projects and PUT /admin/projects/:id: a project without its id.
 * Exactly one of `env_url_key` and `connection` is set (PROJECT_PLAN.md, 2.22).
 */
export interface ProjectFields {
  name: string;
  slug: string;
  kind: SourceKind;
  /** The name of the environment variable that holds the connection URL, never the URL itself. */
  env_url_key: string | null;
  connection: ProjectConnectionInput | null;
  db_name: string;
  max_connections: number;
  max_rows: number;
  max_bytes: number;
  query_timeout_ms: number;
  is_active: boolean;
}

/** GET /admin/projects, ordered by name. */
export interface Project extends Omit<ProjectFields, 'connection'> {
  id: number;
  connection: ProjectConnection | null;
}

/** GET /admin/folders: every folder, ordered by parent and then by place. */
export interface Folder {
  id: number;
  /** Null for a project. */
  parent_id: number | null;
  name: string;
  sort_order: number;
}

/** POST /admin/folders and PUT /admin/folders/:id. Another `parent_id` moves the folder and what is in it. */
export type FolderFields = Omit<Folder, 'id'>;

export type FilterKind = 'text' | 'number' | 'date';

/**
 * Where a filter's values come from when a query gives them: the database it
 * runs on and its SQL. The server sends `sql` to the admin, and to whoever builds
 * in the folder and uses that database.
 */
export interface ValuesQuery {
  project_id: number;
  sql?: string;
}

export interface DashboardFilter {
  name: string;
  label: string;
  kind: FilterKind;
  multiple: boolean;
  allowed_values: string[];
  /** Used for the initial view only when the URL omits this dashboard filter. */
  default_values?: string[];
  /**
   * Absent or null means no query. A filter has a typed box (neither list),
   * a fixed list (`allowed_values`) or a query list (`values_query`); the
   * server refuses both lists at once.
   */
  values_query?: ValuesQuery | null;
  /**
   * On a `date` filter: the name of the other `date` filter that ends the
   * period this one starts, so the viewer sees one Period chip over the two.
   * Absent for a filter with none.
   */
  range_to?: string;
  /** Name of the dashboard filter that supplies this list's parent value. */
  depends_on?: string;
}

/**
 * One widget in GET /dashboards/:id. `sql_query` and `rows_sql` are sent to the admin, and to whoever builds in the
 * folder and uses the card's database; for anyone else they are left out.
 */
export interface Widget {
  id: number;
  dashboard_id: number;
  /** The tab it sits in; null on a dashboard without tabs. */
  tab_id: number | null;
  title: string;
  chart_type: ChartType | TextCardType;
  sql_query?: string;
  /** The text of a `text` or `heading` card, and null for every other card. Viewers get it too. */
  body: string | null;
  visual_config: VisualConfig;
  /** Sent with `sql_query`: the query behind a clicked mark, or null when the card has none. */
  rows_sql?: string | null;
  /** For admins and those who build here: the question builder's definition, or null for a SQL card. */
  builder?: BuilderDef | null;
  /**
   * True when a click on a mark can open rows: the card has a rows source and `click` is not "off".
   * Viewers get it too. The server always sends it; it is optional here only so older fixtures still type-check.
   */
  rows?: boolean;
  position: number;
  width: number;
  /** 1 to 3 rows of the board's fixed row height. */
  height: number;
  /**
   * The card's cell on the four columns, counted from 1. Both are null until its tab is arranged,
   * and the card then flows by `position`.
   */
  col: number | null;
  row: number | null;
  /** The database the widget reads from. Null only on a text or heading card, which reads none. */
  project_id: number | null;
  /** Admins only, on cards that run a query: how many alerts the card has. */
  alerts?: CardAlerts;
  /** For a builder who is not an admin: an alert keeps them from changing or deleting the card. */
  locked?: boolean;
  /** The saved question the card shows, null for a card with content of its own. Always sent, optional like `rows`. */
  question?: CardQuestion | null;
}

/** What a dashboard shows beside a card that has alerts. */
export interface CardAlerts {
  count: number;
  met: number;
  failed: number;
}

/** Matches `Layout` in bi-store: cells touching with 1px seams, or apart with their own frames. */
export type Layout = 'seamed' | 'spaced';

/** The reply of POST and PUT /admin/dashboards: a dashboard without its widgets. */
export interface Dashboard {
  id: number;
  folder_id: number;
  title: string;
  description: string;
  filters: DashboardFilter[];
}

/** One tab of a dashboard. Filters belong to the whole dashboard, never to a tab. */
export interface Tab {
  id: number;
  name: string;
  position: number;
}

/** What the admin set on a dashboard that keeps a builder from deleting or moving it. */
export type DeleteLock = 'public_link' | 'alerts' | 'schedules';

/**
 * GET /dashboards/:id: the dashboard, its tabs, and its widgets ordered by position, with what the signed-in user
 * may do on it. The browser works out none of these itself.
 */
export interface DashboardView extends Dashboard {
  /** Ordered by position, then id; empty for a dashboard without tabs. */
  tabs: Tab[];
  widgets: Widget[];
  /** The user builds in its folder: an admin always. */
  can_build: boolean;
  /** Keeps a builder from changing anything on it. Null for an admin and for whoever does not build. */
  lock: 'public_link' | null;
  /** Keeps a builder from deleting or moving it. Null likewise. */
  delete_lock: DeleteLock | null;
  /** The filters it has are the admin's to change or delete; a builder may still add one. False otherwise. */
  filters_locked: boolean;
}

/** POST /admin/dashboards */
export type NewDashboard = Pick<Dashboard, 'folder_id' | 'title' | 'description' | 'filters'>;

/** PUT /admin/dashboards/:id. A `folder_id` other than the saved one moves the dashboard, to any project. */
export type DashboardUpdate = NewDashboard;

/** One card's cells in an arrangement. */
export interface ArrangedWidget {
  id: number;
  col: number;
  row: number;
  width: number;
  height: number;
}

/** PUT /admin/dashboards/:id/arrangement: every card of one tab, or of a dashboard without tabs (`tab_id` null). */
export interface Arrangement {
  tab_id: number | null;
  widgets: ArrangedWidget[];
}

/** PUT /admin/widgets/:id. A widget does not move to another dashboard. */
export interface WidgetUpdate {
  title: string;
  chart_type: ChartType;
  sql_query: string;
  visual_config: VisualConfig;
  /** Absent or null saves the card without a rows source: the body is the whole card. */
  rows_sql?: string | null;
  /** The question builder's definition. Absent or null saves a SQL card, and so detaches a builder card. */
  builder?: BuilderDef | null;
  position: number;
  /** 1 to 4: the grid has four columns. */
  width: number;
  /** 1 to 3 rows. */
  height: number;
  /** The database the card reads: a card that runs a query must name one. */
  project_id: number;
  /**
   * The tab the widget sits in. A dashboard with tabs refuses a widget saved
   * without one (422), so it is always sent; null on a dashboard without tabs.
   */
  tab_id: number | null;
}

/** POST /admin/widgets. The reply is a `Widget` with its `sql_query`. */
export interface NewWidget extends WidgetUpdate {
  dashboard_id: number;
}

/** What a preview runs: SQL on a database the person uses, or a question the server writes the SQL of. */
export type PreviewSource =
  | { sql: string; pivot_visual?: never }
  | { builder: BuilderDef; pivot_visual?: VisualConfig };

/** POST /projects/:id/preview-sql. `values` has the shape of `filters` in a run body. The reply is a `QueryResult`. */
export type PreviewSqlBody = PreviewSource & { filters: DashboardFilter[]; values: FilterValues };

/** The mark a rows request is about: the card's category column and the clicked value, sent as text and bound by the server. */
export interface RowsBy {
  column: string;
  value: string;
}

/** The body of POST /widgets/:id/rows and POST /widgets/:id/rows.csv (PROJECT_PLAN 2.24). The reply is a `QueryResult`. */
export interface RowsRequest extends RunRequest {
  by: RowsBy;
}

/** Filter values by name, always strings. An absent filter or an empty list means "no value". */
export type FilterValues = Record<string, string[]>;

/** The body of POST /widgets/:id/run and POST /widgets/:id/export.csv. `filters` is required, even empty. */
export interface RunRequest {
  filters: FilterValues;
}

/** The body of POST /dashboards/:id/export.xlsx. `tab_id` is null for every tab. */
export interface DashboardExportRequest {
  filters: FilterValues;
  tab_id: number | null;
}

/**
 * The `X-Export-Report` header of a dashboard workbook, URL-encoded JSON: what
 * the file lacks (PROJECT_PLAN.md section 8). A card that failed has no sheet;
 * a card that was cut has one, with `rows` rows.
 */
export interface ExportReport {
  /** Sheets in the file, the overview included. */
  sheets: number;
  failed: { id: number; title: string; code: string }[];
  truncated: { id: number; title: string; rows: number }[];
}

/**
 * GET /admin/public-links, newest first. The token is never in it: the
 * server keeps only its hash, and shows the token once, in the reply that
 * creates the link.
 */
export interface PublicLink {
  id: number;
  dashboard_id: number;
  dashboard_title: string;
  folder_name: string;
  project_name: string;
  /** The values the link runs every card with, by filter name. */
  filters: FilterValues;
  created_by_name: string;
  /** UTC, `YYYY-MM-DD HH:MM:SS`. */
  created_at: string;
  /** Noted at most once every 10 minutes, so it can lag; null until the first visit. */
  last_opened_at: string | null;
}

/** The reply of POST /admin/dashboards/:id/public-links: the link, and its 64-digit hex token, this once. */
export interface CreatedPublicLink extends PublicLink {
  token: string;
}

/** The body of POST /admin/dashboards/:id/public-links, with the rules of `RunRequest.filters`. */
export interface NewPublicLink {
  filters: FilterValues;
}

/** A filter a link fixed, by its title and values; its name stays with the admin. */
export interface PublicFilter {
  label: string;
  values: string[];
}

/** One card in GET /public/:token: no SQL, no project and no rows source. */
export interface PublicWidget {
  id: number;
  tab_id: number | null;
  title: string;
  chart_type: ChartType | TextCardType;
  body: string | null;
  visual_config: VisualConfig;
  position: number;
  width: number;
  height: number;
  col: number | null;
  row: number | null;
}

/** GET /public/:token, a type of its own and not `DashboardView` with fields removed. */
export interface PublicDashboard {
  title: string;
  description: string;
  layout: Layout;
  filters: PublicFilter[];
  tabs: Tab[];
  widgets: PublicWidget[];
}

/** POST /admin/projects/:id/test. A failure is an error code instead, like any other. */
export interface ConnectionTestResult {
  ok: boolean;
}

/** GET /projects/:id/schema: the tables and views of the project database, ordered by name. */
export interface Schema {
  tables: SchemaTable[];
}

export interface SchemaTable {
  name: string;
  /** The server's estimate (TABLE_ROWS), not an exact count; null for a view. */
  approx_rows: number | null;
  /** In table order. */
  columns: SchemaColumn[];
  /** Foreign keys to tables in the same database; a composite key gives one relation per column. */
  relations: SchemaRelation[];
}

export interface SchemaColumn {
  name: string;
  /** The type name without its size: "varchar", not "varchar(100)". */
  type: string;
  primary_key: boolean;
}

export interface SchemaRelation {
  column: string;
  ref_table: string;
  ref_column: string;
}

export type * from './mailTypes';
export type * from './questionTypes';
export type * from './roleTypes';
