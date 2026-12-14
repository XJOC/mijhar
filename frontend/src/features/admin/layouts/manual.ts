import { ApiError } from '../../../api/client';
import type { MessageKey } from '../../../i18n';
import type { Manual, Review, Source } from './layouts';

type Target = Manual['targets'][number];

function compatible(source: Source, target: Target) {
  return source.tab_id === target.tab_id && source.kind === target.kind;
}

/** The current selection stays visible. Only a different source may reserve its target. */
export function choices(targets: Manual['targets'], source: Source, selected: number | null, used: ReadonlySet<number>) {
  return targets.filter((card) => compatible(source, card) && (selected === card.id || !used.has(card.id)));
}

export function validMatches({ sources, targets }: Manual, matches: Manual['matches']) {
  if (matches.length !== sources.length) return false;
  const byId = new Map(targets.map((card) => [card.id, card]));
  const used = new Set<number>();
  for (const [index, source] of sources.entries()) {
    const id = matches[index];
    if (id === null) continue;
    const card = id === undefined ? undefined : byId.get(id);
    if (!card || used.has(card.id) || !compatible(source, card)) return false;
    used.add(card.id);
  }
  return used.size > 0;
}

/** A new preview replaces one board only. Retain the choices when a resolved match no longer needs suggestions. */
export function replaceReview(items: Review[], updated: Review, original: Manual, matches: Manual['matches']) {
  const manual = updated.manual ?? { ...original, matches };
  return items.map((item) => item.id === updated.id ? { ...updated, manual } : item);
}

export function matchError(cause: unknown): MessageKey {
  if (cause instanceof ApiError) {
    if (cause.status === 409) return 'layouts.conflict';
    if (cause.status === 422) return 'layouts.match_invalid';
  }
  return 'layouts.file_request';
}
