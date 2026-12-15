import { apiPost, apiSend } from '../../api/client';
import type { Question, QuestionDashboard } from '../../api/types';

type Display = Pick<Question, 'title' | 'chart_type'>;
type Draft = { version: 1; question: Display; dashboard: { description: string } };
type Edit = { question_id: number; dashboard_id: number; draft: Draft };

export interface ReviewedEdit {
  review_id: string | null;
  edit: Edit;
  before: Display & {
    dashboard_title: string;
    description: string;
    dashboards: Pick<QuestionDashboard, 'id' | 'title'>[];
    hidden_dashboards: number;
    trashed_dashboards: number;
  };
}

export function previewEdit(edit: Omit<Edit, 'draft'> & { draft: unknown }) {
  return apiPost<ReviewedEdit>('/admin/edits/preview', edit);
}

export function applyEdit({ review_id, edit }: ReviewedEdit) {
  return apiSend<never>('POST', '/admin/edits/apply', { review_id, edit });
}

export function discardEdit(review_id: string) {
  return apiSend<never>('POST', '/admin/edits/discard', { review_id });
}

export const MAX_EDIT_BYTES = 4096;

function fields(value: unknown, names: string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.keys(value).length === names.length && names.every((key) => Object.hasOwn(value, key));
}

// Only send the three display fields. The server checks them against the
// original chart settings and rejects any extra fields independently.
export function parseEdit(raw: string) {
  if (new TextEncoder().encode(raw).length > MAX_EDIT_BYTES) return { error: 'edit_review.large' } as const;
  try {
    const draft: unknown = JSON.parse(raw);
    if (!fields(draft, ['version', 'question', 'dashboard']) || draft.version !== 1
      || !fields(draft.question, ['title', 'chart_type']) || !fields(draft.dashboard, ['description'])
      || typeof draft.question.title !== 'string' || typeof draft.question.chart_type !== 'string'
      || typeof draft.dashboard.description !== 'string') return { error: 'edit_review.invalid' } as const;
    // JSON.parse keeps the last duplicate. The fixed shape above has exactly six keys.
    if (Array.from(raw.matchAll(/"(?:\\.|[^"\\])*"\s*:?/g)).filter(([token]) => token.endsWith(':')).length !== 6) {
      return { error: 'draft.json' } as const;
    }
    return { draft };
  } catch {
    return { error: 'draft.json' } as const;
  }
}
