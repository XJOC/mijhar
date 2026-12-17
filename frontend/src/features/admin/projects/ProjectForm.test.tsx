import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { ApiError } from '../../../api/client';
import { t } from '../../../i18n';
import { ProjectForm } from './ProjectForm';
import { ProjectRequestError } from './ProjectRequestError';
import { EMPTY_PROJECT, projectToForm } from './projectInput';

/** The radio input of one method, so a flag is read from its own tag. */
function radio(html: string, value: string): string {
  return html.match(new RegExp(`<input[^>]*value="${value}"[^>]*>`))?.[0] ?? '';
}

function render(initial = EMPTY_PROJECT, hasPassword = false): string {
  return renderToStaticMarkup(
    <ProjectForm initial={initial} hasPassword={hasPassword} submitLabel="save" pending={false} error={null} onSubmit={() => undefined} />,
  );
}

const saved = projectToForm({
  id: 1,
  name: 'Sales',
  slug: 'sales',
  kind: 'mysql',
  env_url_key: null,
  connection: { host: 'db.example.com', port: 3307, user: 'reader', has_password: true },
  db_name: 'sales',
  max_connections: 3,
  max_rows: 5000,
  max_bytes: 8388608,
  query_timeout_ms: 10000,
  is_active: true,
});

test('a new project starts on the screen method with port 3306', () => {
  const html = render();
  expect(radio(html, 'screen')).toContain('checked');
  expect(html).toContain('value="3306"');
  expect(html).toContain(t('projects.password_missing_hint'));
});

test('the password field is a new-password field and never carries a value', () => {
  const html = render(saved, true);
  const input = html.match(/<input[^>]*type="password"[^>]*>/)?.[0] ?? '';
  expect(input).toContain('autoComplete="new-password"');
  expect(input).toContain('value=""');
  expect(html).toContain(t('projects.password_saved_hint'));
  expect(html).toContain('value="db.example.com"');
});

test('the password hint changes only once the address differs from the saved one', () => {
  expect(render(saved, true)).not.toContain(t('projects.password_new_address'));
});

test('an environment project opens on its own method without the screen fields', () => {
  const html = render({ ...saved, method: 'env', env_url_key: 'SALES_DB_URL' }, false);
  expect(radio(html, 'env')).toContain('checked');
  expect(html).not.toContain('type="password"');
  expect(html).toContain('value="SALES_DB_URL"');
});

test('a PostgreSQL project cannot pick the screen method', () => {
  const html = render({ ...EMPTY_PROJECT, kind: 'postgres', method: 'env' });
  expect(radio(html, 'screen')).toContain('disabled');
});

test('the type list offers SQLite, and a SQLite project has no screen method and no database name', () => {
  const html = render({ ...EMPTY_PROJECT, kind: 'sqlite', method: 'env' });
  expect(html).toContain('<option value="sqlite"');
  expect(radio(html, 'screen')).toContain('disabled');
  expect(html).toContain(t('projects.method_screen_sqlite'));
  expect(html).not.toContain(t('projects.method_screen_postgres'));
  // The file's own name is fixed, so the form does not ask for it.
  expect(html).not.toContain(t('projects.db_name'));
  expect(html).not.toContain(t('projects.db_name_postgres'));
  expect(html).toContain(t('projects.env_url_key_hint_sqlite'));
  expect(html).not.toContain(t('projects.env_url_key_hint'));
});

test('MySQL and PostgreSQL keep their database name field', () => {
  expect(render()).toContain(t('projects.db_name'));
  expect(render({ ...EMPTY_PROJECT, kind: 'postgres', method: 'env' })).toContain(t('projects.db_name_postgres'));
});

test('leaving the screen method warns that the saved password goes with it', () => {
  expect(render({ ...saved, method: 'env' }, true)).toContain(t('projects.method_env_drops'));
});

test('secret key failures tell the admin what to do', () => {
  const missing = renderToStaticMarkup(<ProjectRequestError error={new ApiError(503, 'secret_key_missing')} />);
  const mismatch = renderToStaticMarkup(<ProjectRequestError error={new ApiError(503, 'secret_key_mismatch')} />);
  expect(missing).toContain('SECRET_KEY');
  expect(mismatch).toContain(t('projects.secret_key_mismatch'));
  expect(renderToStaticMarkup(<ProjectRequestError error={new ApiError(503, 'source_unavailable')} />)).toContain(
    t('errors.source_unavailable'),
  );
});

test('narrow source forms constrain every field grid and give submit a phone touch target', () => {
  for (const html of [render(), render({ ...EMPTY_PROJECT, method: 'env' })]) {
    expect(html.match(/grid-cols-1\b/g)).toHaveLength(4);
    expect(html).toContain('wrap-anywhere');
    expect(html).toContain('max-phone:[&amp;_button]:min-h-11');
    expect(html).toContain('max-phone:[&amp;_button]:whitespace-normal');
  }
});
