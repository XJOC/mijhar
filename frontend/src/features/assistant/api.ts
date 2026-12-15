import { apiGet, apiPost, apiSend } from '../../api/client';

export const operations = ['sum', 'average', 'count', 'group', 'month'] as const;
export type Operation = typeof operations[number];

export interface Shared {
  label: string;
  operation: Operation;
}

export type Mapping = Shared & { column: string };

export interface Policy {
  project_id: number;
  folder_id: number;
  table: string;
  fields: Mapping[];
}

export interface Grant {
  generation: string;
  remaining_seconds: number;
  catalog_used: boolean;
  fields: number[];
}

export interface Options {
  revision: string;
  fields: Shared[];
  linked: boolean;
  expired: boolean;
  grant: Grant | null;
}

export interface Proposal {
  version: 3;
  link: string;
  questions: { metric: number; dimension?: number; chart_type: 'bar' | 'line' | 'kpi' | 'pie' }[];
}

export interface ReviewRequest {
  title: string;
  draft: Proposal;
}

export interface Preview {
  review_id: string;
  folder: string[];
  database: string;
  viewers: number;
  cards: { title: string; sql: string; chart_type: Proposal['questions'][number]['chart_type'] }[];
}

const base = '/admin/assistant';
const link = base + '/link';
export const readPolicy = (role: number) => apiGet<Policy | null>(base + '/policies/' + String(role));
export const savePolicy = (role: number, policy: Policy | null) => apiSend<never>('PUT', base + '/policies/' + String(role), { policy });
export const options = (signal: AbortSignal) => apiGet<Options | null>(link, signal);
export const issue = (revision: string, fields: number[]) => apiPost<{ token: string; generation: string }>(link, { revision, fields });
export const revoke = () => apiSend<never>('DELETE', link);
export const preview = (request: ReviewRequest) => apiPost<Preview>(base + '/review', request);
export const publish = (request: ReviewRequest, review_id: string) =>
  apiPost<{ dashboard_id: number; question_ids: number[] }>(base + '/publish', { request, review_id });

export function metric(field: Shared) {
  return field.operation !== 'group' && field.operation !== 'month';
}

export function validName(label: string) {
  return label.trim() === label && [...label].length <= 48 && /[\p{L}\p{N}]/u.test(label)
    && /^[\p{L}\p{N} _()%\u002D\u066A]+$/u.test(label);
}

function position(id: unknown): id is number {
  return typeof id === 'number' && Number.isInteger(id) && id >= 0 && id < 24;
}

function validQuestion(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { metric, chart_type, dimension } = value as Partial<Proposal['questions'][number]>;
  if (!position(metric)) return false;
  const keys = Object.keys(value).length;
  if (chart_type === 'kpi') return keys === 2;
  return keys === 3 && position(dimension) && dimension !== metric
    && (chart_type === 'bar' || chart_type === 'line' || chart_type === 'pie');
}

export function readProposal(raw: string): Proposal | null {
  if (new TextEncoder().encode(raw).length > 8192) return null;
  try {
    const draft = JSON.parse(raw) as Partial<Proposal> | null;
    if (draft?.version !== 3 || Object.keys(draft).length !== 3 ||
      typeof draft.link !== 'string' || !/^[a-f0-9]{64}$/u.test(draft.link) ||
      !Array.isArray(draft.questions) || draft.questions.length < 1 || draft.questions.length > 24 ||
      !draft.questions.every(validQuestion)) return null;
    return draft as Proposal;
  } catch {
    return null;
  }
}
