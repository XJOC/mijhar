import type { QueryKey } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { apiSend } from '../../api/client';
import { questionKeys } from '../../api/questions';
import type { DashboardView, Tab, Widget } from '../../api/types';
import { EmptyBlock } from '../../components/EmptyState';
import { RequestError } from '../../components/form';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { orderWidgets } from '../dashboards/grid';
import { resolveOpenTab, TAB_PARAM, tabWidgets, withOpenTab } from '../dashboards/tabs';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { authorable } from '../questions/access';
import { LazyAddQuestion } from '../questions/lazyDialogs';
import { useWorkspaceTree, WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { AddCardMenu } from './AddCardMenu';
import { BoardPlan } from './BoardPlan';
import { cardListTitle } from './cardLabels';
import { PlanHead, TabDeletion } from './PlanHead';
import { TileTools } from './TileTools';
import type { TabStatus } from './useTabActions';
import { useTabEditing } from './useTabEditing';
import { sentCard } from './widgetInput';
import { moveToTab, type WidgetChange } from './widgetList';

/** Which cards read a database this person does not use, and whether they use any. */
function useCardPermissions(admin: boolean) {
  const tree = useWorkspaceTree();
  const used = new Set(tree.isSuccess ? tree.data.databases.filter(authorable).map((database) => database.id) : []);
  return {
    noDatabase: !admin && used.size === 0,
    // A saved question's card is only placed here, which its database does not hold back.
    foreign: (widget: Widget) => !admin && (widget.question ?? null) === null && widget.project_id !== null && !used.has(widget.project_id),
  };
}

/** Sends the one card a move changed, whole, by the same rules as a save. */
function useMoveToTab(dashboard: DashboardView, admin: boolean, invalidate: readonly QueryKey[], onMoved: () => void, onStatus: (status: TabStatus | null) => void) {
  const move = useAdminMutation(({ id, body }: WidgetChange) => {
    const sent = 'builder' in body ? sentCard(body, admin ? 'admin' : 'uses') : body;
    return apiSend<Widget>('PUT', `/admin/widgets/${String(id)}`, sent);
  }, invalidate, onMoved);
  return {
    pending: move.isPending,
    error: move.error,
    to: (widget: Widget, target: Tab) =>
      move.mutate(moveToTab(widget, target, tabWidgets(dashboard.widgets, target)), {
        onSuccess: () => onStatus({ kind: 'ok', text: t('tabs.card_moved').replace('{card}', cardListTitle(widget)).replace('{tab}', target.name) }),
        onError: () => onStatus(null),
      }),
  };
}

/** What was just saved, in up green, or why it was not, in coral; until then, what the plan is for. */
function StatusLine({ status, hint }: { status: TabStatus | null; hint: string | null }) {
  return (
    <p role="status" className={`min-h-5.5 text-label text-pretty empty:absolute ${status?.kind === 'bad' ? 'text-down' : status?.kind === 'ok' ? 'text-up' : 'text-muted'}`}>
      {status?.text ?? hint}
    </p>
  );
}

/** The dashboard's tabs and the plan of the open one, saved as they change. */
export function WidgetsSection({ dashboard, admin }: { dashboard: DashboardView; admin: boolean }) {
  const [params, setParams] = useSearchParams();
  const { tab } = resolveOpenTab(dashboard.tabs, params.get(TAB_PARAM));
  const openTab = (id: number) => setParams(withOpenTab(params, { id }), { replace: true });
  const section = useRef<HTMLElement>(null);
  // What was pressed goes with its card, or with the panel it stood in.
  const takeFocus = () => section.current?.focus({ preventScroll: true });
  const editing = useTabEditing(dashboard, openTab, takeFocus);
  // A card taken off a board changes how many dashboards its question is on.
  const invalidate = [dashboardQueryKey(dashboard.id), WORKSPACE_TREE_KEY, questionKeys.all];
  const move = useMoveToTab(dashboard, admin, invalidate, takeFocus, editing.setStatus);
  const { noDatabase, foreign } = useCardPermissions(admin);
  const [adding, setAdding] = useState(false);
  const widgets = tabWidgets(orderWidgets(dashboard.widgets), tab);
  const empty = widgets.length === 0;
  const add = <AddCardMenu dashboardId={dashboard.id} tab={tab} noDatabase={noDatabase} onAddQuestion={() => setAdding(true)} />;

  function said(text: string, name: string) {
    editing.setStatus({ kind: 'ok', text: text.replace('{name}', name) });
  }

  const tools = (widget: Widget) => (
    <TileTools
      widget={widget}
      tabs={dashboard.tabs}
      moving={move.pending}
      onMoveToTab={(target) => move.to(widget, target)}
      invalidate={invalidate}
      onDeleted={() => {
        said(t('widgets.deleted'), cardListTitle(widget));
        takeFocus();
      }}
    />
  );

  return (
    <section ref={section} tabIndex={-1} aria-label={tab === null ? t('widgets.title') : t('tabs.cards_of').replace('{name}', tab.name)} className="flex flex-col gap-2 outline-none">
      <PlanHead dashboard={dashboard} tab={tab} count={widgets.length} editing={editing} onOpen={openTab} add={add} />
      <StatusLine status={editing.status} hint={empty ? null : t('widgets.plan_hint')} />
      <TabDeletion dashboard={dashboard} editing={editing} />
      {empty ? (
        <EmptyBlock title={t(tab === null ? 'dashboard.no_widgets' : 'tabs.empty_title')} message={t(tab === null ? 'dashboard.no_widgets_build' : 'tabs.empty_list')}>
          {add}
        </EmptyBlock>
      ) : (
        <BoardPlan widgets={widgets} foreign={foreign} tools={tools} />
      )}
      <RequestError error={move.error} />
      {adding && !noDatabase && (
        <LazyAddQuestion
          dashboard={dashboard}
          tab={tab}
          onClose={(title) => {
            setAdding(false);
            if (title !== null) {
              said(t('question.added'), title);
            }
          }}
        />
      )}
    </section>
  );
}
