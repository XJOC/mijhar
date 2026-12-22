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
  /**
   * The panes fill the box they are in, which scrolls them, and the tabs share one line (the desk). Only a tablet's
   * width breaks it, before the answer's actions.
   */
  fill?: boolean;
  /** On that line, after the tabs. */
  lead?: ReactNode;
  /** Under that line, over the panes. */
  below?: ReactNode;
}

const TAB =
  'border-b-2 border-transparent pt-2.5 pb-2.25 text-control text-muted transition-colors duration-150 ease-standard hover:text-ink aria-selected:border-accent aria-selected:font-medium aria-selected:text-ink';
const PANE = 'flex flex-col gap-2.5 px-6 pt-3 pb-6 max-sheet:px-4.5 max-phone:order-2 max-phone:px-3.5 max-phone:pb-4';
const FILL = 'flex min-h-0 flex-1 flex-col gap-2.5 overflow-auto px-4 pt-2 pb-3 max-phone:order-2 max-phone:flex-none max-phone:overflow-visible max-phone:px-3.5';

/** "البطاقة" and "الصفوف": the card in its row, or the result as a table (ARIA tabs, arrow keys move). */
export function PreviewTabs({ rowCount, card, rows, runButton, notice, fill = false, lead, below }: PreviewTabsProps) {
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
      {/* Positioned, or the words kept for screen readers leave the scrolled line and widen the page. */}
      <div className={`@container relative flex shrink-0 items-center gap-x-2 border-b border-seam max-phone:order-1 max-phone:px-3.5 ${fill ? 'bg-panel px-4 !gap-x-1.5 phone:@max-[780px]:flex-wrap max-phone:overflow-x-auto max-phone:[&>*]:shrink-0' : 'flex-wrap justify-between px-6 max-sheet:px-4.5'}`}>
        <div role="tablist" aria-label={t('preview.title')} className={`flex max-phone:gap-3 ${fill ? 'shrink-0 gap-4 whitespace-nowrap max-phone:!flex-nowrap' : 'gap-5'}`}>
          {tabButton('card', words('editor.tab_card'))}
          {tabButton(
            'rows',
            <>
              {t('editor.tab_rows')}{' '}
              {rowCount !== null && <span className="font-mono text-mono-small">{formatNumber(rowCount)}</span>}
            </>,
          )}
        </div>
        {lead}
        {runButton}
      </div>
      {below !== undefined && <div className="contents max-phone:block max-phone:order-1">{below}</div>}
      {notice !== false && notice !== null && <div className="px-6 pt-2 max-sheet:px-4.5 max-phone:order-1 max-phone:px-3.5">{notice}</div>}
      <section role="tabpanel" id={`${id}-card`} aria-labelledby={`${id}-card-tab`} hidden={tab !== 'card'} className={fill ? FILL : PANE}>
        {card}
      </section>
      <section role="tabpanel" id={`${id}-rows`} aria-labelledby={`${id}-rows-tab`} hidden={tab !== 'rows'} className={fill ? FILL : PANE}>
        {rows}
      </section>
    </>
  );
}
