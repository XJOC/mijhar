// Every shape here is copied from "Shared shapes" in PROJECT_PLAN.md section 8,
// which the server follows too. Change the plan first, then this file.

/** GET /auth/me */
export interface Me {
  id: number;
  email: string;
  name: string;
  role: 'admin' | 'viewer';
}

/** GET /workspace/tree: only what the user may see, already ordered. */
export interface WorkspaceTree {
  projects: WorkspaceProject[];
}

export interface WorkspaceProject {
  id: number;
  name: string;
  slug: string;
  can_browse_tables: boolean;
  folders: WorkspaceFolder[];
}

export interface WorkspaceFolder {
  id: number;
  name: string;
  dashboards: WorkspaceDashboard[];
}

export interface WorkspaceDashboard {
  id: number;
  title: string;
}

/**
 * One value of a query result. Large integers and long DECIMAL values arrive
 * as strings so the browser does not round them; dates arrive as strings too.
 */
export type Cell = string | number | boolean | null;

/** POST /widgets/:id/run and the editor preview (PROJECT_PLAN.md section 7, item 3). */
export interface QueryResult {
  columns: string[];
  rows: Cell[][];
  truncated: boolean;
}

/** Matches `VisualConfig` in bi-store: the column on the x axis and the value columns. */
export interface VisualConfig {
  x: string | null;
  y: string[];
}

/** Matches `ChartType` in bi-store and the `widgets.chart_type` CHECK. */
export type ChartType = 'kpi' | 'line' | 'bar' | 'area' | 'pie' | 'table';
