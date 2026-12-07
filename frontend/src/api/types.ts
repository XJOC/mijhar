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
