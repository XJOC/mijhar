import { expect, test } from 'vitest';

import { ApiError } from './client';
import { canRetry } from './errors';

test('a failure that a repeat cannot change offers no retry', () => {
  expect(canRetry(new ApiError(403, 'forbidden'))).toBe(false);
  expect(canRetry(new ApiError(404, 'not_found'))).toBe(false);
  expect(canRetry(new ApiError(422, 'invalid_input'))).toBe(false);
  expect(canRetry(new ApiError(422, 'sql_not_select'))).toBe(false);
  expect(canRetry(new ApiError(401, 'unauthenticated'))).toBe(false);
});

test('a failure that can pass on its own offers a retry', () => {
  expect(canRetry(new TypeError('Failed to fetch'))).toBe(true);
  expect(canRetry(new ApiError(500, 'internal'))).toBe(true);
  expect(canRetry(new ApiError(502, null))).toBe(true);
  expect(canRetry(new ApiError(503, 'source_unavailable'))).toBe(true);
  expect(canRetry(new ApiError(504, 'query_timeout'))).toBe(true);
  expect(canRetry(new ApiError(409, 'project_inactive'))).toBe(true);
});
