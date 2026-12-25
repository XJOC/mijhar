// What stands where the actions were while the board fills the screen: how fresh it is, and the way out.

import { useEffect, useRef, useState } from 'react';

import type { DashboardFilter } from '../../api/types';
import { Button } from '../../components/Button';
import { FLOATING } from '../../components/menu';
import { t } from '../../i18n';
import { useOldestAnswer } from './BoardRefresh';
import { everyText, useRefreshChoice } from './DisplayMenu';
import { leaveToBoard } from './fullBoard';
import { formatClock } from './runTime';

/** Whether the line has scrolled off. */
function useScrolledOff() {
  const line = useRef<HTMLDivElement>(null);
  const [off, setOff] = useState(false);
  useEffect(() => {
    if (line.current === null || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => setOff(entry?.isIntersecting === false));
    observer.observe(line.current);
    return () => observer.disconnect();
  }, []);
  return { line, off };
}

export function FullBoardLine({ filters, widgets }: { filters: readonly DashboardFilter[]; widgets: readonly number[] }) {
  const oldest = useOldestAnswer(widgets);
  const { minutes } = useRefreshChoice(filters);
  const { line, off } = useScrolledOff();
  const exit = useRef<HTMLButtonElement>(null);
  useEffect(() => exit.current?.focus({ preventScroll: true }), []);
  return (
    <div ref={line} className="flex min-h-control flex-wrap items-center justify-end gap-x-4 gap-y-2 text-control text-muted max-phone:pb-1.5">
      {oldest !== null && (
        <span>
          {t('board.updated')}{' '}
          <time dateTime={new Date(oldest).toISOString()} dir="ltr" className="font-figure">
            {formatClock(oldest)}
          </time>
        </span>
      )}
      {minutes !== null && <span>{everyText(minutes)}</span>}
      {/* A phone has no Escape, so the way out stays within the thumb's reach however far the board scrolls. */}
      <Button ref={exit} onClick={leaveToBoard} className={off ? `fixed end-4 bottom-4 z-20 min-h-11 ${FLOATING}` : 'max-phone:min-h-11'}>
        {t('display.leave')}
      </Button>
    </div>
  );
}
