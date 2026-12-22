import { useQueryClient, type MutationState } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, type BlockerFunction } from 'react-router';

import type { WidgetForm } from './widgetInput';

/**
 * Whether what the editor wrote has reached the server: the save of the form that was sent, or a removal sent with
 * nothing (deleting the card) since the editor opened. The editor's own move after either must not ask.
 */
export function written(states: readonly Pick<MutationState, 'status' | 'variables' | 'submittedAt'>[], sent: unknown, openedAt: number): boolean {
  return states.some(
    (state) => state.status === 'success' && (state.variables === undefined ? state.submittedAt >= openedAt : state.variables === sent),
  );
}

/** Remembers the form a save sent, and answers whether it, or a removal, has been written. */
export function useWritten() {
  const client = useQueryClient();
  const sent = useRef<WidgetForm | null>(null);
  const [openedAt] = useState(() => Date.now());
  return {
    send: (form: WidgetForm) => {
      sent.current = form;
    },
    // Read when the move happens: the save's own move comes before the page draws its success.
    done: () => written(client.getMutationCache().getAll().map((mutation) => mutation.state), sent.current, openedAt),
  };
}

/**
 * Holds unsaved work: a way out inside the app (a link, cancel, the browser's back) waits for an answer, and
 * closing or reloading the tab gets the browser's own question. Mounted only while there is something to lose.
 */
export function useLeaveGuard(done: () => boolean) {
  const blocker = useBlocker(
    useCallback<BlockerFunction>(
      ({ currentLocation, nextLocation }) =>
        !done() && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search),
      [done],
    ),
  );
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!done()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [done]);
  return blocker;
}
