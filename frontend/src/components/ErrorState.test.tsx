import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { ApiError } from '../api/client';
import { t } from '../i18n';
import { ErrorState, NotFound } from './ErrorState';

function render(error: unknown): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <ErrorState error={error} onRetry={() => undefined} />
    </MemoryRouter>,
  );
}

test('a missing thing links back home in place of a retry that cannot help', () => {
  const html = render(new ApiError(404, 'not_found'));
  expect(html).toContain(t('state.not_found'));
  expect(html).not.toContain(t('errors.not_found'));
  expect(html).toContain('href="/"');
  expect(html).toContain(t('action.home'));
  expect(html).not.toContain(t('action.retry'));
});

test('a failure that can pass keeps the retry and has no link', () => {
  const html = render(new ApiError(503, 'unavailable'));
  expect(html).toContain(t('action.retry'));
  expect(html).not.toContain('href="/"');
});

test('a failure gives its Arabic cause and never the machine code', () => {
  const html = render(new ApiError(504, 'query_timeout'));
  expect(html).toContain(t('errors.query_timeout'));
  expect(html).not.toContain('query_timeout');
});

test('a page that does not exist says so and links back home', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <NotFound message={t('page.not_found')} />
    </MemoryRouter>,
  );
  expect(html).toContain(t('page.not_found'));
  expect(html).toContain('href="/"');
});
