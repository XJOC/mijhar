import { useCallback } from 'react';
import { useNavigate } from 'react-router';

import type { DashboardFilter, FilterValues } from '../../api/types';
import type { PickRequest } from './drillContext';
import { rowsPath, type RowsState } from './rowsLink';
import { rememberMark } from './rowsReturn';

/** Opens the rows page of a mark: one new history entry, so Back returns to the board and the mark. */
export function useShowRows(dashboardId: number, filters: readonly DashboardFilter[], applied: FilterValues) {
  const navigate = useNavigate();
  return useCallback(
    ({ target, cardId, figure }: PickRequest) => {
      rememberMark({ dashboardId, card: cardId, value: target.value });
      void navigate(rowsPath(dashboardId, { card: cardId, column: target.column, value: target.value }, filters, applied), {
        state: { figure } satisfies RowsState,
      });
    },
    [navigate, dashboardId, filters, applied],
  );
}
