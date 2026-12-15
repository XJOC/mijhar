import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import * as client from '../../api/client';
import { plural, t } from '../../i18n';
import { Consent } from './EditReview';
import { applyEdit, discardEdit, parseEdit, previewEdit, type ReviewedEdit } from './editReviewApi';

const preview: ReviewedEdit = {
  review_id: 'browser-only',
  edit: {
    question_id: 7, dashboard_id: 5,
    draft: { version: 1, question: { title: 'Visits by city', chart_type: 'bar' }, dashboard: { description: 'Cities this week' } },
  },
  before: {
    title: 'Daily visits', chart_type: 'line', dashboard_title: 'Traffic', description: 'A week',
    dashboards: [{ id: 5, title: 'Traffic' }, { id: 22, title: 'Overview' }], hidden_dashboards: 2, trashed_dashboards: 1,
  },
};

function consent(review: ReviewedEdit) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <Consent preview={review} onClose={vi.fn()} onBack={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe('reviewing a saved question and dashboard', () => {
  it('keeps target IDs out of proposal files and rejects extra fields and duplicate keys before preview', () => {
    const { draft } = preview.edit;
    const raw = JSON.stringify(draft);
    expect(parseEdit(raw)).toEqual({ draft });
    expect(parseEdit(raw.replace('"version":1', '"version":2,"version":1'))).toEqual({ error: 'draft.json' });
    for (const extra of [{ question_id: 1 }, { dashboard: { id: 4, ...draft.dashboard } },
      { question: { ...draft.question, sql_query: 'SELECT 1' } }]) {
      expect(parseEdit(JSON.stringify({ ...draft, ...extra }))).toEqual({ error: 'edit_review.invalid' });
    }
    expect(parseEdit('ع'.repeat(2049))).toEqual({ error: 'edit_review.large' });
    expect(parseEdit('{')).toEqual({ error: 'draft.json' });
  });

  it('compares values, explains hidden and trashed impact and starts with approval disabled', () => {
    const html = consent(preview);
    for (const text of ['Daily visits', 'Visits by city', 'A week', 'Cities this week', 'Overview',
      t('widgets.type_line'), t('widgets.type_bar'), plural('question.hidden_boards', 2, '2'),
      plural('question.trashed_boards', 1, '1'), t('edit_review.restore')]) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain('browser-only');
    expect(html).toMatch(/<button[^>]*type="button"[^>]*disabled/);
    expect(html).not.toContain('type="submit"');
  });

  it('offers no approval when the reviewed values already match', () => {
    const before = { ...preview.before, ...preview.edit.draft.question, ...preview.edit.draft.dashboard };
    const html = consent({ ...preview, before, review_id: null });
    expect(html).toContain(t('edit_review.unchanged'));
    expect(html).not.toContain(t('edit_review.approve'));
    expect(html).not.toContain(t('edit_review.impact'));
  });

  it('keeps review, rejection and explicit approval separate and out of URLs', async () => {
    const post = vi.spyOn(client, 'apiPost').mockResolvedValue(preview);
    const send = vi.spyOn(client, 'apiSend').mockResolvedValue(null);
    try {
      const reviewed = await previewEdit(preview.edit);
      expect(post).toHaveBeenCalledExactlyOnceWith('/admin/edits/preview', preview.edit);
      expect(send).not.toHaveBeenCalled();
      await discardEdit('other');
      expect(send).toHaveBeenCalledExactlyOnceWith('POST', '/admin/edits/discard', { review_id: 'other' });
      await applyEdit(reviewed);
      expect(send).toHaveBeenNthCalledWith(2, 'POST', '/admin/edits/apply', { review_id: 'browser-only', edit: preview.edit });
    } finally {
      post.mockRestore();
      send.mockRestore();
    }
  });
});
