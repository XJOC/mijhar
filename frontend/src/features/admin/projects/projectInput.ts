import type { Project, ProjectConnectionInput, ProjectFields, SourceKind } from '../../../api/types';
import { isBlank, isEnvKey, isSlug, parsePositiveInt, type FieldErrors } from '../validate';

export type TextKey = 'name' | 'slug' | 'env_url_key' | 'db_name' | 'host' | 'port' | 'user' | 'password';
export type LimitKey = 'max_connections' | 'max_rows' | 'max_bytes' | 'query_timeout_ms';

/** Where the connection comes from: the fields on this screen, or a variable in the server's environment. */
export type ConnectionMethod = 'screen' | 'env';

/**
 * What the inputs hold: limits and the port stay text until the form is sent, so a half-typed
 * number is not lost. `password` is only ever what was typed this time, never the saved one.
 */
export type ProjectForm = Record<TextKey | LimitKey, string> & {
  kind: SourceKind;
  method: ConnectionMethod;
};

/** What the form sends. It does not ask whether the database is enabled, so the page that sends it says that. */
export type ProjectBody = Omit<ProjectFields, 'is_active'>;

export const DEFAULT_PORT = '3306';

/** The name SQLite gives the one database of a file; the server accepts no other (PROJECT_PLAN.md, 2.34). */
export const SQLITE_DB_NAME = 'main';

const MAX_HOST = 255;
const MAX_USER = 80;
const MAX_PASSWORD = 256;

/** What one unit typed on the screen is to the server, which counts bytes and milliseconds. */
const LIMIT_UNITS: Record<LimitKey, number> = { max_connections: 1, max_rows: 1, max_bytes: 1024 * 1024, query_timeout_ms: 1000 };

/** The defaults of the projects table (PROJECT_PLAN.md section 6): eight megabytes and ten seconds. */
export const EMPTY_PROJECT: ProjectForm = {
  name: '',
  slug: '',
  kind: 'mysql',
  method: 'screen',
  env_url_key: '',
  host: '',
  port: DEFAULT_PORT,
  user: '',
  password: '',
  db_name: '',
  max_connections: '3',
  max_rows: '5000',
  max_bytes: '8',
  query_timeout_ms: '10',
};

export const LIMIT_KEYS: readonly LimitKey[] = ['max_rows', 'max_bytes', 'query_timeout_ms', 'max_connections'];

/** A limit as the server counts it, or null when what was typed is not one. Half a second can be meant, half a row cannot. */
export function limitValue(key: LimitKey, text: string): number | null {
  const unit = LIMIT_UNITS[key];
  if (unit === 1) return parsePositiveInt(text);
  const value = /^\d+(\.\d+)?$/.test(text.trim()) ? Math.round(Number(text) * unit) : 0;
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/**
 * The identifier a database gets until somebody writes one: its own name, or for a file the variable
 * that holds its path, in the characters the server takes, with a number when another database has it.
 */
export function suggestedSlug(form: Pick<ProjectForm, 'kind' | 'db_name' | 'env_url_key'>, others: readonly Project[]): string {
  const text = form.kind === 'sqlite' ? form.env_url_key : form.db_name;
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const taken = new Set(others.map((other) => other.slug));
  let next = slug;
  for (let count = 2; slug !== '' && taken.has(next); count += 1) {
    next = `${slug}-${String(count)}`;
  }
  return next;
}

export function projectToForm(project: Project): ProjectForm {
  return {
    name: project.name,
    slug: project.slug,
    kind: project.kind,
    method: project.connection === null ? 'env' : 'screen',
    env_url_key: project.env_url_key ?? '',
    host: project.connection?.host ?? '',
    port: project.connection === null ? DEFAULT_PORT : String(project.connection.port),
    user: project.connection?.user ?? '',
    password: '',
    db_name: project.db_name,
    max_connections: String(project.max_connections),
    max_rows: String(project.max_rows),
    max_bytes: String(project.max_bytes / LIMIT_UNITS.max_bytes),
    query_timeout_ms: String(project.query_timeout_ms / LIMIT_UNITS.query_timeout_ms),
  };
}

/** The body that keeps a saved database as it is; no password in it means the saved one stays. */
export function keptFields({ connection, ...project }: Project): ProjectFields {
  return {
    name: project.name,
    slug: project.slug,
    kind: project.kind,
    env_url_key: project.env_url_key,
    connection: connection && { host: connection.host, port: connection.port, user: connection.user, password: null },
    db_name: project.db_name,
    max_connections: project.max_connections,
    max_rows: project.max_rows,
    max_bytes: project.max_bytes,
    query_timeout_ms: project.query_timeout_ms,
    is_active: project.is_active,
  };
}

/** The host, port and user a saved password was entered for, as the form shows them. */
export type SavedAddress = Pick<ProjectForm, 'host' | 'port' | 'user'>;

/**
 * A saved password goes only to the address it was entered for (PROJECT_PLAN.md, 2.27), so changing
 * host, port or user makes the password field required. `saved` is null when no password is saved.
 * The comparison uses what will be sent, so spaces around a field are not a change.
 */
export function passwordRequired(form: ProjectForm, saved: SavedAddress | null): boolean {
  if (saved === null || form.method !== 'screen') return false;
  return (
    form.host.trim() !== saved.host ||
    parsePositiveInt(form.port) !== parsePositiveInt(saved.port) ||
    form.user.trim() !== saved.user
  );
}

export type ProjectFormResult =
  | { ok: true; body: ProjectBody }
  | { ok: false; errors: FieldErrors<TextKey | LimitKey> };

function characters(text: string): number {
  return [...text].length;
}

/** The screen's own fields, checked with the server's limits (PROJECT_PLAN.md, 2.22). */
function connectionErrors(
  form: ProjectForm,
  errors: FieldErrors<TextKey | LimitKey>,
  saved: SavedAddress | null,
): ProjectConnectionInput | null {
  const host = form.host.trim();
  const user = form.user.trim();
  const port = parsePositiveInt(form.port);
  if (host === '') errors.host = 'form.required';
  else if (characters(host) > MAX_HOST || /\s/.test(host)) errors.host = 'projects.host_invalid';
  if (port === null || port > 65535) errors.port = 'projects.port_invalid';
  if (user === '') errors.user = 'form.required';
  else if (characters(user) > MAX_USER) errors.user = 'projects.user_invalid';
  if (characters(form.password) > MAX_PASSWORD) errors.password = 'projects.password_invalid';
  else if (form.password === '' && passwordRequired(form, saved)) errors.password = 'projects.password_new_address';
  if (errors.host !== undefined || errors.port !== undefined || errors.user !== undefined || errors.password !== undefined) {
    return null;
  }
  // An empty field keeps the saved password (or none): the server never sends it back, so it cannot be refilled.
  return { host, port: port ?? 0, user, password: form.password === '' ? null : form.password };
}

/**
 * Checks the form the way the server does and builds the request body when nothing is wrong.
 * `others` are the databases already there: no two share an identifier or a variable.
 */
export function parseProjectForm(form: ProjectForm, saved: SavedAddress | null = null, others: readonly Project[] = []): ProjectFormResult {
  const errors: FieldErrors<TextKey | LimitKey> = {};
  const slug = form.slug.trim();
  const envKey = form.env_url_key.trim();
  if (isBlank(form.name)) errors.name = 'form.required';
  // A SQLite file has one database, called main, so the form does not ask for it.
  if (form.kind !== 'sqlite' && isBlank(form.db_name)) errors.db_name = 'form.required';
  if (slug === '') errors.slug = 'form.required';
  else if (!isSlug(slug)) errors.slug = 'projects.slug_invalid';
  else if (others.some((other) => other.slug === slug)) errors.slug = 'projects.slug_taken';

  let connection: ProjectConnectionInput | null = null;
  if (form.method === 'env') {
    if (envKey === '') errors.env_url_key = 'form.required';
    else if (!isEnvKey(envKey)) errors.env_url_key = 'projects.env_key_invalid';
    else if (others.some((other) => other.env_url_key === envKey)) errors.env_url_key = 'projects.env_key_taken';
  } else {
    connection = connectionErrors(form, errors, saved);
  }

  const limits = {} as Record<LimitKey, number>;
  for (const key of LIMIT_KEYS) {
    const value = limitValue(key, form[key]);
    if (value === null) errors[key] = LIMIT_UNITS[key] === 1 ? 'projects.limit_invalid' : 'projects.limit_amount_invalid';
    else limits[key] = value;
  }
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    body: {
      name: form.name.trim(),
      slug,
      kind: form.kind,
      env_url_key: form.method === 'env' ? envKey : null,
      connection,
      db_name: form.kind === 'sqlite' ? SQLITE_DB_NAME : form.db_name.trim(),
      ...limits,
    },
  };
}
