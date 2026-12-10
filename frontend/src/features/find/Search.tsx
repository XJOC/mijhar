// The search in the top bar: its trigger and shortcut. The dialog and the matching load when it first opens.
import { lazy, Suspense, useEffect, useRef, useState, type Ref } from 'react';

import { Icon } from '../../components/icons';
import { APPLE } from '../../components/platform';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import { ErrorBoundary } from '../dashboards/ErrorBoundary';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { isFindShortcut } from './shortcut';

const SearchDialog = lazy(() => import('./SearchDialog').then((module) => ({ default: module.SearchDialog })));

const TRIGGER =
  'mx-auto flex h-8 w-[min(420px,40vw)] min-w-0 items-center gap-2.5 rounded-sm border border-seam bg-panel ps-2.5 pe-1.5 text-start text-control text-muted transition-colors duration-150 ease-standard hover:border-seam-strong max-phone:me-0 max-phone:size-10 max-phone:justify-center max-phone:border-0 max-phone:bg-transparent max-phone:p-0 max-phone:text-ink-2';

function Trigger({ prompt, onOpen, ref }: { prompt: string; onOpen: () => void; ref: Ref<HTMLButtonElement> }) {
  return (
    <button ref={ref} type="button" aria-label={prompt} aria-haspopup="dialog" onClick={onOpen} className={TRIGGER}>
      <Icon name="search" />
      <span className="min-w-0 flex-1 truncate max-phone:hidden">{prompt}</span>
      <kbd dir="ltr" className="shrink-0 rounded-sm border border-seam-strong px-1.5 font-mono text-mono-small font-medium max-phone:hidden">
        {APPLE ? '⌘K' : 'Ctrl K'}
      </kbd>
    </button>
  );
}

// The dialog's file did not arrive: say so, since a click that does nothing says nothing.
function LoadFailed({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    showToast({ text: t('find.load_failed') }, 8);
    onClose();
  }, [onClose]);
  return null;
}

/** The shortcut opens and closes the search from anywhere, but not over another modal. */
function useFindShortcut(open: boolean, toggle: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isFindShortcut(event, APPLE) && (open || document.querySelector('dialog:modal') === null)) {
        event.preventDefault();
        toggle();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, toggle]);
}

type State = 'closed' | 'open' | 'dismissed';

export function Search() {
  const [state, setState] = useState<State>('closed');
  const trigger = useRef<HTMLButtonElement>(null);
  const tree = useWorkspaceTree();
  // Until the tree says otherwise, the words name tables: most people who search browse some.
  const tables = tree.data === undefined || tree.data.databases.some((database) => database.is_active);
  const prompt = t(tables ? 'find.prompt' : 'find.prompt_no_tables');
  const open = state === 'open';
  const dismiss = () => setState('dismissed');

  useFindShortcut(open, () => setState(open ? 'dismissed' : 'open'));
  // After the dialog has left the page: while it is modal, nothing behind it takes focus.
  useEffect(() => {
    if (state === 'dismissed') {
      trigger.current?.focus();
    }
  }, [state]);

  return (
    <>
      <Trigger ref={trigger} prompt={prompt} onOpen={() => setState('open')} />
      {open && (
        <ErrorBoundary fallback={() => <LoadFailed onClose={dismiss} />}>
          <Suspense fallback={null}>
            <SearchDialog prompt={prompt} tables={tables} onDismiss={dismiss} onLeave={() => setState('closed')} />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}
