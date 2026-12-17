import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { ApiError } from '../api/client';
import { FailedNote } from '../features/dashboards/ValueNotes';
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

function expectRecoveryTarget(tag: string | undefined) {
  expect(tag).toContain('max-phone:min-h-11');
  expect(tag).toContain('max-phone:min-w-11');
  expect(tag).toContain('h-auto!');
  expect(tag).toContain('max-w-full');
  expect(tag).toContain('whitespace-normal!');
  expect(tag).toContain('text-control');
}

test('home and retry allow larger text to wrap inside a phone touch target', () => {
  expectRecoveryTarget(render(new ApiError(404, 'not_found')).match(/<a [^>]*>/)?.[0]);
  expectRecoveryTarget(render(new ApiError(500, null)).match(/<button [^>]*>/)?.[0]);
});

test('a long filter name and the retained selection scroll with the retry action', () => {
  const name = 'city'.repeat(40);
  const html = renderToStaticMarkup(
    <FailedNote name={name} hasValues setupFor={null} error={new ApiError(500, null)} onRetry={() => undefined} />,
  );
  expect(html).toContain(name);
  expect(html).toContain(t('valuelist.failed_keep'));
  expect(html).toContain('overflow-y-auto');
  expect(html).toContain('wrap-anywhere');
  expectRecoveryTarget(html.match(/<button [^>]*>/)?.[0]);
});
