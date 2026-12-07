import type { Project, ProjectFields, SourceKind } from '../../../api/types';
import { isBlank, isEnvKey, isSlug, parsePositiveInt, type FieldErrors } from '../validate';

export type TextKey = 'name' | 'slug' | 'env_url_key' | 'db_name';
export type LimitKey = 'max_connections' | 'max_rows' | 'max_bytes' | 'query_timeout_ms';

/** What the inputs hold: limits stay text until the form is sent, so a half-typed number is not lost. */
export type ProjectForm = Record<TextKey | LimitKey, string> & { kind: SourceKind; is_active: boolean };

/** The defaults of the projects table (PROJECT_PLAN.md section 6). */
export const EMPTY_PROJECT: ProjectForm = {
  name: '',
  slug: '',
  kind: 'mysql',
  env_url_key: '',
  db_name: '',
  max_connections: '3',
  max_rows: '5000',
  max_bytes: '8388608',
  query_timeout_ms: '10000',
  is_active: true,
};

export const LIMIT_KEYS: readonly LimitKey[] = ['max_connections', 'max_rows', 'max_bytes', 'query_timeout_ms'];

export function projectToForm(project: Project): ProjectForm {
  return {
    name: project.name,
    slug: project.slug,
    kind: project.kind,
    env_url_key: project.env_url_key,
    db_name: project.db_name,
    max_connections: String(project.max_connections),
    max_rows: String(project.max_rows),
    max_bytes: String(project.max_bytes),
    query_timeout_ms: String(project.query_timeout_ms),
    is_active: project.is_active,
  };
}

export type ProjectFormResult =
  | { ok: true; body: ProjectFields }
  | { ok: false; errors: FieldErrors<TextKey | LimitKey> };

/** Checks the form the way the server does and builds the request body when nothing is wrong. */
export function parseProjectForm(form: ProjectForm): ProjectFormResult {
  const errors: FieldErrors<TextKey | LimitKey> = {};
  const slug = form.slug.trim();
  const envKey = form.env_url_key.trim();
  if (isBlank(form.name)) errors.name = 'form.required';
  if (isBlank(form.db_name)) errors.db_name = 'form.required';
  if (slug === '') errors.slug = 'form.required';
  else if (!isSlug(slug)) errors.slug = 'projects.slug_invalid';
  if (envKey === '') errors.env_url_key = 'form.required';
  else if (!isEnvKey(envKey)) errors.env_url_key = 'projects.env_key_invalid';

  const limits = {} as Record<LimitKey, number>;
  for (const key of LIMIT_KEYS) {
    const value = parsePositiveInt(form[key]);
    if (value === null) errors[key] = 'projects.limit_invalid';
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
      env_url_key: envKey,
      db_name: form.db_name.trim(),
      ...limits,
      is_active: form.is_active,
    },
  };
}
