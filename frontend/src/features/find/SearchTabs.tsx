import type { MessageKey } from '../../i18n';
import { t } from '../../i18n';
import type { Counts } from './matches';
import type { FindTab } from './rows';

const LABEL: Record<FindTab, MessageKey> = {
  all: 'find.tab_all',
  dashboard: 'find.tab_dashboard',
  question: 'find.tab_question',
  card: 'find.tab_card',
  table: 'find.tab_table',
  folder: 'find.tab_folder',
};

interface SearchTabsProps {
  shown: readonly FindTab[];
  counts: Counts;
  current: FindTab;
  listId: string;
  onPick: (tab: FindTab) => void;
}

/** The result types with their counts. Focus stays in the input, which walks them with Tab. */
export function SearchTabs({ shown, counts, current, listId, onPick }: SearchTabsProps) {
  return (
    <div role="tablist" aria-label={t('find.types')} className="flex shrink-0 gap-0.5 overflow-x-auto border-b border-seam px-2.5 [scrollbar-width:none] max-phone:px-1.5">
      {shown.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          tabIndex={-1}
          aria-selected={tab === current}
          aria-controls={listId}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(tab)}
          // On a phone an empty type gives its room away, except the open one.
          className={`-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent p-2 text-control text-muted hover:text-ink aria-selected:border-accent aria-selected:font-medium aria-selected:text-ink max-phone:px-1.5 ${counts[tab] === 0 ? `opacity-55 ${tab === current || tab === 'all' ? '' : 'max-phone:hidden'}` : ''}`}
        >
          {t(LABEL[tab])} <span className="font-figure text-figure-small">{counts[tab]}</span>
        </button>
      ))}
    </div>
  );
}
