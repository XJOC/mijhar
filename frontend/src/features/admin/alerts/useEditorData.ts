import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useParams, useSearchParams } from 'react-router';

import { alertKey, fetchAlert } from '../../../api/alerts';
import type { DashboardView, User } from '../../../api/types';
import type { MessageKey } from '../../../i18n';
import { newAlertParams } from '../../dashboards/alertLinks';
import { useMailStatus } from '../../mail/useMailStatus';
import { useUsers } from '../adminQueries';
import { fillFilters, blankDraft, draftFromAlert, emptyDraft, type AlertDraft } from './alertDraft';
import { blockedReason, useCardIndex, type CardPlace, type DashboardPlace } from './cardIndex';

export type EditorData =
  | { status: 'loading' }
  | { status: 'error'; query: UseQueryResult }
  | { status: 'mail-off' }
  | { status: 'missing'; reason: MessageKey }
  | {
      status: 'ready';
      editingId: number | null;
      initial: AlertDraft;
      initialCardId: number | null;
      fixedCard: boolean;
      dashboards: readonly DashboardPlace[];
      index: ReadonlyMap<number, CardPlace>;
      views: ReadonlyMap<number, DashboardView>;
      users: readonly User[];
      offset: string;
      key: string;
    };

function positiveId(raw: string | undefined): number | null {
  const id = Number(raw);
  return raw !== undefined && Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Everything the editor needs before it draws: the users, the mail status, the saved alert when editing, and the
 * dashboards that hold the card. It says plainly which of loading, an error, mail off or a missing card applies, and
 * why a card that is there cannot be watched.
 */
export function useEditorData(meId: number): EditorData {
  const editingId = positiveId(useParams().id);
  const link = newAlertParams(useSearchParams()[0]);
  const users = useUsers();
  const mail = useMailStatus();
  const existing = useQuery({ queryKey: alertKey(editingId ?? 0), queryFn: ({ signal }) => fetchAlert(editingId ?? 0, signal), enabled: editingId !== null });
  const cards = useCardIndex(editingId !== null || link.dashboard === null ? null : [link.dashboard]);

  const failed = [users, mail, existing, cards.tree].find((query) => query.isError);
  if (failed !== undefined) {
    return { status: 'error', query: failed };
  }
  if (mail.isSuccess && !mail.data.configured) {
    return { status: 'mail-off' };
  }
  if (!users.isSuccess || !mail.isSuccess || !mail.data.configured || (editingId !== null && !existing.isSuccess) || cards.pending) {
    return { status: 'loading' };
  }
  const wantedCard = existing.data?.widget_id ?? link.card;
  const place = wantedCard === null ? undefined : cards.index.get(wantedCard);
  if (wantedCard !== null && place === undefined) {
    const reason = blockedReason(cards.views.values(), wantedCard);
    if (reason === undefined && cards.unread !== undefined) {
      return { status: 'error', query: cards.unread };
    }
    return { status: 'missing', reason: reason ?? 'alert.card_gone' };
  }
  const initial =
    existing.data !== undefined ? draftFromAlert(existing.data) : place === undefined ? blankDraft(meId) : emptyDraft(place.card, fillFilters(place.view.filters, link.filters), meId);
  return {
    status: 'ready',
    editingId,
    initial,
    initialCardId: place?.card.id ?? null,
    fixedCard: place !== undefined,
    dashboards: cards.places,
    index: cards.index,
    views: cards.views,
    users: users.data,
    offset: mail.data.utc_offset,
    key: `${String(editingId)}-${String(wantedCard)}`,
  };
}
