// The requests of saved questions ("الأسئلة المحفوظة" in PROJECT_PLAN.md section 8).

import { apiGet, apiPost, apiSend } from './client';
import type { FilterValues, NewCardPlace, Question, QuestionBody, QuestionSummary, QueryResult, RunRequest, Widget } from './types';

// Runs sit under their own root: marking a question's details old must not run its SQL again.
export const questionKeys = {
  all: ['questions'] as const,
  list: (folderId: number | null) => ['questions', 'list', folderId ?? 'all'] as const,
  one: (id: number) => ['questions', id, 'view'] as const,
  runs: ['question-runs'] as const,
  run: (id: number, filters: FilterValues) => ['question-runs', id, filters] as const,
};

/** One folder's questions, or with null every question the user sees. */
export function questionListQuery(folderId: number | null) {
  return {
    queryKey: questionKeys.list(folderId),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      apiGet<QuestionSummary[]>(folderId === null ? '/questions' : `/questions?folder_id=${String(folderId)}`, signal),
  };
}

export function questionQuery(id: number) {
  return {
    queryKey: questionKeys.one(id),
    queryFn: ({ signal }: { signal: AbortSignal }) => apiGet<Question>(`/questions/${String(id)}`, signal),
  };
}

export function runPath(id: number): string {
  return `/questions/${String(id)}/run`;
}

export function questionRunQuery(id: number, filters: FilterValues) {
  return {
    queryKey: questionKeys.run(id, filters),
    queryFn: ({ signal }: { signal: AbortSignal }) => apiPost<QueryResult>(runPath(id), { filters } satisfies RunRequest, signal),
  };
}

export function createQuestion(body: QuestionBody) {
  return apiSend<Question>('POST', '/admin/questions', body);
}

export function updateQuestion(id: number, body: QuestionBody) {
  return apiSend<Question>('PUT', `/admin/questions/${String(id)}`, body);
}

export function removeQuestion(id: number) {
  return apiSend<never>('DELETE', `/admin/questions/${String(id)}`);
}

export function placeQuestion(body: NewCardPlace) {
  return apiSend<Widget>('POST', '/admin/widgets', body);
}

/** Turns a card's own query into a saved question; the card stays and shows it. */
export function saveCardAsQuestion(widgetId: number, folderId: number) {
  return apiSend<Widget>('POST', `/admin/widgets/${String(widgetId)}/question`, { folder_id: folderId });
}
