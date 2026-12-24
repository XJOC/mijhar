import type { Tab, Widget } from '../../api/types';
import { isTextCard } from './cardKind';

/** The address parameter that holds the open tab, beside the filter values. */
export const TAB_PARAM = 'tab';

/** A dashboard is one board or two or more tabs; a lone tab is read as no tabs. */
export function hasTabs(tabs: readonly Tab[]): boolean {
  return tabs.length >= 2;
}

export interface OpenTab {
  /** Null on a dashboard without tabs. */
  tab: Tab | null;
  /** The address names a tab this dashboard does not have, so the first one opened. */
  missing: boolean;
}

/** The tab the address opens; a missing or unknown one opens the first, and an unknown one says so. */
export function resolveOpenTab(tabs: readonly Tab[], param: string | null): OpenTab {
  const first = tabs[0];
  if (!hasTabs(tabs) || first === undefined) {
    return { tab: null, missing: false };
  }
  if (param === null) {
    return { tab: first, missing: false };
  }
  const named = /^\d+$/.test(param) ? tabs.find((tab) => tab.id === Number(param)) : undefined;
  return named === undefined ? { tab: first, missing: true } : { tab: named, missing: false };
}

/** The address params with the open tab set; the filter values stay. */
export function withOpenTab(params: URLSearchParams, tab: Pick<Tab, 'id'>): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set(TAB_PARAM, String(tab.id));
  return next;
}

/** A page address with the tab written into it, for a link copied before the address named one. */
export function openTabLink(href: string, tab: Tab): string {
  const url = new URL(href);
  url.search = withOpenTab(url.searchParams, tab).toString();
  return url.toString();
}

/** The cards of the open tab, in board order; every card on a dashboard without tabs. */
export function tabWidgets<W extends Pick<Widget, 'tab_id'>>(widgets: readonly W[], tab: Pick<Tab, 'id'> | null): W[] {
  return tab === null ? [...widgets] : widgets.filter((widget) => widget.tab_id === tab.id);
}

/** The cards of the list that run a query: a text-only tab has nothing to refresh. */
export function runningCards(widgets: readonly Widget[]): number[] {
  return widgets.filter((widget) => !isTextCard(widget)).map((widget) => widget.id);
}

export type Segment<W extends Pick<Widget, 'chart_type'> = Widget> = { kind: 'heading'; widget: W } | { kind: 'cards'; widgets: W[] };

/**
 * The board breaks at each heading: the cards before it close one board, the
 * heading sits between them on the ground, and the cards after it open the
 * next (docs/design/tabs.md, Heading card).
 */
export function boardSegments<W extends Pick<Widget, 'chart_type'>>(widgets: readonly W[]): Segment<W>[] {
  const segments: Segment<W>[] = [];
  let cards: W[] = [];
  for (const widget of widgets) {
    if (widget.chart_type !== 'heading') {
      cards.push(widget);
      continue;
    }
    if (cards.length > 0) {
      segments.push({ kind: 'cards', widgets: cards });
      cards = [];
    }
    segments.push({ kind: 'heading', widget });
  }
  if (cards.length > 0) {
    segments.push({ kind: 'cards', widgets: cards });
  }
  return segments;
}

export function tabButtonId(tabId: number): string {
  return `dashboard-tab-${String(tabId)}`;
}

export const TAB_PANEL_ID = 'dashboard-tab-panel';

/**
 * The tab that arrow keys move focus to, or null for any other key. In a
 * right-to-left page ArrowLeft goes toward the inline end, the next tab.
 */
export function nextTabIndex(key: string, index: number, count: number, rtl: boolean): number | null {
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
  const back = rtl ? 'ArrowRight' : 'ArrowLeft';
  if (key === forward) {
    return (index + 1) % count;
  }
  if (key === back) {
    return (index - 1 + count) % count;
  }
  if (key === 'Home') {
    return 0;
  }
  return key === 'End' ? count - 1 : null;
}
