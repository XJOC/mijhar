// "جديد" in the top bar (DESIGN.md, New). Absent for a person who may create nothing.
import { lazy, Suspense, useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { buttonClass } from '../../components/Button';
import { ChunkFailed } from '../../components/ChunkFailed';
import { Icon } from '../../components/icons';
import { moveMenuFocus } from '../../components/menuFocus';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { useMenuFollowsButton } from '../dashboards/menuPlacement';
import { ErrorBoundary } from '../dashboards/ErrorBoundary';
import { routePlace } from '../workspace/currentProject';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { folderOf } from '../workspace/treeModel';
import type { CreateKind } from './CreateDialog';
import { newItems, type NewItem } from './newItems';
import { newCardAddress, newChoices, type NewChoices } from './newChoices';

const CreateDialog = lazy(() => import('./CreateDialog').then((module) => ({ default: module.CreateDialog })));

const TRIGGER = `${buttonClass()} max-phone:size-10 max-phone:border-0 max-phone:p-0 max-phone:text-ink-2`;

// A menu under the button, and a sheet from the bottom of a phone. `!` beats the place the script gives it.
const MENU =
  'fixed inset-auto m-0 w-75 max-w-[calc(100vw-16px)] rounded-md border border-seam-strong bg-panel p-1 text-ink max-phone:inset-x-0! max-phone:top-auto! max-phone:bottom-0! max-phone:w-auto max-phone:max-w-none max-phone:rounded-b-none max-phone:rounded-t-sheet max-phone:border-b-0 max-phone:pb-3 max-phone:backdrop:backdrop-brightness-50';

const ITEM =
  'flex w-full items-start gap-3 rounded-sm px-2.5 py-2.25 text-start text-control hover:bg-panel-2 focus-visible:bg-panel-2 focus-visible:outline-none aria-disabled:cursor-default aria-disabled:text-muted max-phone:min-h-12';

function Items({ items, onChoose }: { items: NewItem[]; onChoose: (item: NewItem) => void }) {
  return items.map((item) => (
    <button key={item.key} type="button" role="menuitem" aria-disabled={item.disabled} onClick={() => !item.disabled && onChoose(item)} className={ITEM}>
      <Icon name={item.icon} className={`mt-1 ${item.disabled ? 'text-muted' : 'text-ink-2'}`} />
      <span className="min-w-0">
        <span className="block">{item.label}</span>
        <span className="block text-label-small text-muted">{item.line}</span>
      </span>
    </button>
  ));
}

/** The button and its menu, a native popover: Escape and a press outside close it. */
function NewMenu({ items, onChoose, buttonRef }: { items: NewItem[]; onChoose: (item: NewItem) => void; buttonRef: RefObject<HTMLButtonElement | null> }) {
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  useMenuFollowsButton(buttonRef, menu);

  // Focus enters the menu when it opens, so the arrow keys work at once.
  useEffect(() => {
    const panel = menu.current;
    const onToggle = (event: Event) => {
      if (event instanceof ToggleEvent && event.newState === 'open') {
        panel?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      }
    };
    panel?.addEventListener('toggle', onToggle);
    return () => panel?.removeEventListener('toggle', onToggle);
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Tab') {
      // From the button, so the browser's Tab goes on from there.
      buttonRef.current?.focus();
      menu.current?.hidePopover();
    }
    moveMenuFocus(event);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-label={t('new.button')}
        popoverTarget={menuId}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            menu.current?.showPopover();
          }
        }}
        className={TRIGGER}
      >
        <Icon name="plus" />
        <span className="max-phone:hidden">{t('new.button')}</span>
      </button>
      <div ref={menu} id={menuId} popover="auto" className={MENU}>
        <div aria-hidden="true" className="mx-auto mt-1 mb-2 hidden h-1 w-9 rounded-hair bg-seam-strong max-phone:block" />
        <div role="menu" aria-label={t('new.button')} onKeyDown={onKeyDown}>
          <Items
            items={items}
            onChoose={(item) => {
              menu.current?.hidePopover();
              onChoose(item);
            }}
          />
        </div>
      </div>
    </>
  );
}

function Creating({ kind, choices, onClose }: { kind: CreateKind; choices: NewChoices; onClose: (opened: string | null) => void }) {
  return (
    <ErrorBoundary fallback={() => <ChunkFailed message="create.load_failed" onClose={() => onClose(null)} />}>
      <Suspense fallback={null}>
        <CreateDialog kind={kind} choices={choices} onClose={onClose} />
      </Suspense>
    </ErrorBoundary>
  );
}

export function NewButton() {
  const admin = useMe().data?.role === 'admin';
  const tree = useWorkspaceTree();
  const location = useLocation();
  const navigate = useNavigate();
  const button = useRef<HTMLButtonElement>(null);
  const [creating, setCreating] = useState<CreateKind | 'closed' | 'dismissed'>('closed');
  // After the dialog has left the page: while it is modal, nothing behind it takes focus.
  useEffect(() => {
    if (creating === 'dismissed') {
      button.current?.focus();
    }
  }, [creating]);

  const choices =
    tree.data === undefined ? null : newChoices(tree.data.projects, admin, routePlace(location.pathname, location.search), tree.data.databases.length > 0);
  if (choices === null) {
    return null;
  }

  function choose(item: NewItem) {
    if (item.key === 'card') {
      if (choices?.card.state === 'ready') {
        void navigate(newCardAddress(choices.card.dashboardId, location));
      }
    } else if (item.key === 'question') {
      const folder = choices?.question?.folder;
      if (folder !== undefined) {
        void navigate(`/questions/new?folder=${String(folderOf(folder).id)}`);
      }
    } else {
      setCreating(item.key);
    }
  }

  return (
    <>
      <NewMenu items={newItems(choices)} onChoose={choose} buttonRef={button} />
      {(creating === 'dashboard' || creating === 'folder') && (
        <Creating
          kind={creating}
          choices={choices}
          onClose={(opened) => {
            setCreating(opened === null ? 'dismissed' : 'closed');
            if (opened !== null) {
              void navigate(opened);
            }
          }}
        />
      )}
    </>
  );
}
