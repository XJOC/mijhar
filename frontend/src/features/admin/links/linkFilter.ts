import type { PublicLink } from '../../../api/types';
import { isStale } from '../../public/linkTime';

/** The Admin list's one filter, held in the address as `?filter=stale`. */
export type LinkFilter = 'all' | 'stale';

export function readFilter(param: string | null): LinkFilter {
  return param === 'stale' ? 'stale' : 'all';
}

export function visibleLinks(links: readonly PublicLink[], filter: LinkFilter, now: number): PublicLink[] {
  return filter === 'all' ? [...links] : links.filter((link) => isStale(link, now));
}

export interface LinkSummary {
  all: number;
  stale: number;
  /** How many different dashboards the links open. */
  dashboards: number;
}

export function linkSummary(links: readonly PublicLink[], now: number): LinkSummary {
  return {
    all: links.length,
    stale: links.filter((link) => isStale(link, now)).length,
    dashboards: new Set(links.map((link) => link.dashboard_id)).size,
  };
}
