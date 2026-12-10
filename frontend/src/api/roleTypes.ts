// The roles an admin writes (PROJECT_PLAN.md section 8, "الأدوار"), shaped like
// the structs in bi-store's `repos/roles.rs`. "مدير" and "مشاهد" are not rows:
// they are `users.role`.

/** One folder a role grants, with everything under it. */
export interface RoleFolder {
  folder_id: number;
  can_build: boolean;
}

/** One database whose tables a role may browse. */
export interface RoleDatabase {
  project_id: number;
}

/** Everything one role grants; also `from_role` on a person's permissions, empty without a written role. */
export interface RoleGrants {
  folders: RoleFolder[];
  databases: RoleDatabase[];
}

/** The body of POST /admin/roles and PUT /admin/roles/:id. A save replaces every grant. */
export interface RoleInput extends RoleGrants {
  name: string;
}

/** GET /admin/roles, ordered by name. */
export interface WrittenRole extends RoleInput {
  id: number;
  /** How many users hold it. */
  users: number;
}

/** GET /admin/folders/:id/viewers: the active users who see the folder. */
export interface FolderViewers {
  user_ids: number[];
}
