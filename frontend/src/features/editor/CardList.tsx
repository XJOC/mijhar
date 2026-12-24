import type { QueryKey } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { apiSend } from '../../api/client';
import type { DashboardView, Tab, Widget } from '../../api/types';
import { RequestError } from '../../components/form';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { settleSize } from '../dashboards/arrange/resize';
import { isArranged, orderWidgets } from '../dashboards/grid';
import { tabWidgets } from '../dashboards/tabs';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { authorable } from '../questions/access';
import { LazyAddQuestion } from '../questions/lazyDialogs';
import { questionKeys } from '../../api/questions';
import { useWorkspaceTree, WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { AddCardMenu } from './AddCardMenu';
import { cardListTitle } from './cardLabels';
import type { TabStatus } from './useTabActions';
import { sentCard } from './widgetInput';
import { WidgetRow } from './WidgetRow';
import { moveToTab, moveWidget, type WidgetChange } from './widgetList';

/** Sources available for adding cards and placing saved questions. */
function useCardPermissions(admin: boolean) {
  const tree = useWorkspaceTree();
  const used = new Set(tree.isSuccess ? tree.data.databases.filter(authorable).map((database) => database.id) : []);
  const noDatabase = !admin && used.size === 0;
  // A saved question's card is only placed and sized here, which its database does not hold back.
  const foreign = (widget: Widget) => !admin && (widget.question ?? null) === null && widget.project_id !== null && !used.has(widget.project_id);
  return { noDatabase, foreign };
}

/** Where an arranged tab's cards are moved, since the list cannot. */
function ArrangedHint({ dashboardId, tab }: { dashboardId: number; tab: Tab | null }) {
  return (
    <p className="text-label text-muted">
      {t('widgets.arranged_hint')}{' '}
      <Link to={`/dashboards/${String(dashboardId)}/arrange${tab === null ? '' : `?tab=${String(tab.id)}`}`} className="text-accent-text max-phone:inline-block">
        {t('arrange.menu')}
      </Link>
    </p>
  );
}

interface CardListProps {
  dashboard: DashboardView;
  /** The open tab; null on a dashboard without tabs. */
  tab: Tab | null;
  admin: boolean;
  onStatus: (status: TabStatus | null) => void;
}

/** Sends the cards a move or a size changed. */
function useSaveChanges(dashboard: DashboardView, admin: boolean, invalidate: readonly QueryKey[]) {
  return useAdminMutation(
    (changes: WidgetChange[]) =>
      Promise.all(
        changes.map(async (change) => {
          // Only a size choice changes the size, and it comes alone.
          await settleSize(dashboard.id, dashboard.widgets, change.id, change.body);
          // A move or a size sends the card whole, so it goes by the same rules as a save.
          const body = 'builder' in change.body ? sentCard(change.body, admin ? 'admin' : 'uses') : change.body;
          return apiSend<Widget>('PUT', `/admin/widgets/${String(change.id)}`, body);
        }),
      ),
    invalidate,
  );
}

/** The cards of the open tab in the order the viewer sees them, with the way to add one. */
export function CardList({ dashboard, tab, admin, onStatus }: CardListProps) {
  // A card taken off a board changes how many dashboards its question is on.
  const invalidate = [dashboardQueryKey(dashboard.id), WORKSPACE_TREE_KEY, questionKeys.all];
  const [adding, setAdding] = useState(false);
  const save = useSaveChanges(dashboard, admin, invalidate);
  const ordered = orderWidgets(dashboard.widgets);
  const widgets = tabWidgets(ordered, tab);
  const { noDatabase, foreign } = useCardPermissions(admin);
  // An arranged tab's order is its places, which the server keeps: moving up and down would do nothing.
  const arranged = isArranged(widgets);
  // A move renumbers the cards it passes, so one that would write to a locked card is not offered.
  const writesLocked = (index: number, step: -1 | 1) =>
    moveWidget(widgets, index, step).some((change) => widgets.some((widget) => widget.id === change.id && widget.locked === true));

  function added(title: string | null) {
    setAdding(false);
    if (title !== null) {
      onStatus({ kind: 'ok', text: t('question.added').replace('{name}', title) });
    }
  }

  function moveTo(widget: Widget, target: Tab) {
    save.mutate([moveToTab(widget, target, tabWidgets(ordered, target))], {
      onSuccess: () => onStatus({ kind: 'ok', text: t('tabs.card_moved').replace('{card}', cardListTitle(widget)).replace('{tab}', target.name) }),
      onError: () => onStatus(null),
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="text-control font-semibold">
          {tab === null ? t('tabs.cards_all') : t('tabs.cards_of').replace('{name}', tab.name)}
          <span className="ms-1.5 font-figure text-figure-small font-normal text-muted">{widgets.length}</span>
        </h3>
        <AddCardMenu dashboardId={dashboard.id} tab={tab} noDatabase={noDatabase} onAddQuestion={() => setAdding(true)} />
      </div>
      {widgets.length === 0 ? (
        <p className="text-control text-muted">{tab === null ? t('widgets.empty') : t('tabs.empty_list').replace('{name}', tab.name)}</p>
      ) : (
        <ol className="flex flex-col divide-y divide-seam">
          {widgets.map((widget, index) => (
            <WidgetRow
              key={widget.id}
              widget={widget}
              tabs={dashboard.tabs}
              invalidate={invalidate}
              foreign={foreign(widget)}
              first={index === 0 || writesLocked(index, -1)}
              last={index === widgets.length - 1 || writesLocked(index, 1)}
              saving={save.isPending}
              movable={!arranged}
              onSave={(changes) => save.mutate(changes)}
              onMove={(step) => save.mutate(moveWidget(widgets, index, step))}
              onMoveToTab={(target) => moveTo(widget, target)}
            />
          ))}
        </ol>
      )}
      {arranged && <ArrangedHint dashboardId={dashboard.id} tab={tab} />}
      <RequestError error={save.error} />
      {adding && !noDatabase && <LazyAddQuestion dashboard={dashboard} tab={tab} onClose={added} />}
    </div>
  );
}
