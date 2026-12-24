import type { KeyboardEvent, ReactNode } from 'react';

import { language } from '../../i18n';
import { LINE_ACTION } from '../dashboards/cardTools';

/** The tab a key moves to; the arrows follow the reading direction. */
export function steppedTab<T extends string>(tabs: readonly T[], current: T, key: string, rtl: boolean): T | null {
  const step: Record<string, number> = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 };
  const at = tabs.indexOf(current);
  if (key === 'Home' || key === 'End') {
    return tabs[key === 'Home' ? 0 : tabs.length - 1] ?? null;
  }
  const by = step[key];
  return by === undefined ? null : (tabs[(at + by + tabs.length) % tabs.length] ?? null);
}

// Narrower on phones, so the three places of a SQL question keep one line.
const TAB = `${LINE_ACTION} max-phone:px-2 aria-selected:bg-nav-on aria-selected:font-semibold aria-selected:text-ink`;

interface EditorTabsProps<T extends string> {
  /** What its tabs and their panels are named after. */
  id: string;
  label: string;
  tabs: readonly { id: T; word: ReactNode }[];
  open: T;
  onOpen: (tab: T) => void;
}

/** What a tab's panel says of itself, for the element that holds it. */
export function tabPanel(id: string, tab: string) {
  return { role: 'tabpanel', id: `${id}-${tab}`, 'aria-labelledby': `${id}-${tab}-tab` } as const;
}

/** The places of one line, the open one filled as every chosen thing on the desk is (ARIA tabs). */
export function EditorTabs<T extends string>({ id, label, tabs, open, onOpen }: EditorTabsProps<T>) {
  function onKey(event: KeyboardEvent) {
    const next = steppedTab(tabs.map((tab) => tab.id), open, event.key, language.dir === 'rtl');
    if (next !== null) {
      event.preventDefault();
      onOpen(next);
      document.getElementById(`${id}-${next}-tab`)?.focus();
    }
  }
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap items-center gap-0.5">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`${id}-${tab.id}-tab`}
          aria-selected={open === tab.id}
          aria-controls={`${id}-${tab.id}`}
          tabIndex={open === tab.id ? 0 : -1}
          onClick={() => onOpen(tab.id)}
          onKeyDown={onKey}
          className={TAB}
        >
          {tab.word}
        </button>
      ))}
    </div>
  );
}
