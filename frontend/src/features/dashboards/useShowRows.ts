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
      const { column, value, split } = target;
      const click = { card: cardId, column, value, ...(split !== undefined && { split: { column: split.column, value: split.value } }) };
      void navigate(rowsPath(dashboardId, click, filters, applied), {
        state: { access, figure } satisfies RowsState,
      });
    },
    [client, access, navigate, dashboardId, filters, applied],
  );
}
