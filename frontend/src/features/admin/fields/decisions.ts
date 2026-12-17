import type { Decision, Draft, FieldState, Role, Settings, TableInput } from './api';

function validTables(tables?: TableInput[] | null): tables is TableInput[] {
  if (!tables?.length || tables.length > 64) return false;
  if (tables.reduce((sum, table) => sum + table.columns.length, 0) > 512) return false;
  if (new Set(tables.map(table => table.name)).size !== tables.length) return false;
  return tables.every(({ name, columns }) => name !== '' && columns.length > 0 &&
    columns.every(column => column !== '') && new Set(columns).size === columns.length);
}

export function verifiedTables(settings: Settings, role: Role, detail: Settings): TableInput[] | null {
  if (settings.revision !== detail.revision || settings.state !== detail.state) return null;
  const saved = detail.roles.find(item => item.id === role.id);
  if (role.mode !== 'selected' || saved?.mode !== 'selected' || saved.builder_only !== true ||
      role.builder_only !== true || !validTables(saved.tables)) return null;
  return saved.tables;
}

export function fixed(state: FieldState, role: Role) {
  return state === 'legacy' && role.mode === 'none';
}

export function allowsSql(state: FieldState, role: Role) {
  return state !== 'legacy' || (role.mode === 'all' && role.builder_only === false);
}

export function complete(state: FieldState, role: Role, decision?: Decision): boolean {
  if (!decision || decision.role_id !== role.id) return false;
  const { mode, builder_only, tables } = decision;
  if (mode === 'none') return builder_only === undefined && tables === undefined;
  if (state === 'legacy' && (role.mode !== 'all' || typeof role.builder_only !== 'boolean')) return false;
  if (mode === 'selected') return builder_only === true && validTables(tables);
  return mode === 'all' && tables === undefined &&
    (builder_only === true || (builder_only === false && allowsSql(state, role)));
}

export function makeDraft(settings: Settings, changes: ReadonlyMap<number, Decision>): Draft | null {
  const { state, revision } = settings;
  const roles: Decision[] = [];
  const ids = new Set<number>();
  for (const role of settings.roles) {
    if (ids.has(role.id)) return null;
    ids.add(role.id);
    let decision = changes.get(role.id);
    if (!decision && state === 'protected') continue;
    if (!decision && fixed(state, role)) decision = { role_id: role.id, mode: 'none' };
    if (!decision || !complete(state, role, decision)) return null;
    roles.push(decision);
  }
  for (const id of changes.keys()) if (!ids.has(id)) return null;
  return roles.length ? { revision, roles } : null;
}
