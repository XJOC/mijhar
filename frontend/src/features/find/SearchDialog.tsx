// The search dialog (DESIGN.md, Search). Loaded when it first opens.
import { useEffect, useId, useRef, type KeyboardEvent, type RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { Icon } from '../../components/icons';
import { useIsPhone } from '../../components/useIsPhone';
import { plural, t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { formatNumber } from '../dashboards/charts/format';
import { destination } from './destination';
import { optionId } from './ResultList';
import type { Row } from './rows';
import { SearchBody } from './SearchBody';
import { SearchTabs } from './SearchTabs';
import { useFind, type Find } from './useFind';

const DIALOG =
  'mx-auto mt-18 mb-auto max-h-[min(600px,calc(100dvh-104px))] w-[min(640px,calc(100vw-32px))] flex-col overflow-hidden rounded-md border border-seam-strong bg-panel p-0 text-ink backdrop:backdrop-brightness-50 open:flex open:animate-rise max-phone:m-0 max-phone:h-dvh max-phone:max-h-dvh max-phone:w-full max-phone:max-w-full max-phone:rounded-none max-phone:border-0 max-phone:open:animate-none';

function Key({ children }: { children: string }) {
  return (
    <kbd dir="ltr" className="rounded-xs border border-seam-strong px-1.5 font-mono text-mono-small font-medium text-muted">
      {children}
    </kbd>
  );
}

/** The keys and the count. On a phone there are no keys, and the count is still read out. */
function Footer({ find, tabsShown }: { find: Find; tabsShown: boolean }) {
  const found = find.matches === undefined || !find.typing ? undefined : find.tab === 'all' ? find.matches.counts.all : find.matches.counts[find.tab];
  const count = found === undefined ? '' : plural('find.results', found, formatNumber(found));
  const hint = (key: string, word: string) => (
    <span className="flex items-center gap-1.5">
      <Key>{key}</Key>
      {word}
    </span>
  );
  return (
    <>
      <p role="status" className="sr-only">
        {count}
      </p>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-seam px-4 py-2 text-label-small text-muted max-phone:hidden">
        {find.rows.length > 0 && hint('↑↓', t('find.key_move'))}
        {find.rows.length > 0 && hint('↵', t('find.key_open'))}
        {tabsShown && hint('Tab', t('find.key_tab'))}
        {hint('Esc', t('find.key_close'))}
        <span aria-hidden="true" className="ms-auto">
          {found !== 0 && count}
        </span>
      </div>
    </>
  );
}

/** The keys of the input: the arrows walk the rows, Tab the types while they show, Enter opens. */
function inputKeys(find: Find, tabsShown: boolean, choose: (row: Row) => void) {
  return (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      find.step(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Tab' && tabsShown) {
      event.preventDefault();
      find.stepTab(event.shiftKey ? -1 : 1);
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (find.activeRow !== undefined) {
        choose(find.activeRow);
      }
    }
  };
}

interface SearchInputProps {
  find: Find;
  prompt: string;
  listId: string;
  /** The id of the selected row, which the input announces as it keeps focus. */
  active: string | undefined;
  tabsShown: boolean;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onDismiss: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
}

/** The field that drives the list, with Escape's name beside it, or "cancel" on a phone. */
function SearchInput({ find, prompt, listId, active, tabsShown, onKeyDown, onDismiss, inputRef }: SearchInputProps) {
  const phone = useIsPhone();
  return (
    <div className={`flex h-13 shrink-0 items-center gap-2.5 ps-4 pe-3 max-phone:h-14 max-phone:border-b max-phone:border-seam max-phone:ps-3.5 max-phone:pe-1.5 ${tabsShown ? '' : 'border-b border-seam'}`}>
      <Icon name="search" className="text-muted" />
      <input
        ref={inputRef}
        value={find.query}
        onChange={(event) => find.type(event.target.value)}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={active}
        aria-autocomplete="list"
        aria-label={prompt}
        // A phone has no room for the whole of it, which the page under the field says.
        placeholder={phone ? t('find.label') : prompt}
        autoComplete="off"
        spellCheck={false}
        className="h-full min-w-0 flex-1 bg-transparent text-title text-ink outline-none placeholder:text-muted"
      />
      <span className="max-phone:hidden">
        <Key>Esc</Key>
      </span>
      <button type="button" onClick={onDismiss} className="hidden h-field shrink-0 px-2 text-control text-accent-text max-phone:block">
        {t('action.cancel')}
      </button>
    </div>
  );
}

/** Opens as a modal with the input focused, and keeps the selected row in sight. */
function useDialog(find: Find, listId: string) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const active = find.activeRow === undefined ? undefined : optionId(listId, find.activeRow);
  useEffect(() => {
    dialog.current?.showModal();
    input.current?.focus();
  }, []);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [find.query, find.tab]);
  useEffect(() => {
    if (active !== undefined) {
      document.getElementById(active)?.scrollIntoView({ block: 'nearest' });
    }
  }, [active]);
  return { dialog, input, body, active };
}

interface SearchDialogProps {
  /** The trigger's words, which the input repeats. */
  prompt: string;
  tables: boolean;
  /** Closed without opening anything: focus goes back to the trigger. */
  onDismiss: () => void;
  /** Closed because a result opens another place. */
  onLeave: () => void;
}

export function SearchDialog({ prompt, tables, onDismiss, onLeave }: SearchDialogProps) {
  const find = useFind();
  const viewer = useMe().data?.role !== 'admin';
  const navigate = useNavigate();
  const here = useLocation();
  const listId = useId();
  const { dialog, input, body, active } = useDialog(find, listId);
  const tabsShown = find.typing && find.matches !== undefined;

  function choose(row: Row) {
    if (row.kind === 'more') {
      find.expand(row.dashboardId);
    } else if (row.kind === 'unavailable') {
      void find.index.refetch();
    } else {
      const to = destination(row, here);
      if (to !== null) {
        onLeave();
        void navigate(to);
      }
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-label={t('find.label')}
      // Escape: `cancel` comes with the key, `close` a task later, when the shortcut may already have been pressed.
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClose={onDismiss}
      // The element itself is only hit outside the box, on the scrim.
      onClick={(event) => event.target === event.currentTarget && onDismiss()}
      className={DIALOG}
    >
      <SearchInput find={find} prompt={prompt} listId={listId} active={active} tabsShown={tabsShown} onKeyDown={inputKeys(find, tabsShown, choose)} onDismiss={onDismiss} inputRef={input} />
      {tabsShown && find.matches !== undefined && <SearchTabs shown={find.tabs} counts={find.matches.counts} current={find.tab} listId={listId} onPick={find.openTab} />}
      <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-1.5">
        <SearchBody find={find} listId={listId} tables={tables} viewer={viewer} onChoose={choose} />
      </div>
      <Footer find={find} tabsShown={tabsShown} />
    </dialog>
  );
}
