import type {
  Apply,
  Metric,
  MetricDraft,
  MetricReview,
  Model,
  ModelDraft,
  ModelQuestion,
  ModelReview,
  ModelSourceColumns,
  NewDerived,
  NewPlacement,
  Placed,
  Review,
  Stop,
} from './catalogTypes';
import { apiGet, apiPost, apiSend } from './client';
import type { QueryResult } from './types';

function projectScope(projectId: number, folderId: number) {
  return `project_id=${String(projectId)}&folder_id=${String(folderId)}`;
}

function modelScope(modelId: number, folderId: number) {
  return `model_id=${String(modelId)}&folder_id=${String(folderId)}`;
}

export function listModels(projectId: number, folderId: number, signal?: AbortSignal) {
  return apiGet<Model[]>(`/catalog/models?${projectScope(projectId, folderId)}`, signal);
}

export function modelSourceColumns(questionId: number, projectId: number, folderId: number, signal?: AbortSignal) {
  return apiGet<ModelSourceColumns>(
    `/questions?model_source_id=${String(questionId)}&${projectScope(projectId, folderId)}`,
    signal,
  );
}

export function previewModel(draft: ModelDraft, signal?: AbortSignal) {
  return apiPost<ModelReview>('/catalog/models/preview', draft, signal);
}

export function applyModel({ review_id, draft }: Apply<ModelDraft>) {
  return apiPost<Model>('/catalog/models/apply', { review_id, draft });
}

export async function stopModel({ id, revision }: Stop): Promise<void> {
  await apiSend<never>('POST', '/catalog/models/stop', { id, revision });
}

export function listDerived(modelId: number, folderId: number, signal?: AbortSignal) {
  return apiGet<ModelQuestion[]>(`/catalog/questions?${modelScope(modelId, folderId)}`, signal);
}

export function saveDerived(body: NewDerived) {
  return apiPost<ModelQuestion>('/catalog/questions', body);
}

export function runDerived(id: number, signal?: AbortSignal) {
  return apiPost<QueryResult>(`/catalog/questions/${String(id)}/run`, undefined, signal);
}

export function listMetrics(modelId: number, folderId: number, signal?: AbortSignal) {
  return apiGet<Metric[]>(`/catalog/metrics?${modelScope(modelId, folderId)}`, signal);
}

export function previewMetric(draft: MetricDraft, signal?: AbortSignal) {
  return apiPost<MetricReview>('/catalog/metrics/preview', draft, signal);
}

export function applyMetric({ review_id, draft }: Apply<MetricDraft>) {
  return apiPost<Metric>('/catalog/metrics/apply', { review_id, draft });
}

export async function discardReview({ review_id }: Review): Promise<void> {
  await apiSend<never>('POST', '/catalog/discard', { review_id });
}

export function placeMetric(body: NewPlacement) {
  return apiPost<Placed>('/catalog/place', body);
}
