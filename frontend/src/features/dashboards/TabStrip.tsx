import { useState, type KeyboardEvent } from 'react';

import type { Tab } from '../../api/types';
import { Icon } from '../../components/icons';
import { Popover } from '../../components/Popover';
import { t } from '../../i18n';
import { nextTabIndex, TAB_PANEL_ID, tabButtonId } from './tabs';
import { useInk, useStripEdges, type StripEdges } from './useTabStrip';

// The strip fades 44px at each edge that has more tabs behind it, with a mask so no colour shows.
// The gradients point at the physical edge that is the inline end, so each direction has its own.
const FADE_END =
  'rtl:[mask-image:linear-gradient(to_right,transparent_0,var(--color-ink)_44px)] ltr:[mask-image:linear-gradient(to_left,transparent_0,var(--color-ink)_44px)]';
const FADE_START =
  'rtl:[mask-image:linear-gradient(to_left,transparent_0,var(--color-ink)_44px)] ltr:[mask-image:linear-gradient(to_right,transparent_0,var(--color-ink)_44px)]';
const FADE_BOTH =
  '[mask-image:linear-gradient(to_right,transparent_0,var(--color-ink)_44px,var(--color-ink)_calc(100%_-_44px),transparent_100%)]';

function fadeClass({ start, end }: StripEdges): string {
  if (start && end) {
    return FADE_BOTH;
  }
  if (end) {
    return FADE_END;
  }
  return start ? FADE_START : '';
}

const TAB =
  'inline-flex h-10 max-w-[26ch] flex-none items-center px-0.5 text-control whitespace-nowrap text-muted transition-colors duration-150 ease-standard hover:text-ink aria-selected:font-semibold aria-selected:text-ink focus-visible:rounded-sm focus-visible:-outline-offset-2 max-phone:h-11 max-phone:max-w-[22ch] max-phone:text-body';

const ALL_TABS_TRIGGER =
  'inline-flex h-control items-center gap-1.5 rounded-sm ps-2.5 pe-2 text-label text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink aria-expanded:bg-panel-2 aria-expanded:text-ink';

interface TabStripProps {
  tabs: readonly Tab[];
  openId: number;
  onOpen: (tab: Tab) => void;
}

interface StripProps extends TabStripProps {
  /** How the strip behaves in the place that holds it, such as under a sticky bar. */
  className?: string;
}

/** Every tab in full, for a strip whose names do not fit. */
function AllTabs({ tabs, openId, onOpen }: TabStripProps) {
  return (
    <div className="flex flex-none items-center">
      <Popover
        align="end"
        triggerClassName={ALL_TABS_TRIGGER}
        trigger={
          <>
            <span className="max-phone:hidden">{t('tabs.all')}</span>
            <span className="font-figure text-figure-small text-muted">{tabs.length}</span>
            <Icon name="chevronDown" size={16} />
          </>
        }
      >
        {(close) => (
          <div className="max-h-[60vh] w-[min(340px,92vw)] overflow-auto">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-current={tab.id === openId}
                onClick={() => {
                  onOpen(tab);
                  close();
                }}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-start text-control leading-[1.45] text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel hover:text-ink aria-[current=true]:font-medium aria-[current=true]:text-ink"
              >
                <Icon name="check" className={tab.id === openId ? 'text-accent-text' : 'invisible'} />
                <span>{tab.name}</span>
              </button>
            ))}
          </div>
        )}
      </Popover>
    </div>
  );
}

/**
 * The dashboard's tabs as a tablist. Arrow keys move focus and Enter or Space
 * opens the focused tab, so arrowing past a tab never runs its queries.
 */
export function TabStrip({ tabs, openId, onOpen, className = '' }: StripProps) {
  const { list, ink } = useInk(openId, tabs);
  const edges = useStripEdges(list, tabs);
  // The tab that holds the one tab stop: the focused one while focus is in the strip, else the open one.
  const [focusId, setFocusId] = useState<number | null>(null);
  const stop = focusId ?? openId;

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
    const index = buttons.indexOf(document.activeElement as HTMLElement);
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const next = index === -1 ? null : nextTabIndex(event.key, index, buttons.length, rtl);
    const target = next === null ? undefined : buttons[next];
    if (target !== undefined) {
      event.preventDefault();
      target.focus();
      target.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  }

  // The open tab comes to the middle of a strip that scrolls.
  const scrollToOpen = (element: HTMLElement | null) => element?.scrollIntoView({ block: 'nearest', inline: 'center' });

  return (
    <div className={`relative z-10 flex min-w-0 max-w-full items-stretch only:grow max-phone:max-w-none gap-2 border-b border-seam bg-page max-phone:sticky max-phone:top-13 max-phone:-mx-3.5 max-phone:px-3.5 ${className}`}>
      <div
        ref={list}
        role="tablist"
        aria-label={t('tabs.list_label')}
        onKeyDown={moveFocus}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setFocusId(null);
          }
        }}
        className={`relative flex min-w-0 flex-1 gap-5.5 overflow-x-auto overscroll-x-contain [scrollbar-width:none] max-phone:gap-5 [&::-webkit-scrollbar]:hidden ${fadeClass(edges)}`}
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={tab.id === openId ? scrollToOpen : undefined}
            id={tabButtonId(tab.id)}
            type="button"
            role="tab"
            aria-selected={tab.id === openId}
            aria-controls={TAB_PANEL_ID}
            tabIndex={tab.id === stop ? 0 : -1}
            title={tab.name}
            onFocus={() => setFocusId(tab.id)}
            onClick={() => onOpen(tab)}
            className={TAB}
          >
            <span className="truncate">{tab.name}</span>
          </button>
        ))}
        <span
          ref={ink}
          aria-hidden="true"
          className="pointer-events-none absolute start-0 bottom-0 h-0.5 w-0 rounded-t-sm bg-accent transition-[transform,width] duration-200 ease-standard"
        />
      </div>
      {edges.over && <AllTabs tabs={tabs} openId={openId} onOpen={onOpen} />}
    </div>
  );
}
