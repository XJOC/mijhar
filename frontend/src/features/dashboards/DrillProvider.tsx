import { hashKey } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { linksFor } from './boardJump';
import { opensMenu, seriesTarget, type DrillAction } from './drill';
import { DrillContext, MenuOpenContext, NoteContext, type DrillApi, type PickRequest } from './drillContext';
import { MarkMenu } from './MarkMenu';
import { useBoardLink } from './useBoardLink';
import { useDashboard } from './useDashboard';
import { FilterStripContext, useFilterNote } from './useFilterNote';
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

type LocalAction = Exclude<DrillAction, 'board'>;
type MenuProps = Pick<DrillProviderProps, 'dashboardId' | 'filters' | 'applied'> & {
  request: PickRequest;
  onClose: () => void;
  run: (request: PickRequest, action: LocalAction) => void;
};

function ActionMenu(props: MenuProps) {
  const { board, chooseBoard } = useBoardLink(props);
  const { request, applied, onClose, run } = props;
  function choose(action: DrillAction) {
    if (action === 'board') {
      void chooseBoard();
      return;
    }
    onClose();
    run(request, action);
    if (action !== 'rows') request.returnTo?.focus();
  }
  return <MarkMenu request={request} applied={applied} board={board} onClose={onClose} onChoose={choose} />;
}

type ActiveMenu = Pick<MenuProps, 'request' | 'filters' | 'applied'> & { entry: string; visit: number };

export function DrillProvider({ dashboardId, filters, applied, onChange, children }: DrillProviderProps) {
  const [menu, setMenu] = useState<ActiveMenu | null>(null);
  const visit = useRef(0);
  const { key } = useLocation();
  // Observe the signed-in board already on screen. No prefetch of linked boards.
  const widgets = useDashboard(dashboardId, false).data?.widgets;
  const links = useMemo(() => linksFor(dashboardId, widgets ?? []), [dashboardId, widgets]);
  const { filterBy, noteApi, strip } = useFilterNote({ dashboardId, widgets, links, filters, applied, onChange });
  const showRows = useShowRows(dashboardId, filters, applied);
  const run = useCallback(
    (request: PickRequest, action: LocalAction) => {
      if (action === 'rows') {
        showRows(request);
        return;
      }
      const target = action === 'split' ? seriesTarget(request.target) : request.target;
      if (target !== null) filterBy({ ...request, target });
    },
    [filterBy, showRows],
  );
  const pick = useCallback(
    (request: PickRequest) => {
      if (opensMenu(request.target, request.point.touch)) {
        setMenu({ request, entry: key, filters, applied, visit: ++visit.current });
      } else if (request.target.filter || request.target.rows) {
        run(request, request.target.filter ? 'filter' : 'rows');
      }
    },
    [run, key, filters, applied],
  );
  const closeMenu = useCallback(() => setMenu(null), []);
  const drill = useMemo<DrillApi>(() => ({ filters, applied, pick, links, change: onChange }), [filters, applied, pick, links, onChange]);
  const changedLink = menu?.request.target.link && menu.request.target.link !== links.get(menu.request.cardId);
  const changedValues = menu && menu.applied !== applied && hashKey([menu.applied]) !== hashKey([applied]);
  if (menu && (menu.entry !== key || menu.filters !== filters || changedValues || changedLink)) {
    setMenu(null);
  }

  return (
    <DrillContext value={drill}>
      <NoteContext value={noteApi}>
        <FilterStripContext value={strip}>
          <MenuOpenContext value={menu !== null}>{children}</MenuOpenContext>
        </FilterStripContext>
      </NoteContext>
      {menu !== null && (
        <ActionMenu
          key={menu.visit} request={menu.request} dashboardId={dashboardId} filters={filters}
          applied={menu.applied} onClose={closeMenu} run={run}
        />
      )}
    </DrillContext>
  );
}
