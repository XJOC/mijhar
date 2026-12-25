import type { UseQueryResult } from '@tanstack/react-query';
import { describe, expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import type { QueryResult } from '../../api/types';
import { cardState } from './AnalyticCard';

const result: QueryResult = { columns: ['n'], rows: [[1]], truncated: false };
const card = { chart_type: 'table' as const, visual_config: { x: null, y: [], money: [] } };

function failedRefresh(error: unknown) {
  return { isError: true, isRefetchError: true, isPending: false, isPlaceholderData: false, fetchStatus: 'idle', data: result, error } as unknown as UseQueryResult<QueryResult>;
}

describe('a refresh that failed', () => {
  test('leaves a board card its last numbers, marked as old', () => {
    for (const error of [new TypeError('offline'), new ApiError(500, null), new ApiError(409, 'project_inactive')]) {
      expect(cardState(card, failedRefresh(error), true)).toEqual({ kind: 'data', result, stale: true });
    }
  });

  test('does not where the board did not ask for it', () => {
    expect(cardState(card, failedRefresh(new ApiError(500, null))).kind).toBe('error');
  });

  test('takes the numbers away when the reader may no longer have them', () => {
    for (const status of [401, 403, 404, 422]) {
      expect(cardState(card, failedRefresh(new ApiError(status, null)), true).kind).toBe('error');
    }
  });

  test('takes a private card’s numbers away', () => {
    const shared = { ...card, chart_type: 'kpi' as const, shared_metric: true as const };
    expect(cardState(shared, failedRefresh(new ApiError(500, null)), true).kind).toBe('error');
  });
});
