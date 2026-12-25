import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import * as client from '../../api/client';
import { t } from '../../i18n';
import { Assistant, focusLinkResult } from './Assistant';
import { Approval } from './Review';
import { preview, publish, readProposal, validName, type Preview, type ReviewRequest } from './api';

const request: ReviewRequest = {
  title: 'Monthly sales',
  draft: { version: 3, link: 'a'.repeat(64), questions: [{ metric: 0, chart_type: 'kpi' }] },
};
const result: Preview = {
  review_id: 'private-review-id', viewers: 3, folder: ['Internal', 'Sales'], database: 'Finance',
  cards: [{ title: 'Revenue', chart_type: 'kpi', sql: 'SELECT SUM(amount) FROM orders' }],
};

it('separates metric proposals from legacy SQL or connector settings', () => {
  expect(readProposal(JSON.stringify(request.draft))).toEqual(request.draft);
  for (const raw of ['null', '{', JSON.stringify({ token: 'secret' }), JSON.stringify({ ...request.draft, version: 2 }),
    JSON.stringify({ ...request.draft, link: 'a'.repeat(8192) })]) expect(readProposal(raw)).toBeNull();
  const draft = request.draft;
  const kpi = draft.questions[0];
  for (const extra of [{ token: 'private' }, { sql: 'SELECT 1' }, { folder_id: 3 }]) {
    expect(readProposal(JSON.stringify({ ...draft, ...extra }))).toBeNull();
    expect(readProposal(JSON.stringify({ ...draft, questions: [{ ...kpi, ...extra }] }))).toBeNull();
  }
  for (const questions of [[], Array(25).fill(kpi), [null], [{ ...kpi, metric: 24 }],
    [{ ...kpi, chart_type: 'bar' }], [{ ...kpi, dimension: 1 }]]) {
    expect(readProposal(JSON.stringify({ ...draft, questions }))).toBeNull();
  }
  expect(validName('Revenue 2026')).toBe(true);
  for (const invalid of [' ', 'x\n', 'abc\u202ex', 'a'.repeat(49)]) expect(validName(invalid)).toBe(false);
});

it('shows audience and generated SQL with publication disabled until approved', () => {
  const html = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>
    <Approval request={request} result={result} close={vi.fn()} back={vi.fn()} />
  </QueryClientProvider>);
  for (const text of ['Internal / Sales', 'Finance', t('assistant.audience'), t('assistant.private'), 'SELECT SUM(amount)', t('assistant.confirm')]) {
    expect(html).toContain(text);
  }
  expect(html).not.toContain(result.review_id);
  expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
});

it('publishes only the reviewed request and its approval, never generated SQL', async () => {
  const post = vi.spyOn(client, 'apiPost').mockResolvedValueOnce(result).mockResolvedValueOnce({ dashboard_id: 1, question_ids: [2] });
  try {
    const check = await preview(request);
    expect(post).toHaveBeenCalledExactlyOnceWith('/admin/assistant/review', request);
    await publish(request, check.review_id);
    expect(post).toHaveBeenNthCalledWith(2, '/admin/assistant/publish', { request, review_id: check.review_id });
  } finally {
    post.mockRestore();
  }
});

it('keeps the draft dialog available with a server grant and no recoverable credentials', () => {
  const client = new QueryClient();
  client.setQueryData(['assistant-link'], {
    revision: 'policy-version', fields: [{ label: 'Monthly sales', operation: 'sum' }], linked: true,
    grant: { generation: 'opaque-id', remaining_seconds: 65, catalog_used: false, fields: [0] },
  });
  const html = renderToStaticMarkup(<QueryClientProvider client={client}>
    <Assistant back={vi.fn()} close={vi.fn()} />
  </QueryClientProvider>);
  for (const label of ['assistant.paste', 'assistant.revoke', 'assistant.waiting', 'builder.back'] as const) {
    expect(html).toContain(t(label));
  }
  expect(html).toContain('01:05');
  expect(html).not.toContain('opaque-id');
  expect(html).not.toContain(t('assistant.show'));
  expect(html).not.toContain(t('assistant.setup'));
  client.clear();
});

it.each([
  ['dialog', 'closed'], ['page', 'closed'], ['dialog', 'error'], ['page', 'error'],
])('keeps cancellation available in the %s after a status change to %s', async (entry, state) => {
  const cache = new QueryClient();
  const view = () => renderToStaticMarkup(<QueryClientProvider client={cache}>
    {entry === 'dialog' ? <Assistant back={vi.fn()} close={vi.fn()} /> : <Assistant>{null}</Assistant>}
  </QueryClientProvider>);
  cache.setQueryData(['assistant-link'], {
    revision: 'policy', fields: [{ label: 'Sales', operation: 'sum' }], linked: true, expired: false,
    grant: { generation: 'current', remaining_seconds: 60, catalog_used: true, fields: [0] },
  });
  expect(view()).toContain(t('assistant.paste'));
  if (state === 'closed') {
    cache.setQueryData(['assistant-link'], null);
  } else {
    await cache.fetchQuery({
      queryKey: ['assistant-link'], retry: false, staleTime: 0, queryFn: () => Promise.reject(new Error('offline')),
    }).catch(() => undefined);
  }
  const closed = view();
  expect(closed).toContain(t(state === 'closed' ? 'assistant.closed' : 'errors.network'));
  if (state === 'closed') {
    expect(closed).toMatch(/<p(?=[^>]*role="status")(?=[^>]*tabindex="-1")/i);
  } else {
    expect(closed).toMatch(/<p tabindex="-1"><span role="alert"/i);
  }
  const buttons = closed.match(/<button[^>]*>.*?<\/button>/gs) ?? [];
  for (const key of ['action.retry', 'assistant.revoke'] as const) {
    const button = buttons.find(markup => markup.includes(t(key)));
    expect(button).toContain('min-h-11');
    expect(button).toContain('whitespace-normal!');
    if (key === 'assistant.revoke') expect(button).not.toContain('disabled=""');
  }
  for (const key of ['paste', 'active', 'show', 'issue', 'revoked'] as const) {
    expect(closed).not.toContain(t(`assistant.${key}`));
  }
  expect(closed).not.toContain('Sales');
  cache.clear();
});

it('limits consent to the verified audience and explains protected databases in both languages', async () => {
  const ar = (await import('../../i18n/ar.json')).default;
  const en = (await import('../../i18n/en.json')).default;
  expect(ar['assistant.confirm']).toContain('تحقق');
  expect(en['assistant.confirm']).toContain('verified');
  expect(ar['assistant.private']).toContain('قاعدة محمية');
  expect(en['assistant.private']).toContain('protected database');
});

it('only restores lost focus after a user request removes its trigger', () => {
  const result = { focus: vi.fn() };
  const removed = { isConnected: false };
  focusLinkResult(null, result, true);
  focusLinkResult({ isConnected: true }, result, true);
  focusLinkResult(removed, result, false);
  expect(result.focus).not.toHaveBeenCalled();
  focusLinkResult(removed, result, true);
  expect(result.focus).toHaveBeenCalledOnce();
});
