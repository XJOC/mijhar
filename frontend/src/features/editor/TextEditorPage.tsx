import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { apiSend } from '../../api/client';
import type { DashboardView, TextCardType, Widget } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { Button, buttonClass } from '../../components/Button';
import { NotFound } from '../../components/ErrorState';
import { RequestError } from '../../components/form';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { settleSize } from '../dashboards/arrange/resize';
import { isTextCard } from '../dashboards/cardKind';
import { PagePadding } from '../dashboards/PagePadding';
import { resolveOpenTab, TAB_PARAM, tabWidgets } from '../dashboards/tabs';
import { dashboardQueryKey, useDashboard } from '../dashboards/useDashboard';
import { useDashboardCrumbs } from '../workspace/useDashboardCrumbs';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { closedPage } from './closedPage';
import {
  emptyTextForm,
  textEditorStatus,
  textFormOf,
  toNewTextCard,
  toTextCardUpdate,
  type TextForm,
} from './textCardInput';
import { TextEditorSettings } from './TextEditorSettings';
import { TextEditorWriter } from './TextEditorWriter';
import { TextPreview } from './TextPreview';
import { nextPosition } from './widgetList';

const HEADLINE = {
  text: { new: 'text_editor.new_text', edit: 'text_editor.edit_text' },
  heading: { new: 'text_editor.new_heading', edit: 'text_editor.edit_heading' },
} as const;

/** The card's position among its tab's cards: the end of the tab it was put in. */
function endOfTab(dashboard: DashboardView, form: TextForm): number {
  return nextPosition(tabWidgets(dashboard.widgets, form.tab_id === null ? null : { id: form.tab_id }));
}

/** POST for a new card, PUT for a saved one; the dashboard and the sidebar are read again after. */
function useSaveText(dashboard: DashboardView, widget: Widget | null) {
  return useAdminMutation(
    async (form: TextForm) => {
      if (widget === null) {
        return apiSend<Widget>('POST', '/admin/widgets', toNewTextCard(dashboard.id, form, endOfTab(dashboard, form)));
      }
      const body = toTextCardUpdate(widget, form, endOfTab(dashboard, form));
      // A card moved to another tab takes its place there from the server.
      if (body.tab_id === widget.tab_id) {
        await settleSize(dashboard.id, dashboard.widgets, widget.id, body);
      }
      return apiSend<Widget>('PUT', `/admin/widgets/${String(widget.id)}`, body);
    },
    [dashboardQueryKey(dashboard.id), WORKSPACE_TREE_KEY],
  );
}

interface TextEditorProps {
  dashboard: DashboardView;
  /** null for a new card. */
  widget: Widget | null;
  /** What a new card starts as. */
  kind: TextCardType;
  /** The tab the editor was opened from, where a new card starts. */
  tabParam: string | null;
}

/** The text and heading editor: the card editor's workbench without a project, SQL, or run. */
function TextEditor({ dashboard, widget, kind, tabParam }: TextEditorProps) {
  const navigate = useNavigate();
  const crumbs = useDashboardCrumbs(dashboard.id).slice(-1);
  const [saved] = useState<TextForm>(() => {
    if (widget !== null && isTextCard(widget)) {
      return textFormOf(widget);
    }
    return emptyTextForm(kind, resolveOpenTab(dashboard.tabs, tabParam).tab?.id ?? null);
  });
  const [form, setForm] = useState(saved);
  const save = useSaveText(dashboard, widget);
  const status = textEditorStatus(form, JSON.stringify(form) !== JSON.stringify(saved));
  const back = `/dashboards/${String(dashboard.id)}/edit${form.tab_id === null ? '' : `?${TAB_PARAM}=${String(form.tab_id)}`}`;
  const headline = HEADLINE[form.kind][widget === null ? 'new' : 'edit'];

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!status.saveDisabled) {
          save.mutate(form, { onSuccess: () => void navigate(back) });
        }
      }}
      className="grid h-full grid-rows-[auto_minmax(0,1fr)] max-phone:block max-phone:h-auto max-phone:pb-16"
    >
      <div className="flex items-end justify-between gap-6 border-b border-seam px-6 pt-2.5 pb-3 max-phone:px-3.5 max-phone:py-3">
        <div className="min-w-0 flex-1">
          <Breadcrumbs items={[...crumbs, { label: dashboard.title, to: back }]} />
          <h1 className="mt-0.5 text-headline font-semibold">{t(headline)}</h1>
        </div>
        <div className="flex items-center gap-2 max-phone:fixed max-phone:start-0 max-phone:end-0 max-phone:bottom-0 max-phone:z-12 max-phone:border-t max-phone:border-seam-strong max-phone:bg-panel max-phone:px-3.5 max-phone:py-2.5">
          <span role="status" className={`me-1.5 text-label max-phone:flex-1 ${status.noteWarn ? 'text-warn' : 'text-muted'}`}>
            {t(status.note)}
          </span>
          <RequestError error={save.error} />
          <Link to={back} className={`${buttonClass()} no-underline max-phone:h-10`}>
            {t('action.cancel')}
          </Link>
          <Button type="submit" variant={status.primary ? 'primary' : 'secondary'} disabled={status.saveDisabled || save.isPending} className="max-phone:h-10">
            {save.isPending ? t('form.saving') : t('widgets.save')}
          </Button>
        </div>
      </div>
      <div className="grid min-h-0 grid-cols-[320px_minmax(0,1fr)] max-sheet:grid-cols-[280px_minmax(0,1fr)] max-phone:flex max-phone:flex-col">
        <TextEditorSettings form={form} onForm={setForm} isNew={widget === null} tabs={dashboard.tabs} />
        <div className="flex min-h-0 min-w-0 flex-col overflow-auto max-phone:contents">
          <TextEditorWriter form={form} onForm={setForm} />
          <TextPreview dashboard={dashboard} widgetId={widget?.id ?? null} form={form} />
        </div>
      </div>
    </form>
  );
}

interface LoaderProps {
  dashboardId: number;
  widgetId: number | null;
  kind: TextCardType;
}

/** The dashboard gives the card, the tabs and the neighbours the preview draws; the editor lays out its own edges. */
function TextLoader({ dashboardId, widgetId, kind }: LoaderProps) {
  const [search] = useSearchParams();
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
        const closed = closedPage(view);
        if (closed !== null) {
          return <PagePadding>{closed}</PagePadding>;
        }
        const widget = widgetId === null ? null : (view.widgets.find((item) => item.id === widgetId) ?? undefined);
        if (widget === undefined || (widget !== null && !isTextCard(widget))) {
          return (
            <PagePadding>
              <NotFound message={t('state.not_found')} />
            </PagePadding>
          );
        }
        return <TextEditor key={widgetId ?? 'new'} dashboard={view} widget={widget} kind={kind} tabParam={search.get(TAB_PARAM)} />;
      }}
    </QueryView>
  );
}

/** `/dashboards/:id/cards/new?kind=text|heading&tab=<id>` */
export function NewTextPage() {
  const dashboardId = Number(useParams().id);
  const [search] = useSearchParams();
  return <TextLoader dashboardId={dashboardId} widgetId={null} kind={search.get('kind') === 'heading' ? 'heading' : 'text'} />;
}

/** `/cards/:id/edit?dashboard=<id>` for a text or heading card. */
export function EditTextPage() {
  const widgetId = Number(useParams().id);
  const [search] = useSearchParams();
  return <TextLoader dashboardId={Number(search.get('dashboard'))} widgetId={widgetId} kind="text" />;
}
