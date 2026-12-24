import { expect, test } from 'vitest';

import { ApiError } from './client';
import { canRetry, isForbidden } from './errors';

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

test('a refusal of one change is not a lost right to read', () => {
  for (const code of ['forbidden', null]) expect(isForbidden(new ApiError(403, code))).toBe(true);
  for (const code of ['edit_locked', 'sql_not_allowed']) expect(isForbidden(new ApiError(403, code))).toBe(false);
  expect(isForbidden(new ApiError(409, 'board_shared'))).toBe(false);
  expect(isForbidden(new TypeError('Failed to fetch'))).toBe(false);
});
