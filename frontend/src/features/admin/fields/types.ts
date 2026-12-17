export type FieldState = 'legacy' | 'protected' | 'suspended';
export type Mode = 'none' | 'all' | 'selected';
export type TableInput = { name: string; columns: string[] };

export type Decision = {
  role_id: number;
  mode: Mode;
  builder_only?: boolean;
  tables?: TableInput[];
};

export type Role = {
  id: number;
  name: string;
  users: number;
  mode: Mode;
  builder_only?: boolean | null;
  tables?: TableInput[] | null;
};

export type Settings = { state: FieldState; revision: number; roles: Role[] };
export type Choice = { name: string; columns: { name: string; column_type: string }[] };
export type Draft = { revision: number; roles: Decision[] };

export type ImpactItem = {
  kind: string;
  id: number;
  title: string;
  role_id: number | null;
  effect: string;
  count: number;
};

export type Preview = {
  impact: { items: ImpactItem[]; total: number };
  next: string | null;
  review: string | null;
};
