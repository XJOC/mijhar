import { describe, expect, it } from 'vitest';

import type { ProjectFields } from '../../../api/types';
import { EMPTY_PROJECT, parseProjectForm, projectToForm } from './projectInput';

const filled = {
  ...EMPTY_PROJECT,
  name: ' المبيعات ',
  slug: 'sales',
  env_url_key: 'SALES_DB_URL',
  db_name: 'sales',
};

describe('parseProjectForm', () => {
  it('builds the body with the table defaults as numbers', () => {
    expect(parseProjectForm(filled)).toEqual({
      ok: true,
      body: {
        name: 'المبيعات',
        slug: 'sales',
        kind: 'mysql',
        env_url_key: 'SALES_DB_URL',
        db_name: 'sales',
        max_connections: 3,
        max_rows: 5000,
        max_bytes: 8388608,
        query_timeout_ms: 10000,
        is_active: true,
      },
    });
  });

  it('marks every empty required field', () => {
    expect(parseProjectForm(EMPTY_PROJECT)).toEqual({
      ok: false,
      errors: { name: 'form.required', db_name: 'form.required', slug: 'form.required', env_url_key: 'form.required' },
    });
  });

  it('rejects a slug or variable name outside its characters', () => {
    const result = parseProjectForm({ ...filled, slug: 'Sales DB', env_url_key: 'mysql://u:p@host/sales' });
    expect(result).toEqual({
      ok: false,
      errors: { slug: 'projects.slug_invalid', env_url_key: 'projects.env_key_invalid' },
    });
  });

  it('rejects limits that are not whole numbers above zero', () => {
    const result = parseProjectForm({ ...filled, max_rows: '0', query_timeout_ms: '1.5' });
    expect(result).toEqual({
      ok: false,
      errors: { max_rows: 'projects.limit_invalid', query_timeout_ms: 'projects.limit_invalid' },
    });
  });
});

describe('projectToForm', () => {
  it('round-trips a saved project into the same body', () => {
    const fields: ProjectFields = {
      name: 'Sales',
      slug: 'sales',
      kind: 'mysql',
      env_url_key: 'SALES_DB_URL',
      db_name: 'sales',
      max_connections: 5,
      max_rows: 100,
      max_bytes: 1024,
      query_timeout_ms: 2000,
      is_active: false,
    };
    expect(parseProjectForm(projectToForm({ id: 7, ...fields }))).toEqual({ ok: true, body: fields });
  });
});
