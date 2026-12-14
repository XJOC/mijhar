import { apiPost } from '../../api/client';
import type { CardPlace, QuestionBody } from '../../api/questionTypes';
import type { NewDashboard, SourceKind } from '../../api/types';

export type DraftBody = {
  version: 1;
  grid: 24;
  engine: SourceKind;
  dashboard: NewDashboard & { ref: string };
  questions: (Omit<QuestionBody, 'visual_config'> & { ref: string; visual_config: Record<string, unknown> })[];
  placements: (Omit<CardPlace, 'question_id'> & { dashboard_ref: string; question_ref: string })[];
};

interface Preview {
  fingerprint: string;
  folder_name: string;
  project_name: string;
}

export type ReviewedDraft = Preview & { draft: DraftBody };

interface ImportedDraft {
  dashboard_id: number;
  question_ids: number[];
}

export async function previewDraft(draft: DraftBody): Promise<ReviewedDraft> {
  const preview = await apiPost<Preview>('/admin/drafts/preview', draft);
  return { ...preview, draft };
}

export function importDraft({ fingerprint, draft }: ReviewedDraft) {
  return apiPost<ImportedDraft>(`/admin/drafts/import/${encodeURIComponent(fingerprint)}`, draft);
}
