import { useState } from 'react';
import { useSearchParams } from 'react-router';

import type { DashboardView } from '../../api/types';
import { NotFound } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useProjects } from '../admin/adminQueries';
import { PagePadding } from '../dashboards/PagePadding';
import { useDashboard } from '../dashboards/useDashboard';
import { parseProjectId, tablesPath } from '../explorer/schema';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { DashboardPick } from './DashboardPick';
import { WidgetEditor } from './WidgetEditor';

/** What the editor shows before a dashboard is picked: no cards and no filters. */
const NO_DASHBOARD: DashboardView = { id: 0, folder_id: 0, title: '', description: '', filters: [], tabs: [], widgets: [], can_build: false, lock: null, delete_lock: null, filters_locked: false };

/**
 * `/editor/new?project=<id>&table=<name>`: a new card in the question builder with the table chosen, and no
 * dashboard until one is picked in the header (PROJECT_PLAN section 8, "المحرر والمنشئ"). The explorer links here.
 */
export function NewCardFromTablePage() {
  const [search] = useSearchParams();
  const projectId = parseProjectId(search.get('project') ?? undefined);
  const table = search.get('table');
  const [dashboardId, setDashboardId] = useState<number | null>(null);
  const tree = useWorkspaceTree();
  const projects = useProjects();
  // The editor stays mounted while the chosen dashboard loads, so a question already built is not lost.
  const chosen = useDashboard(dashboardId ?? 0, dashboardId !== null);
  const project = projects.data?.find((item) => item.id === projectId);
  if (projectId === null || (projects.isSuccess && project?.kind !== 'mysql')) {
    return (
      <PagePadding>
        <NotFound message={t('state.not_found')} />
      </PagePadding>
    );
  }
  if (!tree.isSuccess || !projects.isSuccess) {
    return (
      <PagePadding>
        <Skeleton lines={10} />
      </PagePadding>
    );
  }
  const base = tablesPath(projectId);
  const crumbs = [{ label: t('workspace.tables'), to: base }, ...(table === null ? [] : [{ label: table, to: `${base}/${encodeURIComponent(table)}` }])];
  return (
    <WidgetEditor
      key="new"
      dashboard={dashboardId === null ? NO_DASHBOARD : (chosen.data ?? NO_DASHBOARD)}
      widget={null}
      databaseId={projectId}
      databases={projects.data}
      entry={{ builder: true, table, needsDashboard: dashboardId === null || chosen.data === undefined }}
      chrome={{
        crumbs,
        cancelTo: table === null ? base : `${base}/${encodeURIComponent(table)}`,
        dashboardPick: <DashboardPick tree={tree.data} value={dashboardId} onChange={setDashboardId} />,
      }}
    />
  );
}
