import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import * as client from '../../api/client';
import { t } from '../../i18n';
import { Assistant } from './Assistant';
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
  for (const text of ['Internal / Sales', 'Finance', t('assistant.audience'), 'SELECT SUM(amount)', t('assistant.confirm')]) {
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
