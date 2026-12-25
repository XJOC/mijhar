// What stands where the actions were while the board fills the screen: how fresh it is, and the way out.

import { useEffect, useRef } from 'react';

import type { DashboardFilter } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { useOldestAnswer } from './BoardRefresh';
import { everyText, useRefreshChoice } from './DisplayMenu';
import { leaveFullBoard } from './fullBoard';
import { formatClock } from './runTime';

/** The control that opened full screen is drawn again after leaving it, and takes the focus back. */
function leave() {
  leaveFullBoard();
  requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-display] button')?.focus());
}

export function FullBoardLine({ filters, widgets }: { filters: readonly DashboardFilter[]; widgets: readonly number[] }) {
  const oldest = useOldestAnswer(widgets);
  const { minutes } = useRefreshChoice(filters);
  const exit = useRef<HTMLButtonElement>(null);
  useEffect(() => exit.current?.focus({ preventScroll: true }), []);
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 text-control text-muted">
      {oldest !== null && (
        <span>
          {t('board.updated')}{' '}
          <time dateTime={new Date(oldest).toISOString()} dir="ltr" className="font-figure">
            {formatClock(oldest)}
          </time>
        </span>
      )}
      {minutes !== null && <span>{everyText(minutes)}</span>}
      <Button ref={exit} onClick={leave} className="max-phone:min-h-11">
        {t('display.leave')}
      </Button>
    </div>
  );
}
