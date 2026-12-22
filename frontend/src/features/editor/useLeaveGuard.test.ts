import { expect, test } from 'vitest';

import { written } from './useLeaveGuard';

const form = { title: 'Sales' };

test('only the save of the form that was sent, or a removal since opening, releases the editor', () => {
  expect(written([{ status: 'success', variables: form, submittedAt: 5 }], form, 1)).toBe(true);
  expect(written([{ status: 'error', variables: form, submittedAt: 5 }], form, 1)).toBe(false);
  expect(written([{ status: 'pending', variables: form, submittedAt: 5 }], form, 1)).toBe(false);
  // A preview that succeeds sends its own request, not the form.
  expect(written([{ status: 'success', variables: { path: 'preview' }, submittedAt: 5 }], form, 1)).toBe(false);
  expect(written([{ status: 'success', variables: undefined, submittedAt: 5 }], null, 1)).toBe(true);
  expect(written([{ status: 'success', variables: undefined, submittedAt: 0 }], null, 1)).toBe(false);
});
