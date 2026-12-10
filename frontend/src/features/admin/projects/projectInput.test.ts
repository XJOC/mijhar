import { describe, expect, it } from 'vitest';

import type { Project } from '../../../api/types';
import { EMPTY_PROJECT, parseProjectForm, passwordRequired, projectToForm } from './projectInput';

const screen = {
  ...EMPTY_PROJECT,
  name: ' المبيعات ',
  slug: 'sales',
  host: ' db.example.com ',
  user: 'reader',
  db_name: 'sales',
};

const envMethod = { ...screen, method: 'env' as const, host: '', user: '', env_url_key: 'SALES_DB_URL' };

const LIMITS = { max_connections: 3, max_rows: 5000, max_bytes: 8388608, query_timeout_ms: 10000 };

describe('parseProjectForm from this screen', () => {
  it('builds the connection with the default port and no password change', () => {
    expect(parseProjectForm(screen)).toEqual({
      ok: true,
      body: {
        name: 'المبيعات',
        slug: 'sales',
        kind: 'mysql',
        env_url_key: null,
        connection: { host: 'db.example.com', port: 3306, user: 'reader', password: null },
        db_name: 'sales',
        ...LIMITS,
        is_active: true,
      },
    });
  });

  it('sends a typed password as it is, spaces included', () => {
    const result = parseProjectForm({ ...screen, password: ' p@ss/w:rd ' });
    expect(result.ok && result.body.connection?.password).toBe(' p@ss/w:rd ');
  });

  it('sends null for an empty password field, so a saved password is kept', () => {
    const result = parseProjectForm({ ...screen, password: '' });
    expect(result.ok && result.body.connection?.password).toBeNull();
  });

  it('marks every empty required field and ignores the variable name', () => {
    expect(parseProjectForm({ ...EMPTY_PROJECT, env_url_key: 'not valid' })).toEqual({
      ok: false,
      errors: {
        name: 'form.required',
        db_name: 'form.required',
        slug: 'form.required',
        host: 'form.required',
        user: 'form.required',
      },
    });
  });

});

describe('parseProjectForm screen field limits', () => {
  it('rejects a host with spaces or over 255 characters', () => {
    expect(parseProjectForm({ ...screen, host: 'db host' })).toMatchObject({ errors: { host: 'projects.host_invalid' } });
    expect(parseProjectForm({ ...screen, host: 'a'.repeat(256) })).toMatchObject({
      errors: { host: 'projects.host_invalid' },
    });
    expect(parseProjectForm({ ...screen, host: 'a'.repeat(255) }).ok).toBe(true);
  });

  it('keeps the port between 1 and 65535', () => {
    for (const port of ['0', '65536', '33o6', '', '3306.5']) {
      expect(parseProjectForm({ ...screen, port })).toMatchObject({ errors: { port: 'projects.port_invalid' } });
    }
    expect(parseProjectForm({ ...screen, port: '65535' }).ok).toBe(true);
    expect(parseProjectForm({ ...screen, port: '1' }).ok).toBe(true);
  });

  it('limits the user to 80 characters and the password to 256, counting characters not bytes', () => {
    expect(parseProjectForm({ ...screen, user: 'u'.repeat(81) })).toMatchObject({
      errors: { user: 'projects.user_invalid' },
    });
    expect(parseProjectForm({ ...screen, user: ' ' })).toMatchObject({ errors: { user: 'form.required' } });
    expect(parseProjectForm({ ...screen, password: 'p'.repeat(257) })).toMatchObject({
      errors: { password: 'projects.password_invalid' },
    });
    expect(parseProjectForm({ ...screen, password: 'ك'.repeat(256) }).ok).toBe(true);
  });
});

describe('parseProjectForm from an environment variable', () => {
  it('sends the variable name and no connection, whatever the screen fields hold', () => {
    expect(parseProjectForm({ ...envMethod, host: 'ignored', password: 'ignored' })).toEqual({
      ok: true,
      body: {
        name: 'المبيعات',
        slug: 'sales',
        kind: 'mysql',
        env_url_key: 'SALES_DB_URL',
        connection: null,
        db_name: 'sales',
        ...LIMITS,
        is_active: true,
      },
    });
  });

  it('requires the variable name and rejects a URL typed in its place', () => {
    expect(parseProjectForm({ ...envMethod, env_url_key: '' })).toMatchObject({
      errors: { env_url_key: 'form.required' },
    });
    expect(parseProjectForm({ ...envMethod, env_url_key: 'mysql://u:p@host/sales' })).toMatchObject({
      errors: { env_url_key: 'projects.env_key_invalid' },
    });
  });
});

describe('parseProjectForm shared fields', () => {
  it('rejects a slug outside its characters', () => {
    expect(parseProjectForm({ ...screen, slug: 'Sales DB' })).toMatchObject({
      errors: { slug: 'projects.slug_invalid' },
    });
  });

  it('rejects limits that are not whole numbers above zero', () => {
    const result = parseProjectForm({ ...screen, max_rows: '0', query_timeout_ms: '1.5' });
    expect(result).toEqual({
      ok: false,
      errors: { max_rows: 'projects.limit_invalid', query_timeout_ms: 'projects.limit_invalid' },
    });
  });
});

describe('projectToForm', () => {
  const base = {
    id: 7,
    name: 'Sales',
    slug: 'sales',
    kind: 'mysql' as const,
    db_name: 'sales',
    max_connections: 5,
    max_rows: 100,
    max_bytes: 1024,
    query_timeout_ms: 2000,
    is_active: false,
  };

  it('opens a project from its own fields on that method, with an empty password field', () => {
    const project: Project = {
      ...base,
      env_url_key: null,
      connection: { host: 'db.example.com', port: 3307, user: 'reader', has_password: true },
    };
    const form = projectToForm(project);
    expect(form).toMatchObject({ method: 'screen', host: 'db.example.com', port: '3307', user: 'reader', password: '' });
    const { id, ...rest } = project;
    expect(id).toBe(7);
    expect(parseProjectForm(form)).toEqual({
      ok: true,
      body: { ...rest, connection: { host: 'db.example.com', port: 3307, user: 'reader', password: null } },
    });
  });

  it('opens an environment project on the variable method', () => {
    const project: Project = { ...base, env_url_key: 'SALES_DB_URL', connection: null };
    const form = projectToForm(project);
    expect(form).toMatchObject({ method: 'env', env_url_key: 'SALES_DB_URL', port: '3306' });
    const { id, ...fields } = project;
    expect(id).toBe(7);
    expect(parseProjectForm(form)).toEqual({ ok: true, body: { ...fields, connection: null } });
  });
});

describe('a saved password is only kept for the address it was entered for', () => {
  const stored = { host: 'db.example.com', port: '3307', user: 'reader' };
  const form = { ...EMPTY_PROJECT, ...stored, name: 'Sales', slug: 'sales', db_name: 'sales' };

  it('asks for the password again when host, port or user changes', () => {
    expect(passwordRequired(form, stored)).toBe(false);
    expect(passwordRequired({ ...form, host: 'other.example.com' }, stored)).toBe(true);
    expect(passwordRequired({ ...form, port: '3308' }, stored)).toBe(true);
    expect(passwordRequired({ ...form, user: 'writer' }, stored)).toBe(true);
  });

  it('compares what will be sent, so stray spaces around the host are not a change', () => {
    expect(passwordRequired({ ...form, host: ' db.example.com ' }, stored)).toBe(false);
  });

  it('does not ask when no password is saved, or on the environment method', () => {
    expect(passwordRequired({ ...form, host: 'other.example.com' }, null)).toBe(false);
    expect(passwordRequired({ ...form, method: 'env', host: 'other.example.com' }, stored)).toBe(false);
  });

  it('refuses to send a changed address with an empty password field', () => {
    expect(parseProjectForm({ ...form, host: 'other.example.com' }, stored)).toMatchObject({
      ok: false,
      errors: { password: 'projects.password_new_address' },
    });
  });

  it('sends the changed address with a new password, and the same address without one', () => {
    const moved = parseProjectForm({ ...form, host: 'other.example.com', password: 'new' }, stored);
    expect(moved.ok && moved.body.connection).toEqual({ host: 'other.example.com', port: 3307, user: 'reader', password: 'new' });
    const same = parseProjectForm({ ...form, name: 'Sales 2' }, stored);
    expect(same.ok && same.body.connection?.password).toBeNull();
  });
});

describe('parseProjectForm for a SQLite file', () => {
  const lite = { ...envMethod, kind: 'sqlite' as const, db_name: '', env_url_key: 'SALES_DB_FILE' };

  it('sends main as the database, whatever the form holds', () => {
    for (const typed of ['', 'sales', 'MAIN', ' main ']) {
      const result = parseProjectForm({ ...lite, db_name: typed });
      expect(result.ok && result.body.db_name).toBe('main');
    }
  });

  it('is a variable and no connection, with the name checked as for any other kind', () => {
    expect(parseProjectForm(lite)).toEqual({
      ok: true,
      body: {
        name: 'المبيعات',
        slug: 'sales',
        kind: 'sqlite',
        env_url_key: 'SALES_DB_FILE',
        connection: null,
        db_name: 'main',
        ...LIMITS,
        is_active: true,
      },
    });
    expect(parseProjectForm({ ...lite, env_url_key: 'not valid' })).toEqual({
      ok: false,
      errors: { env_url_key: 'projects.env_key_invalid' },
    });
  });

  it('is read back from a saved project as it was saved', () => {
    const saved: Project = {
      id: 4,
      name: 'Lite',
      slug: 'lite',
      kind: 'sqlite',
      env_url_key: 'SALES_DB_FILE',
      connection: null,
      db_name: 'main',
      ...LIMITS,
      is_active: true,
    };
    const form = projectToForm(saved);
    expect(form).toMatchObject({ kind: 'sqlite', method: 'env', env_url_key: 'SALES_DB_FILE', db_name: 'main' });
  });
});

