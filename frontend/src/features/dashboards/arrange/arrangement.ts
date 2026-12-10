/* The one request that stores a tab's places. */
import { apiSend } from '../../../api/client';
import type { Arrangement } from '../../../api/types';
import { fold, type Box } from './placement';

export function arrangementOf(tabId: number | null, boxes: readonly Box[]): Arrangement {
  return { tab_id: tabId, widgets: fold(boxes).map(({ id, col, row, width, height }) => ({ id, col, row, width, height })) };
}

export function putArrangement(dashboardId: number, body: Arrangement) {
  return apiSend<never>('PUT', `/admin/dashboards/${String(dashboardId)}/arrangement`, body);
}
