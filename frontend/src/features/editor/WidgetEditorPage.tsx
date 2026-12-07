import { useParams, useSearchParams } from 'react-router';

import { EmptyState } from '../../components/EmptyState';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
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
        <EmptyState message={t('errors.not_found')} />
      </PagePadding>
    );
  }
  return <WidgetLoader dashboardId={dashboardId} widgetId={widgetId} />;
}

interface WidgetLoaderProps {
  dashboardId: number;
  widgetId: number | null;
}

/**
 * The dashboard gives the widget and the filters; the tree gives the project
 * the preview runs on. The editor lays out its own edges, so only the other
 * states take the page's padding.
 */
function WidgetLoader({ dashboardId, widgetId }: WidgetLoaderProps) {
  const dashboard = useDashboard(dashboardId);
  const tree = useWorkspaceTree();
  if (!dashboard.isSuccess) {
    return (
      <PagePadding>
        <QueryView query={dashboard} loading={<Skeleton lines={10} />}>
          {() => null}
        </QueryView>
      </PagePadding>
    );
  }
  if (!tree.isSuccess) {
    return (
      <PagePadding>
        <QueryView query={tree} loading={<Skeleton lines={10} />}>
          {() => null}
        </QueryView>
      </PagePadding>
    );
  }
  const view = dashboard.data;
  const project = tree.data.projects.find((item) => item.folders.some((folder) => folder.id === view.folder_id));
  const widget = widgetId === null ? null : view.widgets.find((item) => item.id === widgetId);
  if (project === undefined || widget === undefined) {
    return (
      <PagePadding>
        <EmptyState message={t('errors.not_found')} />
      </PagePadding>
    );
  }
  return <WidgetEditor key={widgetId ?? 'new'} dashboard={view} widget={widget} projectId={project.id} />;
}
