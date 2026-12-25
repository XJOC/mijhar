import { useRef, useState, type KeyboardEvent } from 'react';

import type { Tab } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { TabMenuButton, TabMenuPanel, useTabMenu } from './TabMenu';

interface EditorTabStripProps {
  tabs: readonly Tab[];
  openId: number;
  /** The tab whose name is being typed; null when none. */
  renamingId: number | null;
  /** A change is being saved, so the strip takes no new one. */
  busy: boolean;
  onOpen: (id: number) => void;
  onStartRename: (id: number) => void;
  /** `leaving` is true when the field lost focus instead of Enter being pressed. */
  onRename: (id: number, name: string, leaving: boolean) => void;
  onCancelRename: () => void;
  onAdd: () => void;
  /** Move a tab to the place `index` of the list. */
  onReorder: (id: number, index: number) => void;
  /** A tab was dropped on another: it takes that tab's place. */
  onDrop: (draggedId: number, targetId: number) => void;
  onDelete: (id: number) => void;
}

const ETAB =
  'group relative flex h-control flex-none items-center rounded-t-sm ps-2 pe-0.5 text-muted transition-colors duration-150 ease-standard hover:bg-panel-2/60 hover:text-ink aria-[current=true]:text-ink aria-[current=true]:after:absolute aria-[current=true]:after:inset-x-0 aria-[current=true]:after:bottom-0 aria-[current=true]:after:h-0.5 aria-[current=true]:after:rounded-t-sm aria-[current=true]:after:bg-accent';

function RenameInput({ tab, onRename, onCancel }: { tab: Tab; onRename: EditorTabStripProps['onRename']; onCancel: () => void }) {
  // Enter and blur both commit; once the field has been left, it must not send the name again.
  const settled = useRef(false);
  function commit(value: string, leaving: boolean) {
    if (!settled.current) {
      settled.current = leaving;
      onRename(tab.id, value, leaving);
    }
  }
  return (
    <input
      autoFocus
      defaultValue={tab.name}
      aria-label={t('tabs.rename_label')}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit(event.currentTarget.value, false);
        } else if (event.key === 'Escape') {
          settled.current = true;
          onCancel();
        }
      }}
      onBlur={(event) => commit(event.currentTarget.value, true)}
      className="h-7.5 w-[22ch] rounded-sm border border-accent bg-panel px-2 text-control text-ink outline-none"
    />
  );
}

interface DragState {
  dragId: number | null;
  overId: number | null;
}

interface EditorTabProps extends Pick<EditorTabStripProps, 'onOpen' | 'onStartRename' | 'onRename' | 'onCancelRename' | 'onDrop'> {
  tab: Tab;
  open: boolean;
  renaming: boolean;
  draggable: boolean;
  drag: DragState;
  onDrag: (state: DragState) => void;
  menuOpen: boolean;
  onMenu: (button: HTMLElement) => void;
}

/** One tab: its name (a button, or the field while it is renamed), and its "⋯". It is also a drag handle and a drop target. */
function EditorTab({ tab, open, renaming, draggable, drag, onDrag, menuOpen, onMenu, ...handlers }: EditorTabProps) {
  const dropTarget = drag.overId === tab.id && drag.dragId !== tab.id;
  // A name finished from the keyboard leaves the focus on its tab; one left by a press leaves it where the press was.
  const [keyed, setKeyed] = useState(false);
  return (
    <div
      aria-current={open}
      draggable={draggable}
      onDragStart={() => onDrag({ dragId: tab.id, overId: null })}
      onDragOver={(event) => {
        if (drag.dragId !== null) {
          event.preventDefault();
          onDrag({ ...drag, overId: tab.id });
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        if (drag.dragId !== null) {
          handlers.onDrop(drag.dragId, tab.id);
        }
        onDrag({ dragId: null, overId: null });
      }}
      onDragEnd={() => onDrag({ dragId: null, overId: null })}
      className={`${ETAB} ${drag.dragId === tab.id ? 'opacity-45' : ''} ${dropTarget ? 'bg-accent-wash shadow-[inset_0_0_0_1px_var(--color-accent)]' : ''}`}
    >
      {renaming ? (
        <RenameInput
          tab={tab}
          onRename={(id, name, leaving) => {
            setKeyed(!leaving);
            handlers.onRename(id, name, leaving);
          }}
          onCancel={() => {
            setKeyed(true);
            handlers.onCancelRename();
          }}
        />
      ) : (
        <button
          type="button"
          role="tab"
          autoFocus={keyed}
          aria-selected={open}
          title={tab.name}
          onClick={() => handlers.onOpen(tab.id)}
          onDoubleClick={() => handlers.onStartRename(tab.id)}
          className="h-full max-w-[24ch] truncate rounded-sm px-0.5 text-control aria-selected:font-semibold"
        >
          {tab.name}
        </button>
      )}
      <TabMenuButton tab={tab} shown={open} open={menuOpen} onToggle={onMenu} />
    </div>
  );
}

/**
 * The strip of the dashboard editor: the board's strip in edit form. A tab
 * is renamed by a double click or from its menu, moved by dragging or from
 * its menu (dragging alone would leave keyboard users out), and added or
 * removed here.
 */
export function EditorTabStrip(props: EditorTabStripProps) {
  const { tabs, openId, renamingId, busy } = props;
  const bar = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragState>({ dragId: null, overId: null });
  const { menu, close: closeMenu, toggle: toggleMenu } = useTabMenu(bar);
  const menuTab = tabs.find((tab) => tab.id === menu?.tabId);

  return (
    <div ref={bar} className="relative flex min-w-0 max-w-full items-stretch gap-1 border-b border-seam max-phone:w-full">
      <div role="tablist" aria-label={t('tabs.list_label')} className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => (
          <EditorTab
            key={tab.id}
            tab={tab}
            open={tab.id === openId}
            renaming={renamingId === tab.id}
            draggable={renamingId === null && !busy}
            drag={drag}
            onDrag={setDrag}
            menuOpen={menu?.tabId === tab.id}
            onMenu={(button) => toggleMenu(tab, button)}
            onOpen={props.onOpen}
            onStartRename={props.onStartRename}
            onRename={props.onRename}
            onCancelRename={props.onCancelRename}
            onDrop={props.onDrop}
          />
        ))}
      </div>
      {menu !== null && menuTab !== undefined && (
        <TabMenuPanel
          tab={menuTab}
          tabs={tabs}
          offset={menu.offset}
          onClose={closeMenu}
          onRename={() => props.onStartRename(menuTab.id)}
          onMove={(to) => props.onReorder(menuTab.id, to)}
          onDelete={() => props.onDelete(menuTab.id)}
        />
      )}
      <button
        type="button"
        disabled={busy}
        aria-label={t('tabs.add')}
        title={t('tabs.add')}
        onClick={props.onAdd}
        className="inline-flex h-control flex-none items-center gap-1.5 self-center rounded-sm ps-2 pe-2.5 text-control text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink disabled:opacity-60 max-phone:px-2"
      >
        <Icon name="plus" size={16} />
        <span className="max-phone:hidden">{t('tabs.add')}</span>
      </button>
    </div>
  );
}
