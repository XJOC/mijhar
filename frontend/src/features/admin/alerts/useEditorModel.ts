import { useState } from 'react';

import type { AlertBody } from '../../../api/alerts';
import type { DashboardView, FilterValues } from '../../../api/types';
import { autoName, fillFilters, isLimit, isNumberCard, retarget, saveProblem, toBody, type AlertDraft, type CardRef } from './alertDraft';
import type { CardPlace } from './cardIndex';

interface EditorModelInput {
  initial: AlertDraft;
  initialCardId: number | null;
  index: ReadonlyMap<number, CardPlace>;
  views: ReadonlyMap<number, DashboardView>;
}

/** The body the server takes for a draft on a card, with the filters filled for the card's own dashboard. */
function bodyOf(draft: AlertDraft, place: CardPlace): AlertBody {
  return toBody({ ...draft, filters: fillFilters(place.view.filters, draft.filters) }, place.card);
}

/** What the preview needs: everything the message is made of. Null while the draft cannot be sent yet. */
function previewBodyOf(draft: AlertDraft, place: CardPlace | undefined): AlertBody | null {
  if (place === undefined) {
    return null;
  }
  const card: CardRef = place.card;
  const needsColumn = !isNumberCard(card.chart_type) && draft.op !== 'rows';
  if ((draft.op !== 'rows' && !isLimit(draft.limit)) || (needsColumn && draft.column.trim() === '')) {
    return null;
  }
  return bodyOf({ ...draft, name: draft.name.trim() === '' ? autoName(card.title, draft.op, draft.limit) : draft.name }, place);
}

/**
 * The editor's state: the draft, the card it is about, and what follows from them. The name follows the
 * condition until the admin writes one of their own; choosing another card re-fits the condition to it.
 */
export function useEditorModel({ initial, initialCardId, index, views }: EditorModelInput) {
  const [draft, setDraft] = useState(initial);
  const [cardId, setCardId] = useState(initialCardId);
  const [dashboardId, setDashboardId] = useState<number | null>(initialCardId === null ? null : (index.get(initialCardId)?.dashboard.id ?? null));
  const place = cardId === null ? undefined : index.get(cardId);

  const patch = (change: Partial<AlertDraft>) =>
    setDraft((current) => {
      const next = { ...current, ...change };
      const rewrite = place !== undefined && !next.nameTouched && ('op' in change || 'limit' in change);
      return rewrite ? { ...next, name: autoName(place.card.title, next.op, next.limit) } : next;
    });

  return {
    draft,
    place,
    dashboardId,
    dashboardView: dashboardId === null ? undefined : views.get(dashboardId),
    patch,
    setName: (name: string) => setDraft((current) => ({ ...current, name, nameTouched: name.trim() !== '' })),
    setFilters: (filters: FilterValues) => setDraft((current) => ({ ...current, filters })),
    chooseDashboard: (id: number) => {
      setDashboardId(id);
      setCardId(null);
      // A filter belongs to its dashboard, so values copied from another one mean nothing here.
      setDraft((current) => ({ ...current, filters: {} }));
    },
    chooseCard: (id: number) => {
      const next = index.get(id);
      setCardId(id);
      if (next !== undefined) {
        setDraft((current) => retarget(current, next.card));
      }
    },
    previewBody: previewBodyOf(draft, place),
    saveBody: place === undefined ? null : bodyOf(draft, place),
    problem: place === undefined ? ('alert.problem_card' as const) : saveProblem(draft, place.card),
  };
}
