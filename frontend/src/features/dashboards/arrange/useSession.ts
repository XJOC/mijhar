import { useCallback, useRef, useState } from 'react';

import type { Box } from './placement';
import { sessionReducer, startSession, type Session, type SessionAction } from './session';

/**
 * The session with its newest value at hand: gestures listen on the window, outside any render, and each act
 * answers the session it made, so what it did can be said at once.
 */
export function useSession(boxes: () => readonly Box[]) {
  const [session, setSession] = useState(() => startSession(boxes()));
  const newest = useRef(session);
  const act = useCallback((action: SessionAction): Session => {
    newest.current = sessionReducer(newest.current, action);
    setSession(newest.current);
    return newest.current;
  }, []);
  const latest = useCallback(() => newest.current, []);
  return { session, act, latest };
}
