import type { UseQueryResult } from '@tanstack/react-query';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';

import type { CardQuestion, DashboardView } from '../../api/types';

import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { isTextCard } from '../dashboards/cardKind';
import { PagePadding } from '../dashboards/PagePadding';
import { useDashboard } from '../dashboards/useDashboard';
import { questionPath } from '../questions/path';
import { cardAccess, useCardDatabases } from './cardAccess';
import { closedPage, LockedPage } from './closedPage';
import { CardEditor } from './CardEditor';
import { readLastDatabase, startingDatabase } from './startingDatabase';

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
export function Waiting<T>({ query }: { query: UseQueryResult<T> }) {
  return (
    <PagePadding>
      <QueryView query={query} loading={<Skeleton lines={10} />}>
        {() => null}
      </QueryView>
    </PagePadding>
  );
}

/** A card reads a database, so with none there is no card to write yet. */
export function NoDatabase() {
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

/** A saved question's card holds no content of its own: it is changed on the question's page. */
function ToQuestion({ dashboard, asked }: { dashboard: DashboardView; asked: CardQuestion }) {
  return asked.open ? (
    <Navigate to={questionPath(asked.id)} replace />
  ) : (
    <PagePadding>
      <LockedPage dashboard={dashboard} reason={t('question.card_hidden')} />
    </PagePadding>
  );
}

/**
 * The dashboard gives the widget, the filters and what the person may change on it; the database list gives the
 * databases a card can be put on. The editor lays out its own edges, so only the other states take the page's
 * padding.
 */
function WidgetLoader({ dashboardId, widgetId }: WidgetLoaderProps) {
  const admin = useMe().data?.role === 'admin';
  const dashboard = useDashboard(dashboardId);
  const { query, databases } = useCardDatabases(admin);
  if (!dashboard.isSuccess) {
    return <Waiting query={dashboard} />;
  }
  const view = dashboard.data;
  const widget = widgetId === null ? null : view.widgets.find((item) => item.id === widgetId);
  if (widget?.question && !widget.shared_metric) {
    return <ToQuestion dashboard={view} asked={widget.question} />;
  }
  const closed = closedPage(view);
  if (closed !== null) {
    return <PagePadding>{closed}</PagePadding>;
  }
  // A text or heading card has its own editor, and this one has no SQL for it.
  if (widget === undefined || (widget !== null && isTextCard(widget))) {
    return (
      <PagePadding>
        <NotFound message={t('state.not_found')} />
      </PagePadding>
    );
  }
  if (widget?.shared_metric || widget?.locked) {
    return (
      <PagePadding>
        <LockedPage dashboard={view} reason={widget.shared_metric ? t('editorLock.metric') : t('lock.card')} />
      </PagePadding>
    );
  }
  if (databases === null) {
    return <Waiting query={query} />;
  }
  const access = cardAccess(admin, widget, databases);
  // A saved card keeps its database; a new one starts on the last one used.
  const databaseId = widget?.project_id ?? startingDatabase(databases, readLastDatabase());
  if (databaseId === null) {
    return admin ? (
      <NoDatabase />
    ) : (
      <PagePadding>
        <LockedPage dashboard={view} reason={t('build.none_used')} />
      </PagePadding>
    );
  }
  // A new card on a MySQL database starts in the question builder; any other starts as SQL.
  const kind = databases.find((item) => item.id === databaseId)?.kind;
  const entry = { builder: kind === 'mysql', table: null, needsDashboard: false };
  return (
    <CardEditor
      key={widgetId ?? 'new'}
      dashboard={view}
      widget={widget}
      databaseId={databaseId}
      databases={databases}
      access={access}
      looksReason={access !== 'looks' ? undefined : t('lock.database')}
      entry={entry}
    />
  );
}
