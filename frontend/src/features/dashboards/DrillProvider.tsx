import { useCallback, useMemo, useState, type ReactNode } from 'react';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { actionsOf, type DrillAction } from './drill';
import { DrillContext, NoteContext, type DrillApi, type PickRequest } from './drillContext';
import { MarkMenu } from './MarkMenu';
import { useFilterNote } from './useFilterNote';
import { useShowRows } from './useShowRows';

interface DrillProviderProps {
  dashboardId: number;
  filters: readonly DashboardFilter[];
  /** The values in the address. */
  applied: FilterValues;
  /** Writes the values to the address as one new history entry. */
  onChange: (values: FilterValues) => void;
  children: ReactNode;
}

/**
 * Makes the dashboard's filters and the cards' rows the target of the marks. A
 * mouse click runs its one action at once; two actions, or a touch, open a
 * menu. The same value twice clears the filter. Nothing here runs a query:
 * the filter changes and the cards that use it run as for any filter change,
 * and the rows page asks for its own rows when it opens.
 */
export function DrillProvider({ dashboardId, filters, applied, onChange, children }: DrillProviderProps) {
  const [menu, setMenu] = useState<PickRequest | null>(null);
  const { filterBy, noteApi } = useFilterNote(applied, onChange);
  const showRows = useShowRows(dashboardId, filters, applied);
  const run = useCallback(
    (request: PickRequest, action: DrillAction) => (action === 'filter' ? filterBy(request) : showRows(request)),
    [filterBy, showRows],
  );
  const pick = useCallback(
    (request: PickRequest) => {
      const actions = actionsOf(request.target);
      if (actions.length === 1 && !request.point.touch) {
        run(request, actions[0] ?? 'filter');
      } else if (actions.length > 0) {
        setMenu(request);
      }
    },
    [run],
  );
  const closeMenu = useCallback(() => setMenu(null), []);
  const drill = useMemo<DrillApi>(() => ({ filters, applied, pick }), [filters, applied, pick]);

  return (
    <DrillContext value={drill}>
      <NoteContext value={noteApi}>{children}</NoteContext>
      {menu !== null && (
        <MarkMenu
          request={menu}
          applied={applied}
          onClose={closeMenu}
          onChoose={(action) => {
            closeMenu();
            run(menu, action);
            if (action === 'filter') {
              menu.returnTo?.focus();
            }
          }}
        />
      )}
    </DrillContext>
  );
}
