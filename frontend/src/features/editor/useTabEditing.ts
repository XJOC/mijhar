import { useState } from 'react';

import type { DashboardView, Tab } from '../../api/types';
import { t } from '../../i18n';
import { hasTabs } from '../dashboards/tabs';
import { checkTabName, reorderIndex, tabRequests, TAB_NAME_MESSAGE } from './tabInput';
import { useTabActions } from './useTabActions';

type Actions = ReturnType<typeof useTabActions>;

/** The tab being renamed; "first" is the first tab of a dashboard that was just split, whose id is not known until it is read again. */
type Renaming = number | 'first' | null;

/** Renaming a tab in place: Enter saves, Escape cancels, and leaving with a name that cannot be saved keeps the old one. */
function useRename(dashboard: DashboardView, actions: Actions) {
  const [renaming, setRenaming] = useState<Renaming>(null);
  const tabs = dashboard.tabs;

  function rename(id: number, value: string, leaving: boolean) {
    const tab = tabs.find((item) => item.id === id);
    if (tab === undefined) {
      return;
    }
    const problem = checkTabName(value, tabs, id);
    if (problem !== null) {
      // Leaving the field would otherwise trap focus in it, so it closes and says the old name stayed.
      const kept = leaving ? ` ${t('tabs.kept_name').replace('{name}', tab.name)}` : '';
      actions.setStatus({ kind: 'bad', text: `${t(TAB_NAME_MESSAGE[problem])}${kept}` });
      setRenaming(leaving ? null : id);
      return;
    }
    if (value.trim() === tab.name) {
      actions.setStatus(null);
      setRenaming(null);
      return;
    }
    actions.run(tabRequests.rename(tab, tabs.indexOf(tab), value), {
      done: () => t('tabs.renamed'),
      context: 'name',
      then: () => setRenaming(null),
    });
  }

  return {
    renamingId: renaming === 'first' ? (tabs[0]?.id ?? null) : renaming,
    startRename: (id: number) => setRenaming(id),
    startRenameFirst: () => setRenaming('first'),
    cancelRename: () => setRenaming(null),
    rename,
  };
}

/** Deleting a tab: the panel that asks what becomes of its cards, then the request and what the line says after it. */
function useDelete(dashboard: DashboardView, actions: Actions, open: (tabId: number) => void, onClosed: () => void) {
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const tabs = dashboard.tabs;

  function close() {
    setDeletingId(null);
    onClosed();
  }

  function remove(tab: Tab, moveTo: number | null, cardCount: number) {
    const moved = tabs.find((item) => item.id === moveTo);
    const remaining = tabs.filter((item) => item.id !== tab.id);
    const next = remaining[Math.max(0, tabs.indexOf(tab) - 1)];
    const base =
      moved === undefined
        ? t(cardCount > 0 ? 'tabs.deleted_cards' : 'tabs.deleted').replace('{name}', tab.name)
        : t('tabs.deleted_moved').replace('{name}', tab.name).replace('{target}', moved.name);
    actions.run(tabRequests.remove(tab.id, moveTo), {
      // Deleting down to one tab returns the dashboard to a single board.
      done: () => (hasTabs(remaining) ? base : `${base} ${t('tabs.deleted_untabbed')}`),
      context: 'target',
      then: () => {
        close();
        if (next !== undefined) {
          open(next.id);
        }
      },
    });
  }

  return {
    deletingId,
    askDelete: (id: number) => {
      open(id);
      actions.setStatus(null);
      setDeletingId(id);
    },
    cancelDelete: close,
    remove,
  };
}

/**
 * The tab strip's state and what each of its controls does. `open` makes a
 * tab the one the page shows; `onClosed` runs when a button closes the panel
 * that asks about a delete, and goes with it.
 */
export function useTabEditing(dashboard: DashboardView, open: (tabId: number) => void, onClosed: () => void) {
  const actions = useTabActions(dashboard);
  const renaming = useRename(dashboard, actions);
  const deleting = useDelete(dashboard, actions, open, onClosed);
  const tabs = dashboard.tabs;

  function reorder(id: number, index: number) {
    const tab = tabs.find((item) => item.id === id);
    if (tab !== undefined && tabs.indexOf(tab) !== index) {
      actions.run(tabRequests.reorder(tab, index), { done: () => t('tabs.moved').replace('{name}', tab.name), context: 'name' });
    }
  }

  return {
    ...actions,
    ...renaming,
    ...deleting,
    reorder,
    /** A dragged tab takes the place of the one it was dropped on. */
    dropOn: (draggedId: number, targetId: number) => {
      const index = reorderIndex(tabs, draggedId, targetId);
      if (index !== null) {
        reorder(draggedId, index);
      }
    },
    addTab: () =>
      actions.add((tab) => {
        if (tab !== null) {
          open(tab.id);
          renaming.startRename(tab.id);
        }
      }),
    splitTabs: () => actions.split(renaming.startRenameFirst),
  };
}
