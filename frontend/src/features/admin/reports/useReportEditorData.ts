import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useParams, useSearchParams } from 'react-router';

import { fetchReport, reportKey } from '../../../api/reports';
import type { ReportDetail, User } from '../../../api/types';
import { newAlertParams } from '../../dashboards/alertLinks';
import { usePeekDashboard } from '../../dashboards/useDashboard';
import { useMailStatus } from '../../mail/useMailStatus';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { useUsers } from '../adminQueries';
import { dashboardsOf, type DashboardPlace } from '../alerts/cardIndex';
import { blankDraft, copiedFilters, draftFromReport, type ReportDraft } from './reportDraft';

export interface EditorReady {
  editingId: number | null;
  initial: ReportDraft;
  /** The dashboard is known and does not change: the editor opened from it, or edits a report. */
  fixedDashboard: boolean;
  saved: ReportDetail | null;
  places: readonly DashboardPlace[];
  users: readonly User[];
  offset: string;
}

export type ReportEditorData =
  | { status: 'loading' }
  | { status: 'error'; query: UseQueryResult }
  | { status: 'mail-off' }
  | ({ status: 'ready' } & EditorReady);

function positiveId(raw: string | undefined): number | null {
  const id = Number(raw);
  return raw !== undefined && Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * What the editor needs before it draws: the users, the mail status, the saved report when editing, the tree for
 * the dashboards' names, and the one dashboard it starts on.
 */
export function useReportEditorData(meId: number): ReportEditorData {
  const editingId = positiveId(useParams().id);
  const link = newAlertParams(useSearchParams()[0]);
  const users = useUsers();
  const mail = useMailStatus();
  const tree = useWorkspaceTree();
  const saved = useQuery({ queryKey: reportKey(editingId ?? 0), queryFn: ({ signal }) => fetchReport(editingId ?? 0, signal), enabled: editingId !== null });
  const dashboardId = editingId === null ? link.dashboard : (saved.data?.dashboard_id ?? null);
  const view = usePeekDashboard(dashboardId ?? 0, dashboardId !== null);

  const failed = [users, mail, tree, saved, view].find((query) => query.isError);
  if (failed !== undefined) {
    return { status: 'error', query: failed };
  }
  if (mail.isSuccess && !mail.data.configured) {
    return { status: 'mail-off' };
  }
  if (!users.isSuccess || !mail.isSuccess || !mail.data.configured || !tree.isSuccess || (editingId !== null && !saved.isSuccess) || (dashboardId !== null && !view.isSuccess)) {
    return { status: 'loading' };
  }
  const blank = blankDraft(meId, dashboardId);
  const initial =
    saved.data !== undefined ? draftFromReport(saved.data) : view.data === undefined ? blank : { ...blank, filters: copiedFilters(view.data, link.filters) };
  return {
    status: 'ready',
    editingId,
    initial,
    fixedDashboard: dashboardId !== null,
    saved: saved.data ?? null,
    places: dashboardsOf(tree.data),
    users: users.data,
    offset: mail.data.utc_offset,
  };
}
