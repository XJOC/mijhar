import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useSubjectText } from '../questions/words';

type TabId = 'card' | 'rows';

interface PreviewTabsProps {
  /** The row count of the shown result; null before one arrived. */
  rowCount: number | null;
  card: ReactNode;
  rows: ReactNode;
  runButton: ReactNode;
  /** The line under the tabs: how a download of the result went. */
  notice: ReactNode;
}

const TAB =
  'border-b-2 border-transparent pt-2.5 pb-2.25 text-control text-muted transition-colors duration-150 ease-standard hover:text-ink aria-selected:border-accent aria-selected:font-medium aria-selected:text-ink';
const PANE = 'flex flex-col gap-2.5 px-6 pt-3 pb-6 max-sheet:px-4.5 max-phone:order-2 max-phone:px-3.5 max-phone:pb-4';

/** "البطاقة" and "الصفوف": the card in its row, or the result as a table (ARIA tabs, arrow keys move). */
export function PreviewTabs({ rowCount, card, rows, runButton, notice }: PreviewTabsProps) {
  const words = useSubjectText();
  const [tab, setTab] = useState<TabId>('card');
  const id = useId();
  const buttons = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  function onKey(event: KeyboardEvent) {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 'card' : event.key === 'End' || tab === 'card' ? 'rows' : 'card';
      setTab(next);
      buttons.current[next]?.focus();
    }
  }

  const tabButton = (which: TabId, label: ReactNode) => (
    <button
      ref={(element) => {
        buttons.current[which] = element;
      }}
      type="button"
      role="tab"
      id={`${id}-${which}-tab`}
      aria-selected={tab === which}
      aria-controls={`${id}-${which}`}
      tabIndex={tab === which ? 0 : -1}
      onClick={() => setTab(which)}
      onKeyDown={onKey}
      className={TAB}
    >
      {label}
    </button>
  );

  return (
    <>
      {/* Positioned, or the words kept for screen readers leave the line and widen the page. */}
      <div className="@container relative flex shrink-0 flex-wrap items-center justify-between gap-x-2 border-b border-seam px-6 max-sheet:px-4.5 max-phone:order-1 max-phone:px-3.5">
        <div role="tablist" aria-label={t('preview.title')} className="flex gap-5 max-phone:gap-3">
          {tabButton('card', words('editor.tab_card'))}
          {tabButton(
            'rows',
            <>
              {t('editor.tab_rows')}{' '}
              {rowCount !== null && <span className="font-figure text-figure-small">{formatNumber(rowCount)}</span>}
            </>,
          )}
        </div>
        {runButton}
      </div>
      {notice !== false && notice !== null && <div className="px-6 pt-2 max-sheet:px-4.5 max-phone:order-1 max-phone:px-3.5">{notice}</div>}
      <section role="tabpanel" id={`${id}-card`} aria-labelledby={`${id}-card-tab`} hidden={tab !== 'card'} className={PANE}>
        {card}
      </section>
      <section role="tabpanel" id={`${id}-rows`} aria-labelledby={`${id}-rows-tab`} hidden={tab !== 'rows'} className={PANE}>
        {rows}
      </section>
    </>
  );
}
