// `?card=<id>` on a dashboard, as the search writes it: the card's tab opens,
// the card scrolls into view and takes focus, and the address drops the name.
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';

import type { DashboardView } from '../../api/types';
import { resolveOpenTab, TAB_PARAM, withOpenTab } from './tabs';

const CARD_PARAM = 'card';

/** The ring over a card found this way, until focus moves on. Drawn above the card's content, a table's sticky head included. */
export const FOUND_RING =
  "data-found:outline-offset-0 data-found:after:pointer-events-none data-found:after:absolute data-found:after:inset-0 data-found:after:z-20 data-found:after:rounded-[inherit] data-found:after:border-2 data-found:after:border-accent data-found:after:content-['']";

export type CardStep = { kind: 'tab'; params: URLSearchParams } | { kind: 'focus'; cardId: number | null; params: URLSearchParams };

/** What the address asks for next: first the card's tab, then the card itself. Null when it names no card. */
export function cardStep(dashboard: Pick<DashboardView, 'filters' | 'tabs' | 'widgets'>, params: URLSearchParams): CardStep | null {
  const named = params.get(CARD_PARAM);
  // A dashboard may have a filter of that name; the value is then the filter's.
  if (named === null || dashboard.filters.some((filter) => filter.name === CARD_PARAM)) {
    return null;
  }
  const card = dashboard.widgets.find((widget) => String(widget.id) === named);
  const open = resolveOpenTab(dashboard.tabs, params.get(TAB_PARAM)).tab;
  if (card !== undefined && card.tab_id !== null && open !== null && open.id !== card.tab_id) {
    return { kind: 'tab', params: withOpenTab(params, { id: card.tab_id }) };
  }
  const rest = new URLSearchParams(params);
  rest.delete(CARD_PARAM);
  return { kind: 'focus', cardId: card?.id ?? null, params: rest };
}

function markFound(cardId: number): void {
  const card = document.querySelector<HTMLElement>(`[data-card="${String(cardId)}"]`);
  if (card === null) {
    return;
  }
  const leave = (event: FocusEvent) => {
    // Its own tools are still the card.
    if (!(event.relatedTarget instanceof Node && card.contains(event.relatedTarget))) {
      card.removeAttribute('data-found');
      card.removeAttribute('tabindex');
      card.removeEventListener('focusout', leave);
    }
  };
  card.tabIndex = -1;
  card.dataset.found = '';
  card.addEventListener('focusout', leave);
  card.focus({ preventScroll: true });
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  card.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
}

export function useCardFocus(dashboard: DashboardView): void {
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const step = cardStep(dashboard, params);
    if (step === null) {
      return;
    }
    if (step.kind === 'focus' && step.cardId !== null) {
      markFound(step.cardId);
    }
    setParams(step.params, { replace: true, preventScrollReset: true });
  }, [dashboard, params, setParams]);
}
