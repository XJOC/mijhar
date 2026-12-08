import { useState } from 'react';

import { apiSend } from '../../api/client';
import type { DashboardView, Tab } from '../../api/types';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { newTabName, tabErrorMessage, tabRequests, type TabErrorContext, type TabRequest } from './tabInput';

/** What the line under the strip says about the last change: saved in up green, failed in coral. */
export interface TabStatus {
  kind: 'ok' | 'bad';
  text: string;
}

interface Run {
  /** Said when it succeeded. */
  done: (result: Tab | null) => string;
  context: TabErrorContext;
  /** Runs after it succeeded, with the tab the server made, if it made one. */
  then?: (result: Tab | null) => void;
}

/**
 * Every tab change saves at once (docs/design/tabs.md): one request, then the
 * dashboard is read again, then the status line says what happened.
 */
export function useTabActions(dashboard: DashboardView) {
  const [status, setStatus] = useState<TabStatus | null>(null);
  const send = useAdminMutation(
    (request: TabRequest) => apiSend<Tab>(request.method, request.path, request.body),
    [dashboardQueryKey(dashboard.id)],
  );

  function run(request: TabRequest, options: Run) {
    send.mutate(request, {
      onSuccess: (result) => {
        setStatus({ kind: 'ok', text: options.done(result) });
        options.then?.(result);
      },
      onError: (error) => setStatus({ kind: 'bad', text: tabErrorMessage(error, options.context) }),
    });
  }

  return {
    status,
    setStatus,
    busy: send.isPending,
    /** The last request's error, for a panel that shows its own. */
    error: send.error,
    run,
    /** A new tab in the last place; the screen opens it and puts its name into edit. */
    add: (then: (tab: Tab | null) => void) =>
      run(tabRequests.add(dashboard.id, newTabName(dashboard.tabs)), { done: () => t('tabs.added'), context: 'name', then }),
    /** Splits a dashboard without tabs: every card goes to the first. */
    split: (then: (tab: Tab | null) => void) =>
      run(tabRequests.split(dashboard.id, newTabName([]), t('tabs.first_name')), {
        done: () => t('tabs.split_done').replace('{name}', t('tabs.first_name')),
        context: 'name',
        then,
      }),
  };
}
