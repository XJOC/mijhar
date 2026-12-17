// The roles people hold (PROJECT_PLAN.md section 8, "الأدوار"), shaped like the
// structs in bi-store's `repos/roles.rs`. Each person holds one, and everything
// they may do is in it.

/** One folder a role grants, with everything under it. */
export interface RoleFolder {
  folder_id: number;
  can_build: boolean;
}

/** Original grants include SQL. The limited level excludes handwritten sources. */
export interface RoleDatabase {
  field_scope?: 'all' | 'selected';
  builder_only?: boolean;
  project_id: number;
}

/** Everything one role grants. */
export interface RoleGrants {
  folders: RoleFolder[];
  databases: RoleDatabase[];
}

/** The body of POST /admin/roles and PUT /admin/roles/:id. A save replaces every grant. */
export interface RoleInput extends RoleGrants {
  name: string;
}

/** GET /admin/roles: the admin role first, then the others by name. */
export interface WrittenRole extends RoleInput {
  id: number;
  /** The one role that may do everything: it holds no grants, and is neither changed nor deleted. */
  is_admin: boolean;
  /** How many users hold it. */
  users: number;
}

/** GET /admin/folders/:id/viewers: the active users who see the folder. */
export interface FolderViewers {
  user_ids: number[];
}
