import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';

import { NO_FILTERS, readView, writeView, type LogSelection, type LogView, type LogViewFilters } from './logView';

/** The view in the address, and the ways it changes. Each change replaces the entry, so "back" leaves the page. */
export function useLogView() {
  const [params, setParams] = useSearchParams();
  const view = useMemo(() => readView(params), [params]);
  const change = useCallback(
    (patch: Partial<LogView>) => setParams((current) => writeView({ ...readView(current), ...patch }), { replace: true }),
    [setParams],
  );
  return {
    view,
    /** Another filter shows other runs, so what was selected goes. */
    filter: useCallback((patch: Partial<LogViewFilters>) => change({ ...patch, selection: null }), [change]),
    clear: useCallback(() => change({ ...NO_FILTERS, selection: null }), [change]),
    select: useCallback((selection: LogSelection | null) => change({ selection }), [change]),
    show: change,
  };
}

export type LogViewControls = ReturnType<typeof useLogView>;
