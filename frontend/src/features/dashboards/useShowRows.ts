import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useNavigate } from 'react-router';

import { accessDenied, accessKey, currentAccessKey } from '../../api/session';
import type { DashboardFilter, FilterValues } from '../../api/types';
import { useMe } from '../auth/useMe';
import type { PickRequest } from './drillContext';
import { rowsPath, type RowsState } from './rowsLink';
import { rememberMark } from './rowsReturn';

/** Opens the rows page of a mark: one new history entry, so Back returns to the board and the mark. */
export function useShowRows(dashboardId: number, filters: readonly DashboardFilter[], applied: FilterValues) {
  const client = useQueryClient();
  const me = useMe();
  const access = me.isSuccess && me.data.access_revision ? accessKey(me.data) : undefined;
  const navigate = useNavigate();
  return useCallback(
    ({ target, cardId, figure }: PickRequest) => {
      if (!access || accessDenied() || currentAccessKey(client) !== access) return;
      rememberMark({ dashboardId, card: cardId, value: target.value });
      void navigate(rowsPath(dashboardId, { card: cardId, column: target.column, value: target.value }, filters, applied), {
        state: { access, figure } satisfies RowsState,
      });
    },
    [client, access, navigate, dashboardId, filters, applied],
  );
}
