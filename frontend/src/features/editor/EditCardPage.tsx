import { lazy, Suspense } from 'react';
import { useParams, useSearchParams } from 'react-router';

import { NotFound } from '../../components/ErrorState';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { isTextCard } from '../dashboards/cardKind';
import { PagePadding } from '../dashboards/PagePadding';
import { useDashboard } from '../dashboards/useDashboard';

// A text card opens the text editor and every other card the card editor, and
// each is its own chunk: editing a note does not download the SQL editor.
const EditWidgetPage = lazy(() => import('./WidgetEditorPage').then((module) => ({ default: module.EditWidgetPage })));
const EditTextPage = lazy(() => import('./TextEditorPage').then((module) => ({ default: module.EditTextPage })));

/** `/admin/widgets/:id?dashboard=<id>`: tells a text card from a query card, which only the dashboard knows. */
export function EditCardPage() {
  const widgetId = Number(useParams().id);
  const dashboardId = Number(useSearchParams()[0].get('dashboard'));
  const valid = Number.isSafeInteger(dashboardId) && dashboardId > 0;
  const dashboard = useDashboard(dashboardId, valid);
  if (!valid) {
    return (
      <PagePadding>
        <NotFound message={t('state.not_found')} />
      </PagePadding>
    );
  }
  return (
    <QueryView
      query={dashboard}
      loading={
        <PagePadding>
          <Skeleton lines={10} />
        </PagePadding>
      }
    >
      {(view) => {
        const widget = view.widgets.find((item) => item.id === widgetId);
        return <Suspense fallback={<Skeleton lines={8} />}>{widget !== undefined && isTextCard(widget) ? <EditTextPage /> : <EditWidgetPage />}</Suspense>;
      }}
    </QueryView>
  );
}
