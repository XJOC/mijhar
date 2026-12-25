// The control beside "تحديث": how often the board refreshes itself, and full screen. Viewers have it too.

import { useLocation, useSearchParams } from 'react-router';

import type { DashboardFilter } from '../../api/types';
import { Icon } from '../../components/icons';
import { MENU_ROW } from '../../components/menu';
import { Popover } from '../../components/Popover';
import { plural, t } from '../../i18n';
import { ActionWords } from './ActionWords';
import { readRefresh, refreshOffered, REFRESH_MINUTES, writeRefresh } from './autoRefresh';
import { NAMED_ACTION } from './cardTools';
import { fill } from './drill';
import { enterFullBoard } from './fullBoard';

export const everyText = (minutes: number): string => plural('refresh.every', minutes, String(minutes));

/** The address's interval and the way to change it, which is not a step of its own in the history. */
export function useRefreshChoice(filters: readonly DashboardFilter[]) {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  return {
    minutes: readRefresh(filters, params),
    // The state says how the board was reached, which its way back reads.
    choose: (next: number | null) => setParams(writeRefresh(params, next), { replace: true, state, preventScrollReset: true }),
  };
}

function Choice({ label, checked, onChoose }: { label: string; checked: boolean; onChoose: () => void }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={checked} onClick={onChoose} className={`${MENU_ROW} ${checked ? 'font-medium' : ''}`}>
      <Icon name="check" className={checked ? 'text-accent-text opacity-100!' : 'invisible'} />
      {label}
    </button>
  );
}

export function DisplayMenu({ filters }: { filters: readonly DashboardFilter[] }) {
  const { pathname } = useLocation();
  const { minutes, choose } = useRefreshChoice(filters);
  const word = minutes === null ? t('display.short') : everyText(minutes);
  return (
    <div data-display="" className="flex justify-center stacked:min-w-11 stacked:items-stretch stacked:[&>div]:w-full stacked:[&_button[aria-controls]]:h-full stacked:[&_button[aria-controls]]:w-full">
      <Popover
        label={minutes === null ? t('display.title') : `${t('display.title')}: ${word}`}
        trigger={
          <>
            <Icon name="clock" />
            {minutes === null ? <span>{word}</span> : <ActionWords full={word} short={fill(t('refresh.short'), { count: String(minutes) })} />}
          </>
        }
        triggerClassName={NAMED_ACTION}
        align="end"
        sheet
        returnFocus
        menu
      >
        {(close) => (
          <div role="menu" aria-label={t('display.title')}>
            {refreshOffered(filters) && (
              <div role="group" aria-label={t('refresh.title')} className="mb-1 border-b border-seam pb-1">
                <p aria-hidden="true" className="px-3 py-1 text-label text-muted">
                  {t('refresh.title')}
                </p>
                {[null, ...REFRESH_MINUTES].map((each) => (
                  <Choice
                    key={String(each)}
                    label={each === null ? t('refresh.off') : everyText(each)}
                    checked={minutes === each}
                    onChoose={() => {
                      close();
                      choose(each);
                    }}
                  />
                ))}
              </div>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                enterFullBoard(pathname);
              }}
              className={MENU_ROW}
            >
              <Icon name="enlarge" />
              {t('display.full')}
            </button>
          </div>
        )}
      </Popover>
    </div>
  );
}
