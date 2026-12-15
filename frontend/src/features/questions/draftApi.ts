import { apiPost } from '../../api/client';
import type { CardPlace, QuestionBody } from '../../api/questionTypes';
import type { NewDashboard, SourceKind } from '../../api/types';

type DraftQuestion = Omit<QuestionBody, 'visual_config'> & { ref: string; visual_config: Record<string, unknown> };
type DraftPlacement = Omit<CardPlace, 'question_id'> & { dashboard_ref: string; question_ref: string };

type DraftDashboard = {
  grid: 24;
  dashboard: NewDashboard & { ref: string };
};

export type DraftBody = DraftDashboard & (
  | { version: 1; engine: SourceKind; questions: (DraftQuestion & { source?: never; engine?: never })[];
    placements: (DraftPlacement & { tab?: never })[] }
  | { version: 2; engine?: never; questions: (DraftQuestion & { source: string; engine: SourceKind })[];
    placements: (DraftPlacement & { tab?: string })[] }
);

interface Preview {
  fingerprint: string;
  folder_name: string;
  project_name: string;
  sources?: { source: string; project_name: string }[];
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
