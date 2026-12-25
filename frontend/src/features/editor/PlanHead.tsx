/* The line over the edit page's plan: which of the dashboard's cards it shows, and what is done to all of them. */
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { DashboardView, Tab } from '../../api/types';
import { buttonClass } from '../../components/Button';
import { Icon } from '../../components/icons';
import { useIsPhone } from '../../components/useIsPhone';
import { t } from '../../i18n';
import { arrangeLink } from '../dashboards/arrange/useArrangeEntry';
import { LINE_ACTION } from '../dashboards/cardTools';
import { tabWidgets } from '../dashboards/tabs';
import { DeleteTabPanel } from './DeleteTabPanel';
import { EditorTabStrip } from './EditorTabStrip';
import type { useTabEditing } from './useTabEditing';

type TabEditing = ReturnType<typeof useTabEditing>;

/** A dashboard without tabs: its cards' count, and the first tab, which takes them all. */
function Untabbed({ count, editing }: { count: number; editing: TabEditing }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2">
      <h2 className="text-title font-semibold">
        {t('widgets.title')}
        {count > 0 && <span className="ms-1.5 font-figure text-figure-small font-normal text-muted">{count}</span>}
      </h2>
      <button type="button" disabled={editing.busy} title={t('tabs.untabbed_hint')} onClick={editing.splitTabs} className={LINE_ACTION}>
        <Icon name="plus" size={16} />
        {t('tabs.add')}
      </button>
    </div>
  );
}

function EditedTabs({ tabs, openId, editing, onOpen }: { tabs: readonly Tab[]; openId: number; editing: TabEditing; onOpen: (id: number) => void }) {
  return (
    <EditorTabStrip
      tabs={tabs}
      openId={openId}
      renamingId={editing.renamingId}
      busy={editing.busy}
      onOpen={onOpen}
      onStartRename={editing.startRename}
      onRename={editing.rename}
      onCancelRename={editing.cancelRename}
      onAdd={editing.addTab}
      onReorder={editing.reorder}
      onDrop={editing.dropOn}
      onDelete={editing.askDelete}
    />
  );
}

/** Places and sizes are arrange mode's, which comes back here. */
function ArrangeLink({ dashboardId, tab }: { dashboardId: number; tab: Tab | null }) {
  return (
    <Link {...arrangeLink(dashboardId, tab, useIsPhone())} title={t('arrange.menu')} className={`${buttonClass()} no-underline`}>
      <Icon name="grid" />
      {t('board.arrange')}
    </Link>
  );
}

interface PlanHeadProps {
  dashboard: DashboardView;
  tab: Tab | null;
  /** How many cards the plan under it holds. */
  count: number;
  editing: TabEditing;
  onOpen: (id: number) => void;
  /** The way to add a card, which an empty plan has in its middle. */
  add: ReactNode;
}

export function PlanHead({ dashboard, tab, count, editing, onOpen, add }: PlanHeadProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5">
      {tab === null ? <Untabbed count={count} editing={editing} /> : <EditedTabs tabs={dashboard.tabs} openId={tab.id} editing={editing} onOpen={onOpen} />}
      {count > 0 && (
        <div className="flex items-center gap-2">
          <ArrangeLink dashboardId={dashboard.id} tab={tab} />
          {add}
        </div>
      )}
    </div>
  );
}

/** What becomes of a tab's cards, asked before the tab goes. */
export function TabDeletion({ dashboard, editing }: { dashboard: DashboardView; editing: TabEditing }) {
  const deleting = dashboard.tabs.find((tab) => tab.id === editing.deletingId);
  if (deleting === undefined) {
    return null;
  }
  const cards = tabWidgets(dashboard.widgets, deleting);
  return (
    <DeleteTabPanel
      tab={deleting}
      others={dashboard.tabs.filter((tab) => tab.id !== deleting.id)}
      cardCount={cards.length}
      // Deleting the cards with the tab would take their alerts with them.
      dropLocked={cards.some((widget) => widget.locked === true)}
      pending={editing.busy}
      error={editing.error}
      onConfirm={(moveTo) => editing.remove(deleting, moveTo, cards.length)}
      onCancel={editing.cancelDelete}
    />
  );
}
