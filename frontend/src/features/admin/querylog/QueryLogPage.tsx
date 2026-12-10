import { useState } from 'react';

import { t } from '../../../i18n';
import { PageCredit } from '../../workspace/PageCredit';
import { InspectorSheet } from '../alerts/InspectorSheet';
import { useIsSheet } from '../alerts/useIsSheet';
import type { CardSort } from './cardsOrder';
import { FilterBar } from './FilterBar';
import { LogHeader } from './LogHeader';
import { LogInspector } from './LogInspector';
import { LogList } from './LogList';
import { LIST_ID, LogTabs } from './LogTabs';
import { apiFilters } from './logView';
import { subjectTitle, runSubject } from './logWords';
import { narrowedTo, shownSelection } from './screenModel';
import { useLogScreen, useRefresh, type LogScreen } from './useLogScreen';
import { useLogView } from './useLogView';
import { usePaging } from './usePaging';

/** What the card chip says: the title of the group the log is narrowed to. */
function cardTitle(key: string | null, screen: LogScreen): string {
  const found = key === null ? null : narrowedTo(key, screen.groups?.groups ?? [], screen.page?.runs ?? []);
  if (found === null) {
    return t('querylog.group.unknown');
  }
  return subjectTitle('strip' in found ? found : runSubject(found));
}

/** Closing the sheet gives focus back to the row it was opened from. */
function closeSheet(select: (selection: null) => void) {
  const row = document.querySelector<HTMLElement>('[data-row][aria-selected="true"]');
  select(null);
  row?.focus({ preventScroll: true });
}

/** "سجل الاستعلامات": the cards that need attention, each with its history, then every run (docs/design/querylog.md). */
export function QueryLogPage() {
  const controls = useLogView();
  const { view } = controls;
  const [sort, setSort] = useState<CardSort | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const paging = usePaging(JSON.stringify(apiFilters(view)));
  const screen = useLogScreen(view, paging, sort, menuOpen);
  const refresh = useRefresh();
  const sheet = useIsSheet();
  const phase = refresh.busy ? 'loading' : screen.phase;
  const now = new Date(screen.updatedAt);
  const shown = phase === 'data' ? shownSelection(view, sheet, [...screen.attention, ...screen.others], screen.page?.runs ?? []) : null;
  const beside = !sheet && (phase === 'data' || phase === 'loading');
  const inspector = (onClose?: () => void) => <LogInspector shown={shown} loading={phase === 'loading'} controls={controls} now={now} onClose={onClose} />;
  const close = () => closeSheet(controls.select);

  return (
    <section aria-labelledby="querylog-title" className="flex h-full min-h-0 flex-col max-phone:h-auto">
      <LogHeader updatedAt={screen.updatedAt} busy={refresh.busy} onRefresh={refresh.run} />
      {phase !== 'fresh' && <FilterBar controls={controls} facets={screen.groups?.facets} total={screen.runCount} cardTitle={cardTitle(view.card, screen)} onMenu={setMenuOpen} />}
      <div className={`grid min-h-0 flex-1 max-phone:block ${beside ? 'grid-cols-[minmax(0,1fr)_22.5rem] max-sheet:grid-cols-[minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)]'} ${phase === 'fresh' ? 'border-t border-seam' : ''}`}>
        <div className="@container flex min-h-0 min-w-0 flex-col overflow-y-auto bg-panel max-phone:overflow-visible">
          {phase !== 'fresh' && phase !== 'error' && (
            <LogTabs tab={view.tab} cards={screen.cardCount} runs={screen.runCount} failed={screen.failedCount} loading={phase === 'loading'} onChange={(tab) => controls.show({ tab, selection: null })} />
          )}
          <div id={LIST_ID} role="tabpanel">
            <LogList phase={phase} screen={screen} controls={controls} paging={paging} shown={shown} sheet={sheet} now={now} sort={sort} onSort={setSort} />
          </div>
          <PageCredit className="mt-auto px-4 py-3.5" />
        </div>
        {beside && (
          <aside aria-label={t('querylog.details')} className="min-h-0 overflow-y-auto border-s border-seam bg-panel">
            {inspector()}
          </aside>
        )}
      </div>
      {sheet && shown !== null && (
        <InspectorSheet label={t('querylog.details')} className="mx-auto max-w-160" onClose={close}>
          <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 rounded-full bg-seam-strong" />
          {inspector(close)}
        </InspectorSheet>
      )}
    </section>
  );
}
