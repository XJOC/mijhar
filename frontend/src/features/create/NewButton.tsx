// "جديد" in the top bar (DESIGN.md, New). Absent for a person who may create nothing.
import { lazy, Suspense, useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useLocation, useMatch, useNavigate } from 'react-router';

import type { WorkspaceDatabase } from '../../api/types';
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
import type { CreateKind } from './CreateDialog';
import { newItemAddress, newItems, type NewItem } from './newItems';
import { newChoices, newSources, type NewChoices } from './newChoices';

const CreateDialog = lazy(() => import('./CreateDialog').then((module) => ({ default: module.CreateDialog })));

const DraftPreview = lazy(() => import('../questions/DraftPreview').then((module) => ({ default: module.DraftPreview })));

type Creation = CreateKind | 'draft';

const TRIGGER = `${buttonClass()} max-phone:size-11 max-phone:border-0 max-phone:p-0 max-phone:text-ink-2`;

// A menu under the button, and a sheet from the bottom of a phone. `!` beats the place the script gives it.
const MENU =
  'fixed inset-auto m-0 w-75 max-h-[calc(100dvh-16px)] overflow-y-auto overscroll-contain max-w-[calc(100vw-16px)] rounded-md border border-seam-strong bg-panel p-1 text-ink max-phone:inset-x-0! max-phone:top-auto! max-phone:bottom-0! max-phone:w-auto max-phone:max-w-none max-phone:rounded-b-none max-phone:rounded-t-sheet max-phone:border-b-0 max-phone:pb-3 max-phone:backdrop:backdrop-brightness-50';

const ITEM =
  'flex w-full items-start gap-3 rounded-sm px-2.5 py-2.25 text-start text-control hover:bg-panel-2 focus-visible:bg-panel-2 focus-visible:outline-none aria-disabled:cursor-default aria-disabled:text-muted max-phone:min-h-12';

function Items({ items, onChoose }: { items: NewItem[]; onChoose: (item: NewItem) => void }) {
  return items.map((item) => (
    <button key={item.key} type="button" role="menuitem" aria-disabled={item.disabled} onClick={() => !item.disabled && onChoose(item)} className={ITEM}>
      <Icon name={item.icon} className={`mt-1 ${item.disabled ? 'text-muted' : 'text-ink-2'}`} />
      <span className="min-w-0 wrap-anywhere">
        <span className="block">{item.label}</span>
        <span className="block text-label-small text-muted">{item.line}</span>
      </span>
    </button>
  ));
}

// A reopened popover can retain the scroll position of the last focused row.
export function focusNewMenu(panel: { scrollTop: number; querySelector(selector: string): Pick<HTMLElement, 'focus'> | null }) {
  panel.scrollTop = 0;
  panel.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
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
      if (panel && event instanceof ToggleEvent && event.newState === 'open') {
        focusNewMenu(panel);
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

interface CreatingProps {
  kind: Creation;
  choices: NewChoices;
  databases: WorkspaceDatabase[];
  onClose: (opened: string | null) => void;
}

function Creating({ kind, choices, databases, onClose }: CreatingProps) {
  return (
    <ErrorBoundary fallback={() => <ChunkFailed message="create.load_failed" onClose={() => onClose(null)} />}>
      <Suspense fallback={null}>
        {kind === 'draft'
          ? <DraftPreview folders={choices.buildable} databases={databases} onClose={onClose} />
          : <CreateDialog kind={kind} choices={choices} onClose={onClose} />}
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
  const [creating, setCreating] = useState<Creation | 'closed' | 'dismissed'>('closed');
  // After the dialog has left the page: while it is modal, nothing behind it takes focus.
  useEffect(() => {
    if (creating === 'dismissed') {
      button.current?.focus();
    }
  }, [creating]);

  const place = routePlace(location.pathname, location.search);
  const table = useMatch('/data/:id/:table')?.params.table;
  if (tree.data === undefined) {
    return null;
  }
  const { hasDatabase, sqlDatabases, allowSql, source } = newSources(tree.data.databases, place.projectId, table);
  const choices = newChoices(tree.data.projects, admin, place, hasDatabase);
  if (choices === null) {
    return null;
  }

  function choose(item: NewItem) {
    const address = choices === null ? null : newItemAddress(item, choices, location, source);
    if (address !== null) {
      void navigate(address);
    } else if (item.key === 'dashboard' || item.key === 'folder' || item.key === 'draft') {
      setCreating(item.key);
    }
  }

  return (
    <>
      <NewMenu items={newItems(choices, sqlDatabases.length > 0, allowSql)} onChoose={choose} buttonRef={button} />
      {(creating === 'dashboard' || creating === 'folder' || (creating === 'draft' && sqlDatabases.length > 0)) && (
        <Creating
          kind={creating}
          choices={choices}
          databases={sqlDatabases}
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
