import type { UseQueryResult } from '@tanstack/react-query';
import { useParams, useSearchParams } from 'react-router';

import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useProjects } from '../admin/adminQueries';
import { isTextCard } from '../dashboards/cardKind';
import { PagePadding } from '../dashboards/PagePadding';
import { useDashboard } from '../dashboards/useDashboard';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { WidgetEditor } from './WidgetEditor';

/** `/admin/dashboards/:id/widgets/new` */
export function NewWidgetPage() {
  const dashboardId = Number(useParams().id);
  return <WidgetLoader dashboardId={dashboardId} widgetId={null} />;
}

/**
 * `/admin/widgets/:id?dashboard=<id>`. There is no GET for one widget: it is
 * read from its dashboard, whose id the link carries.
 */
export function EditWidgetPage() {
  const widgetId = Number(useParams().id);
  const [search] = useSearchParams();
  const dashboardId = Number(search.get('dashboard'));
  if (!Number.isSafeInteger(dashboardId) || dashboardId <= 0) {
    return (
      <PagePadding>
        <NotFound message={t('state.not_found')} />
      </PagePadding>
    );
  }
  return <WidgetLoader dashboardId={dashboardId} widgetId={widgetId} />;
}

interface WidgetLoaderProps {
  dashboardId: number;
  widgetId: number | null;
}

/** A query that has not loaded yet, in the page's padding: its skeleton, or its error with a retry. */
function Waiting<T>({ query }: { query: UseQueryResult<T> }) {
  return (
    <PagePadding>
      <QueryView query={query} loading={<Skeleton lines={10} />}>
        {() => null}
      </QueryView>
    </PagePadding>
  );
}

/**
 * The dashboard gives the widget and the filters; the tree gives the
 * dashboard's project, where a new card starts; the admin's project list
 * gives the projects a card can run on. The editor lays out its own edges, so
 * only the other states take the page's padding.
 */
function WidgetLoader({ dashboardId, widgetId }: WidgetLoaderProps) {
  const dashboard = useDashboard(dashboardId);
  const tree = useWorkspaceTree();
  const projects = useProjects();
  if (!dashboard.isSuccess) {
    return <Waiting query={dashboard} />;
  }
  if (!tree.isSuccess) {
    return <Waiting query={tree} />;
  }
  if (!projects.isSuccess) {
    return <Waiting query={projects} />;
  }
  const view = dashboard.data;
  const project = tree.data.projects.find((item) => item.folders.some((folder) => folder.id === view.folder_id));
  const widget = widgetId === null ? null : view.widgets.find((item) => item.id === widgetId);
  // A text or heading card has its own editor, and this one has no SQL for it.
  if (project === undefined || widget === undefined || (widget !== null && isTextCard(widget))) {
    return (
      <PagePadding>
        <NotFound message={t('state.not_found')} />
      </PagePadding>
    );
  }
  // A new card on a MySQL project starts in the question builder; any other starts as SQL.
  const kind = projects.data.find((item) => item.id === project.id)?.kind;
  const entry = { builder: kind === 'mysql', table: null, needsDashboard: false };
  return (
    <WidgetEditor key={widgetId ?? 'new'} dashboard={view} widget={widget} projectId={project.id} projects={projects.data} entry={entry} />
  );
}
