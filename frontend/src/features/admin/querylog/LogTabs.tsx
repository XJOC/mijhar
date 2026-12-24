import type { KeyboardEvent } from 'react';

import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { formatNumber } from '../../dashboards/charts/format';
import type { LogTab } from './logView';
import { ofRunsText } from './logWords';
import { Figures } from './marks';

export const LIST_ID = 'querylog-list';

interface LogTabsProps {
  tab: LogTab;
  /** Rows of the card list, and runs under every filter; null while unknown. */
  cards: number | null;
  runs: number | null;
  failed: number | null;
  loading: boolean;
  onChange: (tab: LogTab) => void;
}

function summary({ runs, failed, loading }: Pick<LogTabsProps, 'runs' | 'failed' | 'loading'>): string {
  if (loading) {
    return t('state.loading');
  }
  if (runs === null || runs === 0) {
    return '';
  }
  return failed === null ? '' : fill(t('querylog.failed_of'), { failed: formatNumber(failed), runs: ofRunsText(runs) });
}

export function LogTabs({ tab, cards, runs, failed, loading, onChange }: LogTabsProps) {
  const counts: Record<LogTab, number | null> = loading ? { cards: null, runs: null } : { cards, runs };
  // Two tabs, so either arrow goes to the other one.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const other = tab === 'cards' ? 'runs' : 'cards';
      onChange(other);
      event.currentTarget.querySelector<HTMLElement>(`[data-tab="${other}"]`)?.focus();
    }
  };
  return (
    <div className="sticky top-0 z-3 flex h-11 shrink-0 items-end gap-4 border-b border-seam bg-panel ps-3 pe-4 max-phone:top-13 @max-[640px]:px-2">
      <div role="tablist" aria-label={t('querylog.tabs_label')} onKeyDown={onKeyDown} className="flex gap-0.5 @max-[640px]:flex-1">
        {(['cards', 'runs'] as const).map((each) => (
          <button
            key={each}
            type="button"
            role="tab"
            data-tab={each}
            aria-selected={tab === each}
            aria-controls={LIST_ID}
            tabIndex={tab === each ? 0 : -1}
            onClick={() => onChange(each)}
            className="-mb-px inline-flex items-baseline gap-1.5 border-b-2 border-transparent px-2.5 pt-2.5 pb-2 text-control whitespace-nowrap text-muted hover:text-ink aria-selected:border-accent aria-selected:font-medium aria-selected:text-ink @max-[640px]:flex-1 @max-[640px]:justify-center"
          >
            {t(`querylog.tab.${each}`)}
            <span className="font-figure text-figure-small">{counts[each] === null ? '' : formatNumber(counts[each])}</span>
          </button>
        ))}
      </div>
      <p role="status" className="ms-auto pb-2.5 text-label whitespace-nowrap text-muted @max-[640px]:hidden">
        <Figures text={summary({ runs, failed, loading })} small />
      </p>
    </div>
  );
}
