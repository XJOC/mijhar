import type { WorkspaceDashboard } from '../../api/types';
import { plural, t } from '../../i18n';
import { ageWords, parseServerTime } from '../public/linkTime';

/** "قبل 20 دقيقة", "أمس": the server's UTC time as a distance from now. */
export function agoWords(serverTime: string, now: number = Date.now()): string {
  return ageWords(parseServerTime(serverTime), now);
}

/** The muted line under a tile's name: how many cards, and when it last changed. */
export function tileMeta(dashboard: Pick<WorkspaceDashboard, 'card_count' | 'updated_at'>, now: number = Date.now()): string {
  const cards = plural('browse.cards_count', dashboard.card_count, String(dashboard.card_count));
  return `${cards} · ${t('browse.updated').replace('{when}', agoWords(dashboard.updated_at, now))}`;
}
