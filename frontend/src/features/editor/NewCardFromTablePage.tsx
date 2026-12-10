import { useState } from 'react';
import { useSearchParams } from 'react-router';

import type { DashboardView } from '../../api/types';
import { NotFound } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { LockLine } from '../dashboards/Lock';
import { PagePadding } from '../dashboards/PagePadding';
import { useDashboard } from '../dashboards/useDashboard';
import { parseProjectId, tablesPath } from '../explorer/schema';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { cardAccess, useCardDatabases } from './cardAccess';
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
  const admin = useMe().data?.role === 'admin';
  const tree = useWorkspaceTree();
  const { databases } = useCardDatabases(admin);
  // The editor stays mounted while the chosen dashboard loads, so a question already built is not lost.
  const chosen = useDashboard(dashboardId ?? 0, dashboardId !== null);
  const project = databases?.find((item) => item.id === projectId);
  if (projectId === null || (databases !== null && project?.kind !== 'mysql')) {
    return (
      <PagePadding>
        <NotFound message={t('state.not_found')} />
      </PagePadding>
    );
  }
  if (!tree.isSuccess || databases === null) {
    return (
      <PagePadding>
        <Skeleton lines={10} />
      </PagePadding>
    );
  }
  // A public link holds a builder off the whole dashboard, which the tree does not say.
  const held = chosen.data !== undefined && chosen.data.lock !== null;
  const base = tablesPath(projectId);
  const crumbs = [{ label: t('workspace.tables'), to: base }, ...(table === null ? [] : [{ label: table, to: `${base}/${encodeURIComponent(table)}` }])];
  return (
    <WidgetEditor
      key="new"
      dashboard={dashboardId === null ? NO_DASHBOARD : (chosen.data ?? NO_DASHBOARD)}
      widget={null}
      databaseId={projectId}
      databases={databases}
      access={cardAccess(admin, null, databases)}
      entry={{ builder: true, table, needsDashboard: dashboardId === null || chosen.data === undefined || held }}
      chrome={{
        crumbs,
        cancelTo: table === null ? base : `${base}/${encodeURIComponent(table)}`,
        dashboardPick: (
          <>
            <DashboardPick tree={tree.data} value={dashboardId} onChange={setDashboardId} />
            {held && <LockLine className="mt-2">{t('lock.dashboard')}</LockLine>}
          </>
        ),
      }}
    />
  );
}
