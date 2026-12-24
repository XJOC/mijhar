import { apiPost } from './client';
import type { FilterValues } from './types';

type OpenBody = { column: string; value: string; filters: FilterValues };
export type BoardLinkReply = { dashboard_id: number; filters: FilterValues };

export function openBoardLink(widgetId: number, body: OpenBody, signal: AbortSignal): Promise<BoardLinkReply> {
  return apiPost<BoardLinkReply>(`/widgets/${String(widgetId)}/board-link`, body, signal);
}
