import type { UseQueryResult } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';

import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useProjects } from '../admin/adminQueries';
import { isTextCard } from '../dashboards/cardKind';
import { PagePadding } from '../dashboards/PagePadding';
import { useDashboard } from '../dashboards/useDashboard';
import { readLastDatabase, startingDatabase } from './startingDatabase';
import { WidgetEditor } from './WidgetEditor';

/** `/dashboards/:id/cards/new` */
export function NewWidgetPage() {
  const dashboardId = Number(useParams().id);
  return <WidgetLoader dashboardId={dashboardId} widgetId={null} />;
}

/**
 * `/cards/:id/edit?dashboard=<id>`. There is no GET for one widget: it is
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

/** A card reads a database, so with none there is no card to write yet. */
function NoDatabase() {
  return (
    <PagePadding>
      <div className="rounded-md border border-seam bg-panel px-4.5 py-5 text-control text-ink-2">
        <p>{t('editor.no_database')}</p>
        <Link to="/settings/databases" className="mt-2 inline-block text-label text-accent-text">
          {t('editor.add_database')}
        </Link>
      </div>
    </PagePadding>
  );
}

/**
 * The dashboard gives the widget and the filters; the admin's database list
 * gives the databases a card can run on. The editor lays out its own edges, so
 * only the other states take the page's padding.
 */
function WidgetLoader({ dashboardId, widgetId }: WidgetLoaderProps) {
  const dashboard = useDashboard(dashboardId);
  const databases = useProjects();
  if (!dashboard.isSuccess) {
    return <Waiting query={dashboard} />;
  }
  if (!databases.isSuccess) {
    return <Waiting query={databases} />;
  }
  const view = dashboard.data;
  const widget = widgetId === null ? null : view.widgets.find((item) => item.id === widgetId);
  // A text or heading card has its own editor, and this one has no SQL for it.
  if (widget === undefined || (widget !== null && isTextCard(widget))) {
    return (
      <PagePadding>
        <NotFound message={t('state.not_found')} />
      </PagePadding>
    );
  }
  // A saved card keeps its database; a new one starts on the last one used.
  const databaseId = widget?.project_id ?? startingDatabase(databases.data, readLastDatabase());
  if (databaseId === null) {
    return <NoDatabase />;
  }
  // A new card on a MySQL database starts in the question builder; any other starts as SQL.
  const kind = databases.data.find((item) => item.id === databaseId)?.kind;
  const entry = { builder: kind === 'mysql', table: null, needsDashboard: false };
  return (
    <WidgetEditor key={widgetId ?? 'new'} dashboard={view} widget={widget} databaseId={databaseId} databases={databases.data} entry={entry} />
  );
}
