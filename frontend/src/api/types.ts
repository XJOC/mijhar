// Every shape here is copied from "Shared shapes" in PROJECT_PLAN.md section 8,
// which the server follows too. Change the plan first, then this file.

/** GET /auth/me */
export interface Me {
  id: number;
  email: string;
  name: string;
  role: 'admin' | 'viewer';
}
